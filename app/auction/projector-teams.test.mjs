import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const pricingCode = ts.transpileModule(readFileSync(new URL("../../lib/auction/pricing.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const pricingExports = {};
new Function("exports", pricingCode)(pricingExports);
const categoryCode = ts.transpileModule(readFileSync(new URL("../../lib/auction/player-category.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const categoryExports = {};
new Function("exports", categoryCode)(categoryExports);
const code = ts.transpileModule(readFileSync(new URL("./[tournament]/projector/projector.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const cardCode = ts.transpileModule(readFileSync(new URL("./PlayerCard.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const cardExports = {};
new Function("require", "exports", cardCode)((name) => {
  if (name === "@/app/components/AuctionImage") return { __esModule: true, default: () => null };
  if (name === "@/lib/auction/player-category") return categoryExports;
  return require(name);
}, cardExports);
const searchCode = ts.transpileModule(readFileSync(new URL("./PlayerSearch.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const searchExports = {};
new Function("require", "exports", searchCode)(require, searchExports);

function renderProjector(teamCount, selectedTeam = false, options = {}) {
  const teams = Array.from({ length: teamCount }, (_, index) => ({
    id: `team-${index}`, name: `Team ${index}`, slug: `team-${index}`, logo_url: null, points_remaining: 100, rtm_count: 0, ...options.team,
  }));
  const players = options.players ?? (selectedTeam ? Array.from({ length: 7 }, (_, index) => ({
    id: `player-${index}`, player_number: index + 1, full_name: `Player ${index}`, category: "A", category_id: "a",
    status: "sold", sold_team_id: "team-0", sold_price: 10,
  })) : []);
  const data = {
    tournament: { id: "test", slug: "test", status: "setup", points_per_team: 100, base_price: 0, min_squad_size: 0, max_squad_size: 8, organizer_logo_urls: [], projector_player_fields: options.playerFields ?? [], show_player_category: options.showCategory ?? true, rtm_enabled: options.rtmEnabled ?? true, ...options.tournament },
    teams, players, categories: options.categories ?? [], sponsors: [],
  };
  let stateIndex = 0;
  const react = {
    ...React,
    useState(initial) {
      const index = stateIndex++;
      const value = index === 0 ? data : index === 2 ? options.tab ?? "teams" : index === 3 && selectedTeam ? "team-0" : initial;
      return [value, () => {}];
    },
    useEffect: () => {},
    useMemo: (callback) => callback(),
    useRef: (value) => ({ current: value }),
  };
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "@/app/auction/PlayerCard") return cardExports;
    if (name === "@/app/auction/PlayerSearch") return searchExports;
    if (name === "@/app/auction/TeamMark") return { __esModule: true, default: ({ name, size }) => React.createElement("span", { "data-team": name, "data-size": size }) };
    if (name === "@/app/auction/DeveloperWatermark") return { __esModule: true, default: () => React.createElement("div", null, "Developed By Beyond Boundaries") };
    if (name === "@/lib/auction/pricing") return pricingExports;
    if (name === "@/lib/auction/player-category") return categoryExports;
    if (name === "@/lib/auction/sponsors") return { sortSponsors: (sponsors) => sponsors };
    if (name === "@/lib/supabase/client") return { supabase: {} };
    if (name.startsWith("@/app/") || name === "../sold-fireworks") return { __esModule: true, default: () => null };
    return require(name);
  }, exports);
  return renderToStaticMarkup(exports.default({ slug: "test" }));
}

test("projector team grid and live layouts use the current category's bid limit", () => {
  const categories = [
    { id: "a", base_price: 5000, min_players: 1, max_players: 1 },
    { id: "b", base_price: 2000, min_players: 2, max_players: 3 },
    { id: "c", base_price: 3000, min_players: 1, max_players: 2 },
  ];
  const players = [
    { id: "sold", player_number: 1, full_name: "Sold Player", category: "A", category_id: "a", status: "sold", sold_team_id: "team-0", sold_price: 5000 },
    { id: "current", player_number: 2, full_name: "Current Player", category: "C", category_id: "c", status: "available", sold_team_id: null },
  ];
  const options = { players, categories, team: { points_remaining: 23200, rtm_count: 1 }, tournament: { min_squad_size: 5, base_price: 500, current_player_id: "current", current_bid_team_id: "team-0" } };
  assert.match(renderProjector(1, false, options), />Max bid<\/p><p[^>]*>20,200/);
  for (const projector_theme of ["classic", "spotlight"]) {
    assert.match(renderProjector(1, false, { ...options, tab: "live", tournament: { ...options.tournament, projector_theme } }), /20,200/);
  }
  const full = players.map((player) => player.id === "current" ? { ...player, category_id: "a" } : player);
  assert.match(renderProjector(1, false, { ...options, players: full }), /Player Category Fulfilled/);
});

test("held players remain available on the projector", () => {
  const players = [{ id: "held", full_name: "Held Player", player_number: 1, category: "A", status: "available", is_on_hold: true }];
  const html = renderProjector(1, false, { tab: "players", players });
  assert.match(html, /Held Player/);
  assert.match(html, />Available</);
  assert.doesNotMatch(html, /On hold|Release hold/);
});

test("projector displays the developer watermark", () => {
  assert.match(renderProjector(8), /Developed By Beyond Boundaries/);
});

test("projector uses the tournament color palette", () => {
  for (const theme of ["crimson", "light-sky", "light-mint", "light-lavender", "light-peach"]) {
    assert.match(renderProjector(1, false, { tournament: { color_theme: theme } }), new RegExp(`data-auction-color-theme="${theme}"`));
  }
});

test("classic player profile uses a responsive detail grid and respects configured fields", () => {
  const player = { id: "player", player_number: 1, full_name: "Murtuza Bhanpurawala", category: "Gold", role: "Bowling A.R.", age: 34, batting_style: "RH Middle Order", bowling_style: "Off-break", previous_team: "Ezzi United", status: "available", photo_url: null };
  const options = { tab: "live", players: [player], playerFields: ["skill", "age", "batting_style", "bowling_style", "previous_team"], tournament: { projector_theme: "classic", current_player_id: "player", color_theme: "light-lavender" } };
  const html = renderProjector(1, false, options);
  assert.match(html, /aria-label="Player profile" tabindex="0"[^>]*overflow-y-auto/);
  assert.match(html, /<h3[^>]*>Murtuza Bhanpurawala<\/h3>/);
  assert.match(html, /<dl class="[^"]*grid-cols-1[^"]*@min-\[18rem\]:grid-cols-2/);
  for (const [label, value] of [["Category", "Gold"], ["Player Role", "Bowling A.R."], ["Age", "34"], ["Batting style", "RH Middle Order"], ["Bowling style", "Off-break"], ["Last Season Team", "Ezzi United"]]) {
    assert.match(html, new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>${value.replace(".", "\\.")}</dd>`));
  }
  const limited = renderProjector(1, false, { ...options, showCategory: false, playerFields: ["skill"] });
  assert.match(limited, /<dt[^>]*>Player Role<\/dt>/);
  assert.doesNotMatch(limited, /<dt[^>]*>(Category|Age|Batting style|Bowling style|Last Season Team)<\/dt>/);
  assert.match(renderProjector(1, false, { ...options, players: [{ ...player, full_name: "Murtuza" }] }), /<h3[^>]*>Murtuza<\/h3>/);
});

test("classic bidding panels retain team, player and result information", () => {
  const player = { id: "player", player_number: 14, full_name: "Test Player", category: "", status: "available", photo_url: null, rtm_team_id: null };
  const tournament = { projector_theme: "classic", current_player_id: "player", current_bid_team_id: "team-0", current_bid: 2000 };
  const options = { tab: "live", players: [player], tournament };
  const html = renderProjector(1, false, options);
  assert.match(html, /aria-label="Bidding team" tabindex="0"/);
  assert.match(html, /data-team="Team 0" data-size="lg"/);
  assert.match(html, />Max bid<\/p><p[^>]*>100<\/p>/);
  assert.match(html, />Player bid<\/p><p[^>]*>2,000<\/p>/);
  assert.match(html, />Player #14<\/p>/);
  assert.match(html, /Photo unavailable/);
  for (const [label, count] of [["Sold", 0], ["Unsold", 0], ["Available", 1]]) assert.match(html, new RegExp(`>${count}</p><p[^>]*>${label}</p>`));
  const sold = renderProjector(1, false, { ...options, players: [{ ...player, status: "sold", sold_team_id: "team-0", sold_price: 3500, rtm_team_id: "team-0", photo_url: "https://example.com/photo.png" }], tournament: { ...tournament, current_bid_team_id: null } });
  assert.match(sold, />Sold for<\/p><p[^>]*>3,500<\/p>/);
  assert.match(sold, />RTM<\/div>/);
  assert.match(sold, /data-team="Team 0" data-size="lg"/);
  assert.doesNotMatch(sold, /Photo unavailable/);
  const unsold = renderProjector(1, false, { ...options, players: [{ ...player, status: "unsold" }], tournament: { ...tournament, current_bid_team_id: null } });
  assert.match(unsold, />Auction result<\/p><p[^>]*>UNSOLD<\/p>/);
  assert.match(unsold, /Waiting for the first bid/);
  assert.match(renderProjector(1, false, { ...options, tournament: { ...tournament, current_player_id: null, current_bid_team_id: null } }), /Waiting for next player/);
});

test("spotlight leaves the center background uncovered and highlights bidding information", () => {
  const player = { id: "player", player_number: 1, full_name: "Player", category: "A", status: "available" };
  for (const colorTheme of ["blue", "light-mint"]) {
    const html = renderProjector(1, false, { tab: "live", players: [player], tournament: { projector_theme: "spotlight", color_theme: colorTheme, current_player_id: "player", current_bid_team_id: "team-0" } });
    assert.doesNotMatch(html, /auction-theme-content-gradient|bg-slate-950\/25/);
    assert.match(html, /class="auction-projector-info[^"]*">Bidding team/);
    assert.match(html, /class="auction-projector-info[^"]*">Team 0/);
  }
});

test("spotlight uses the large projector logo for the bidding and winning team", () => {
  const player = { id: "player", player_number: 1, full_name: "Player", category: "A", status: "available" };
  const options = { tab: "live", players: [player], tournament: { projector_theme: "spotlight", current_player_id: "player", current_bid_team_id: "team-0", current_bid: 10 } };
  assert.match(renderProjector(1, false, options), /data-team="Team 0" data-size="projector"/);
  assert.match(renderProjector(1, false, { ...options, players: [{ ...player, status: "sold", sold_team_id: "team-0" }], tournament: { ...options.tournament, current_bid_team_id: null } }), /data-team="Team 0" data-size="projector"/);
  assert.doesNotMatch(renderProjector(1, false, { ...options, tournament: { ...options.tournament, current_bid_team_id: null } }), /data-size="projector"/);
});

test("spotlight introduces the current available player using configured details", () => {
  const player = { id: "player", player_number: 7, full_name: "New Player", category: "Gold", role: "Bowler", batting_style: "Right hand", status: "available", photo_url: null };
  const options = { tab: "live", players: [player], playerFields: ["skill"], tournament: { status: "live", projector_theme: "spotlight", current_player_id: "player" } };
  const html = renderProjector(1, false, options);
  const introduction = html.split('class="auction-player-introduction"')[1].split('auction-player-live-during-intro')[0];
  assert.match(introduction, /New Player/);
  assert.match(introduction, /#7/);
  assert.match(introduction, /Gold/);
  assert.match(introduction, /Bowler/);
  assert.doesNotMatch(introduction, /Right hand/);
  assert.doesNotMatch(renderProjector(1, false, { ...options, showCategory: false }), /auction-player-introduction-details[^]*?>Category</);
  for (const changed of [
    { players: [{ ...player, status: "sold" }] },
    { players: [{ ...player, status: "unsold" }] },
    { tournament: { ...options.tournament, current_player_id: "other-player" } },
    { tab: "teams" },
    { tournament: { ...options.tournament, status: "completed" } },
    { tournament: { ...options.tournament, projector_theme: "classic" } },
  ]) {
    assert.doesNotMatch(renderProjector(1, false, { ...options, ...changed }), /class="auction-player-introduction"/);
  }
});

test("spotlight stays enlarged until a team bids, even with a displayed base price", () => {
  const players = [{ id: "one", player_number: 1, full_name: "Player", category: "A", status: "available" }];
  const tournament = { status: "live", projector_theme: "spotlight", current_player_id: "one", current_bid: 100, current_bid_team_id: null };
  const options = { tab: "live", players, tournament };
  assert.match(renderProjector(1, false, options), /class="auction-player-introduction"/);
  const afterBid = renderProjector(1, false, { ...options, tournament: { ...tournament, current_bid_team_id: "team-0" } });
  assert.match(afterBid, /class="auction-player-introduction auction-player-introduction-dismissed"/);
  assert.match(afterBid, /auction-player-live-transition/);
  assert.doesNotMatch(afterBid, /auction-player-live-during-intro/);
  const unsold = renderProjector(1, false, { ...options, players: [{ ...players[0], status: "unsold" }] });
  assert.doesNotMatch(unsold, /auction-player-introduction|auction-player-live-transition/);
});

test("team grid renders every team without pagination", () => {
  for (const count of [8, 13]) {
    const html = renderProjector(count);
    assert.equal((html.match(/aria-label="View Team \d+ squad"/g) ?? []).length, count);
    assert.doesNotMatch(html, /Page \d+ \/ \d+/);
  }
});

test("team squads show all players in one scrollable region", () => {
  const html = renderProjector(8, true);
  assert.doesNotMatch(html, /Page \d+ \/ \d+/);
  assert.match(html, /role="region" aria-label="Team squad" tabindex="0"[^>]*overflow-y-auto/);
  for (let index = 0; index < 7; index++) assert.match(html, new RegExp(`>Player ${index}</h3>`));
});

test("team squads show category, squad size and balance without replacing the player role", () => {
  const players = [
    { id: "p1", player_number: 1, full_name: "Player One", category: "Gold", role: "Bowler", status: "sold", sold_team_id: "team-0", sold_price: 10 },
    { id: "p2", player_number: 2, full_name: "Player Two", category: " None ", role: null, status: "sold", sold_team_id: "team-0", sold_price: 20 },
  ];
  const html = renderProjector(1, true, { players, playerFields: ["skill"] });
  assert.match(html, /<h2[^>]*>Team 0<\/h2>/);
  assert.match(html, /Squad size<\/p><p[^>]*>2\/8/);
  assert.match(html, /Balance<\/p><p[^>]*>100/);
  assert.match(html, /Category: <\/span>Gold/);
  assert.match(html, />Bowler<\/p>/);
  assert.doesNotMatch(html, /Category: <\/span>\s*None/i);
  const hidden = renderProjector(1, true, { players, playerFields: ["skill"], showCategory: false });
  assert.doesNotMatch(hidden, /Category: <\/span>/);
  assert.match(hidden, />Bowler<\/p>/);
});

test("empty team squad shows the styled empty state without player cards", () => {
  const html = renderProjector(1, true, { players: [] });
  assert.match(html, /<h2[^>]*>Team 0<\/h2>/);
  assert.match(html, /Squad update/);
  assert.match(html, /No players picked yet/);
  assert.doesNotMatch(html, /No players in this squad yet/);
});

test("team summary scrolls all teams with an accessible duplicate only when needed", () => {
  const moving = renderProjector(8);
  assert.match(moving, /sponsor-strip-track/);
  assert.match(moving, /animation-duration:96s/);
  assert.match(moving, /sponsor-strip-duplicate" aria-hidden="true"/);
  assert.equal((moving.match(/title="Team \d+"/g) ?? []).length, 16);

  const stationary = renderProjector(4);
  assert.doesNotMatch(stationary, /sponsor-strip-track/);
  assert.equal((stationary.match(/title="Team \d+"/g) ?? []).length, 4);
});

test("projector player list uses viewer details and respects configured fields and RTM", () => {
  const players = [
    { id: "one", player_number: 1, full_name: "First Player", category: "A", role: "Bowler", batting_style: "Right hand", bowling_style: "Spin", photo_url: null, status: "sold", sold_team_id: "team-0", sold_price: 12500, rtm_team_id: "team-0" },
    { id: "two", player_number: 2, full_name: "Second Player", category: "B", role: null, batting_style: null, bowling_style: null, photo_url: null, status: "available", sold_team_id: null, sold_price: null, rtm_team_id: null },
    { id: "three", player_number: 3, full_name: "Third Player", category: "B", role: null, batting_style: null, bowling_style: null, photo_url: null, status: "unsold", sold_team_id: null, sold_price: null, rtm_team_id: null },
  ];
  const html = renderProjector(1, false, { tab: "players", players, playerFields: ["skill", "batting_style", "bowling_style"] });
  assert.match(html, /#1/);
  assert.match(html, /Bowler/);
  assert.match(html, /Category: A/);
  assert.match(html, /Category: B/);
  assert.match(html, /Right hand/);
  assert.match(html, /Spin/);
  assert.match(html, /Team 0 · 12,500/);
  assert.match(html, /Player bought through RTM/);
  assert.match(html, />Available</);
  assert.match(html, />Unsold</);

  const limited = renderProjector(1, false, { tab: "players", players, playerFields: [], rtmEnabled: false });
  assert.doesNotMatch(limited, /Bowler|Right hand|Spin|Player bought through RTM/);
  const hidden = renderProjector(1, false, { tab: "players", players, playerFields: ["skill"], showCategory: false });
  assert.doesNotMatch(hidden, /Category: [AB]/);
  assert.match(hidden, /Bowler/);
});

test("dense viewer cards preserve long player details and sale information", () => {
  const player = { player_number: 1, full_name: "A Very Long Player Name", category: "SuperLongCategory", role: "All Rounder", batting_style: "Right hand", bowling_style: "Spin", photo_url: null, status: "sold", sold_team_id: "team-0", sold_price: 12500, rtm_team_id: "team-0" };
  const html = renderToStaticMarkup(React.createElement(cardExports.default, {
    player, teams: [{ id: "team-0", name: "Team One" }], rtmEnabled: true,
    playerFields: ["skill", "batting_style", "bowling_style"], showCategory: true, dense: true,
  }));
  for (const text of ["A Very Long Player Name", "Category: SuperLongCategory", "All Rounder", "Right hand", "Spin", "Team One · 12,500", "Player bought through RTM"]) assert.ok(html.includes(text));
  assert.match(html, /<h3 class="[^"]*overflow-wrap:anywhere[^"]*">A Very Long Player Name<\/h3>/);
});

test("compact mobile cards wrap long player details and keep sale information", () => {
  const player = { player_number: 1, full_name: "AnExceptionallyLongPlayerName", category: "SuperLongCategory", role: "All Rounder", batting_style: "Right hand", bowling_style: "Spin", photo_url: null, status: "sold", sold_team_id: "team-0", sold_price: 12500, rtm_team_id: "team-0" };
  const html = renderToStaticMarkup(React.createElement(cardExports.default, {
    player, teams: [{ id: "team-0", name: "Team One" }], rtmEnabled: true,
    playerFields: ["skill", "batting_style", "bowling_style"], showCategory: true, compactMobile: true,
  }));
  for (const text of ["AnExceptionallyLongPlayerName", "Category: SuperLongCategory", "All Rounder", "Right hand", "Spin", "Team One · 12,500", "Player bought through RTM"]) assert.ok(html.includes(text));
  assert.match(html, /<h3 class="[^"]*overflow-wrap:anywhere[^"]*sm:truncate[^"]*">AnExceptionallyLongPlayerName<\/h3>/);
  assert.match(html, /class="flex items-center flex-wrap gap-1 sm:flex-nowrap sm:gap-2/);
});
