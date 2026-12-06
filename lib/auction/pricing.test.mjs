import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./pricing.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {};
new Function("exports", compiled)(exports);

test("opening price uses the player's category, including a zero base price", () => {
  const categories = [{ id: "a", base_price: 5000 }, { id: "b", base_price: 0 }];
  assert.equal(exports.getAuctionBasePrice({ category_id: "a" }, categories, 2000), 5000);
  assert.equal(exports.getAuctionBasePrice({ category_id: "b" }, categories, 2000), 0);
});

test("opening price falls back to the tournament when the category is unavailable", () => {
  const categories = [{ id: "a", base_price: 5000 }];
  assert.equal(exports.getAuctionBasePrice({ category_id: "missing" }, categories, 2000), 2000);
  assert.equal(exports.getAuctionBasePrice({ category_id: null }, categories, 2000), 2000);
  assert.equal(exports.getAuctionBasePrice(null, categories, 2000), 2000);
});

test("category updates change the opening price and new categories are retained", () => {
  const player = { category_id: "a" };
  const original = [{ id: "a", base_price: 5000 }];
  const updated = exports.upsertAuctionCategory(original, { id: "a", base_price: 6000 });
  assert.equal(exports.getAuctionBasePrice(player, updated, 2000), 6000);
  assert.equal(exports.getAuctionBasePrice({ category_id: "b" }, exports.upsertAuctionCategory(updated, { id: "b", base_price: 3000 }), 2000), 3000);
  assert.equal(original[0].base_price, 5000);
});

test("bid limit reserves category minimums and cheapest available squad slots, including RTM", () => {
  const categories = [
    { id: "a", base_price: 5000, min_players: 1, max_players: 1 },
    { id: "b", base_price: 2000, min_players: 2, max_players: 3 },
    { id: "c", base_price: 3000, min_players: 1, max_players: 2 },
  ];
  const team = { id: "team", points_remaining: 23200, rtm_count: 1 };
  const players = [
    { status: "sold", sold_team_id: "team", category_id: "a" },
    { status: "available", sold_team_id: "team", category_id: "b" },
    { status: "sold", sold_team_id: "other", category_id: "b" },
  ];
  const counts = exports.getAuctionSoldCounts(players);
  const tournament = { min_squad_size: 5, base_price: 500 };
  assert.equal(exports.getAuctionTeamReserve(team.id, "c", categories, 5, counts), 6000);
  assert.equal(exports.getAuctionTeamMaxBid(team, { category_id: "c" }, categories, tournament, counts), 20200);
  assert.equal(exports.getAuctionTeamMaxBid(team, { category_id: "b" }, categories, tournament, counts), 18200);
  assert.equal(exports.isAuctionCategoryFull(team.id, "a", categories, counts), true);
  assert.equal(exports.isAuctionCategoryFull(team.id, "c", categories, counts), false);
  assert.equal(exports.getAuctionTeamReserve(team.id, "c", categories, 10, counts), Infinity);
  assert.equal(exports.getAuctionTeamMaxBid(team, { category_id: "c" }, categories, { ...tournament, min_squad_size: 10 }, counts), 0);
});
