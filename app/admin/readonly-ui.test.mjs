import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

function renderComponent(path, states, readOnly) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const stateValues = [...states];
  const react = {
    ...React,
    useEffect: () => {},
    useRef: () => ({ current: null }),
    useState: () => [stateValues.shift(), () => {}],
  };
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "@/lib/jersey-options") return require("../../lib/jersey-options.ts");
    if (name === "@/lib/beyond-boundaries-contact") return require("../../lib/beyond-boundaries-contact.ts");
    if (name === "@/app/components/AuctionImage") {
      return {
        __esModule: true,
        default({ src, alt, width, height, className }) {
          return React.createElement("img", { src, alt, width, height, className });
        },
      };
    }
    return require(name);
  }, exports);
  return renderToStaticMarkup(exports.default({ readOnly }));
}

test("admin login asks for a PIN without an access-level selector", () => {
  const html = renderComponent("./admin-login.tsx", ["", false, ""], true);
  assert.match(html, /Admin PIN/);
  assert.doesNotMatch(html, /Access level|<select/);
});

test("view-only player list keeps details and export but hides changes", () => {
  const player = {
    id: 1, first_name: "Test", last_name: "Player", phone_number: "000",
    age: 20, its_id: "00000000", season1_team: "Strikers", role: "Bowler",
    batting_style: "RH Top Order", bowling_style: "Off Spin", photo_url: "https://example.test/photo",
    auction_available: true, created_at: "2026-01-01",
  };
  const state = [true, [player], "", false, false, null, null, "", null, []];
  const viewer = renderComponent("./quadclash-registration-admin.tsx", state, true);
  const admin = renderComponent("./quadclash-registration-admin.tsx", state, false);
  assert.match(viewer, /Test Player/);
  assert.match(viewer, /aria-label="View photo of Test Player"/);
  assert.match(viewer, /aria-haspopup="dialog"/);
  assert.match(viewer, /aria-label="Expand details for Test Player"/);
  assert.match(viewer, /aria-expanded="false"/);
  assert.match(viewer, /Total registrations:<\/span><span class="font-black text-slate-900">1<\/span>/);
  assert.match(viewer, /grid grid-cols-2 gap-2 sm:gap-3/);
  assert.doesNotMatch(viewer, /target="_blank"/);
  const tableHead = viewer.match(/<thead[\s\S]*?<\/thead>/)?.[0];
  assert.ok(tableHead);
  assert.match(tableHead, /sr-only">Photo<\/span>/);
  assert.match(tableHead, />Name<\/th>/);
  assert.match(tableHead, />Phone<\/th>/);
  assert.match(tableHead, />Age<\/th>/);
  assert.match(tableHead, />Role<\/th>/);
  assert.match(tableHead, />Auction Status<\/th>/);
  assert.doesNotMatch(tableHead, /ITS ID|Season 1 Team|Batting|Bowling|Registered|Action/);
  assert.doesNotMatch(tableHead, />Player<\/th>/);
  const adminTableHead = admin.match(/<thead[\s\S]*?<\/thead>/)?.[0];
  assert.ok(adminTableHead);
  assert.match(adminTableHead, />Action<\/th>/);
  assert.match(viewer, /Player \/ Number/);
  assert.match(viewer, />More<\/span>/);
  const playerRow = admin.match(/<tr class="align-middle[^"]*">([\s\S]*?)<\/tr>/);
  assert.ok(playerRow);
  assert.match(playerRow[1], /aria-label="Test Player: Available for auction\. Mark as Inactive"/);
  assert.doesNotMatch(playerRow[1], />Available<\/div>|>Inactive<\/div>/);
  assert.match(viewer, /Download Excel/);
  assert.doesNotMatch(viewer, /Disable Registration|Mark as Inactive|Mark as Available|Delete registration for/);
  assert.match(admin, /Disable Registration/);
  assert.match(admin, /Mark as Inactive/);
  assert.match(admin, /Delete registration for Test Player/);
  const mobileRow = admin.match(/<article[\s\S]*?<\/article>/)?.[0];
  assert.ok(mobileRow);
  assert.match(mobileRow, /aria-label="Delete registration for Test Player"/);
  assert.ok(mobileRow.indexOf("Delete registration for Test Player") < mobileRow.indexOf("Expand details for Test Player"));
  assert.ok(mobileRow.indexOf("Mark as Inactive") < mobileRow.indexOf("Expand details for Test Player"));

  const expandedState = [
    true, [player], "", false, false, null, null, "", null, [player.id],
  ];
  const expandedViewer = renderComponent(
    "./quadclash-registration-admin.tsx",
    expandedState,
    true
  );
  assert.match(expandedViewer, /id="player-details-1"/);
  assert.match(expandedViewer, /id="player-table-details-1"/);
  assert.match(expandedViewer, /Season 1 Team/);
  assert.match(expandedViewer, /Bowling/);

  const unavailablePlayer = { ...player, id: 2, auction_available: false };
  const unavailableState = [
    true, [unavailablePlayer], "", false, false, null, null, "", null, [],
  ];
  const unavailableAdmin = renderComponent(
    "./quadclash-registration-admin.tsx",
    unavailableState,
    false
  );
  assert.match(unavailableAdmin, /aria-label="Test Player: Inactive\. Mark as Available"/);
});

test("view-only jersey list keeps details and export but hides changes", () => {
  const row = {
    id: "test-id", player_name: "Test Player", jersey_name: "Test",
    phone_number: null, team: "Strikers", jersey_size: "40", jersey_option: "1 Full",
    amount: 150, payment_status: "pending", payment_provider: "manual_qr",
    created_at: "2026-01-01",
  };
  const state = [[row], "", true, false, null, null, false, null, []];
  const viewer = renderComponent("./quadclash-jersey-admin.tsx", state, true);
  const admin = renderComponent("./quadclash-jersey-admin.tsx", state, false);
  assert.match(viewer, /Test Player/);
  assert.match(viewer, /Payment pending/);
  assert.match(viewer, /Export Excel/);
  assert.doesNotMatch(viewer, /Disable Jersey Form|Mark paid|Delete request for/);
  assert.match(admin, /Disable Jersey Form/);
  assert.match(admin, /Mark paid/);
  assert.match(admin, /Delete request for Test Player/);
});
