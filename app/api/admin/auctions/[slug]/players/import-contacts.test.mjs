import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function handler({ authenticated = true, status = "setup", rpcError = null } = {}) {
  const calls = [];
  const db = {
    from(table) {
      if (table === "auction_tournaments") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "t", status }, error: null }) }) }) };
      assert.equal(table, "auction_categories");
      return { select: () => ({ eq: async () => ({ data: [{ id: "category", name: "A" }], error: null }) }) };
    },
    async rpc(name, args) { calls.push({ name, args }); return { error: rpcError }; },
  };
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/supabase/admin": { supabaseAdmin: db },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => dependencies[name], exports);
  return { POST: exports.POST, calls };
}
const context = { params: Promise.resolve({ slug: "tournament" }) };
const player = { player_number: 1, full_name: "Player", category: "A" };
function request(players) {
  return new Request("http://localhost", { method: "POST", body: JSON.stringify({ players }) });
}

test("imports contacts only through the private atomic import and returns no contact details", async () => {
  const api = handler();
  const response = await api.POST(request([
    { ...player, whatsapp_number: "+919999999999", player_consent: "Yes" },
    { ...player, player_number: 2, whatsapp_number: "", player_consent: "No" },
    { ...player, player_number: 3 },
  ]), context);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { imported: 3 });
  assert.equal(api.calls[0].name, "auction_import_players_with_contacts");
  const rows = api.calls[0].args.p_players;
  assert.deepEqual(rows.map(({ whatsapp_number, player_consent, phone_provided, consent_provided }) =>
    ({ whatsapp_number, player_consent, phone_provided, consent_provided })), [
    { whatsapp_number: "+919999999999", player_consent: true, phone_provided: true, consent_provided: true },
    { whatsapp_number: null, player_consent: false, phone_provided: true, consent_provided: true },
    { whatsapp_number: null, player_consent: null, phone_provided: false, consent_provided: false },
  ]);
});

test("rejects malformed numbers and consent values without returning private values", async () => {
  for (const fields of [{ whatsapp_number: "919999999999" }, { whatsapp_number: 123 }, { player_consent: "maybe" }, { player_consent: null }]) {
    const api = handler();
    const response = await api.POST(request([{ ...player, ...fields }]), context);
    assert.equal(response.status, 400);
    assert.doesNotMatch((await response.json()).error, /919999999999|maybe/);
    assert.equal(api.calls.length, 0);
  }
});

test("imports are authenticated, locked after setup, and report atomic database errors", async () => {
  assert.equal((await handler({ authenticated: false }).POST(request([player]), context)).status, 401);
  assert.equal((await handler({ status: "live" }).POST(request([player]), context)).status, 409);
  const api = handler({ rpcError: { message: "Migration unavailable" } });
  const response = await api.POST(request([player]), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /Unable to import players/);
});
