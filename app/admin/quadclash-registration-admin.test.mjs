import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const xlsx = require("xlsx");
const code = ts.transpileModule(
  readFileSync(new URL("./quadclash-registration-admin.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

test("registration export matches the auction template and retains remaining details", () => {
  let workbook;
  const exports = {};
  new Function("require", "exports", `${code}\nexports.downloadPlayerExcel = downloadPlayerExcel;`)((name) => {
    if (name === "react" || name === "react/jsx-runtime") return {};
    if (name === "@/app/components/AuctionImage") return {};
    if (name === "xlsx") return { ...xlsx, writeFile: (book) => { workbook = book; } };
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  const player = {
    first_name: "Test", last_name: "Player", phone_number: "+919876543210",
    age: 24, its_id: "12345678", season1_team: "Team A", role: "Batter",
    batting_style: "Right", bowling_style: "Spin", photo_url: "https://example.com/photo.jpg",
    auction_available: false, created_at: "2026-01-01T00:00:00Z",
  };
  exports.downloadPlayerExcel([player, { ...player, first_name: "Second", last_name: "Person", auction_available: true }]);
  const rows = xlsx.utils.sheet_to_json(workbook.Sheets["QC100 Players"], { header: 1, defval: "" });
  assert.deepEqual(rows[0], [
    "Player Number", "Name", "Category", "Role", "Age", "Batting Style", "Bowling Style",
    "Previous Team", "Photo URL", "WhatsappNumber", "PlayerConsent", "ITS ID / Ejamat",
    "Auction Status", "Registered",
  ]);
  assert.deepEqual(rows[1], [
    1, "Test Player", "", "Batter", 24, "Right", "Spin", "Team A",
    "https://example.com/photo.jpg", "+919876543210", "Yes", "12345678",
    "Inactive — not available for auction", new Date(player.created_at).toLocaleString("en-IN"),
  ]);
  assert.equal(rows[2][0], 2);
  assert.equal(rows[2][1], "Second Person");
  assert.equal(rows[2][10], "Yes");
  assert.equal(rows[2][12], "Available for auction");
});
