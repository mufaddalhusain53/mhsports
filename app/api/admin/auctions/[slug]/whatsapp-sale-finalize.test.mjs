import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function handler({ config = { token: "token", phoneNumberId: "123" }, results = [], authenticated = true } = {}) {
  const calls = [];
  const scheduled = [];
  const dispatches = [];
  const dependencies = {
    "next/server": { NextResponse: Response, after: (callback) => scheduled.push(callback) },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/supabase/admin": { supabaseAdmin: { rpc: async (name, args) => { calls.push({ name, args }); return results.shift() ?? { data: null, error: null }; } } },
    "@/lib/auction/domains": { AUCTION_DOMAIN: "beyondauctions.vercel.app" },
    "@/lib/whatsapp/sale": { saleTestConfig: () => config, dispatchSaleTest: async (...args) => dispatches.push(args) },
    "@/lib/whatsapp/template-language": {},
    "@/lib/auction/projector-fields": {}, "@/lib/auction/projector-theme": {},
    "@/lib/auction/color-theme": {}, "@/lib/auction/viewer-squad-view": {},
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports);
  return { PATCH: exports.PATCH, calls, scheduled, dispatches };
}
const context = { params: Promise.resolve({ slug: "bcl1" }) };
function request(result) {
  return new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "finalize", result }) });
}

test("a committed live sale schedules one recorded test after the response", async () => {
  const api = handler({ results: [{
    data: {
      test_id: "event",
      tracking_failed: false,
      template_data: {
        tournament_name: "Tournament",
        player_name: "Player",
        team_name: "Team",
        auction_value: 1000,
      },
    },
    error: null,
  }] });
  const response = await api.PATCH(request("sold"), context);
  assert.equal(response.status, 200);
  assert.equal(api.calls[0].name, "auction_finalize_player_with_whatsapp_test_v2");
  assert.equal(api.calls[0].args.p_test_configured, true);
  assert.equal(api.scheduled.length, 1);
  assert.equal(api.dispatches.length, 0);
  await api.scheduled[0]();
  assert.equal(api.dispatches[0][0], "event");
  assert.deepEqual(api.dispatches[0][2], {
    tournamentName: "Tournament",
    playerName: "Player",
    teamName: "Team",
    auctionValue: "1000",
    auctionLink: "https://beyondauctions.vercel.app/auction/bcl1",
  });
});

test("trial sales, unsold results and disabled tests do not schedule sends", async () => {
  for (const [result, options] of [
    ["sold", { results: [{ data: { test_id: null, tracking_failed: false }, error: null }] }],
    ["unsold", {}],
    ["sold", { results: [{ data: { test_id: null, tracking_failed: false }, error: null }] }],
  ]) {
    const api = handler(options);
    assert.equal((await api.PATCH(request(result), context)).status, 200);
    assert.equal(api.scheduled.length, 0);
  }
});

test("tracking or configuration failure leaves the sale successful and visible as a warning", async () => {
  for (const options of [
    { results: [{ data: { test_id: null, tracking_failed: true }, error: null }] },
    { results: [{ error: { code: "PGRST202" } }, { error: null }] },
    { config: { error: "Invalid configuration." }, results: [{ data: { configuration_missing: true }, error: null }] },
  ]) {
    const api = handler(options);
    const response = await api.PATCH(request("sold"), context);
    assert.equal(response.status, 200);
    assert.match((await response.json()).warning, /Sale saved/);
    assert.equal(api.scheduled.length, 0);
  }
});

test("a rejected sale or unauthenticated request never schedules a message", async () => {
  const invalidSale = handler({ results: [{ error: { message: "No active bid." } }] });
  assert.equal((await invalidSale.PATCH(request("sold"), context)).status, 409);
  assert.equal(invalidSale.scheduled.length, 0);
  const unauthorized = handler({ authenticated: false });
  assert.equal((await unauthorized.PATCH(request("sold"), context)).status, 401);
  assert.equal(unauthorized.calls.length, 0);
});
