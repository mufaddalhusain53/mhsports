import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const context = { params: Promise.resolve({ slug: "tournament" }) };
const player = { id: "player", player_number: 1, full_name: "Player", category: "A" };

function handler({ authenticated = true, belongs = true, contact = { whatsapp_number: "+919999999999", player_consent: true }, contactError = false } = {}) {
  let savedContact = contact && { ...contact };
  let playerSaved = false;
  const db = {
    from(table) {
      let action = "select";
      let values;
      let columns;
      const filters = {};
      const query = {
        select(value) { columns = value; return query; },
        update(value) { action = "update"; values = value; return query; },
        eq(key, value) { filters[key] = value; return query; },
        async maybeSingle() {
          if (table === "auction_tournaments") return { data: { id: "t", current_bid: null }, error: null };
          if (table === "auction_players") {
            if (!belongs || filters.id !== "player" || filters.tournament_id !== "t") return { data: null, error: null };
            if (action === "update") { playerSaved = true; return { data: { id: "player" }, error: null }; }
            return { data: { id: "player", category_id: "category", status: "available" }, error: null };
          }
          assert.equal(table, "auction_player_contacts");
          if (contactError) return { data: null, error: { message: "contact unavailable" } };
          if (action === "update" && savedContact) savedContact = { ...savedContact, ...values };
          if (columns === "whatsapp_number" && savedContact) return { data: { whatsapp_number: savedContact.whatsapp_number }, error: null };
          return { data: savedContact, error: null };
        },
        then(resolve, reject) {
          assert.equal(table, "auction_categories");
          return Promise.resolve({ data: [{ id: "category", name: "A" }], error: null }).then(resolve, reject);
        },
        async insert(value) {
          assert.equal(table, "auction_player_contacts");
          savedContact = { player_consent: null, ...value };
          return { error: null };
        },
      };
      return query;
    },
  };
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/supabase/admin": { supabaseAdmin: db },
  };
  const exports = {};
  new Function("require", "exports", "console", compiled)((name) => dependencies[name], exports, { error() {} });
  return { ...exports, contact: () => savedContact, playerSaved: () => playerSaved };
}

function getRequest() {
  return new Request("http://localhost/players?playerId=player");
}
function patchRequest(fields) {
  return new Request("http://localhost/players", { method: "PATCH", body: JSON.stringify({ ...player, ...fields }) });
}

test("mobile number lookup requires admin and a player in the requested tournament", async () => {
  assert.equal((await handler({ authenticated: false }).GET(getRequest(), context)).status, 401);
  assert.equal((await handler({ belongs: false }).GET(getRequest(), context)).status, 404);
  const response = await handler().GET(getRequest(), context);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { whatsapp_number: "+919999999999" });
  assert.deepEqual(await (await handler({ contact: null }).GET(getRequest(), context)).json(), { whatsapp_number: null });
});

test("editing a mobile number preserves consent and supports clearing or creating a contact", async () => {
  for (const [initial, phone, expected, consent] of [
    [{ whatsapp_number: "+919999999999", player_consent: true }, "+918888888888", "+918888888888", true],
    [{ whatsapp_number: "+919999999999", player_consent: false }, "", null, false],
    [null, "+918888888888", "+918888888888", null],
  ]) {
    const api = handler({ contact: initial });
    const response = await api.PATCH(patchRequest({ whatsapp_number: phone }), context);
    assert.equal(response.status, 200);
    assert.equal(api.contact().whatsapp_number, expected);
    assert.equal(api.contact().player_consent, consent);
  }
});

test("invalid or omitted mobile numbers do not change the stored contact", async () => {
  const api = handler();
  assert.equal((await api.PATCH(patchRequest({ whatsapp_number: "919999999999" }), context)).status, 400);
  assert.equal(api.playerSaved(), false);
  assert.equal((await api.PATCH(patchRequest({}), context)).status, 200);
  assert.equal(api.contact().whatsapp_number, "+919999999999");
});

test("mobile number changes require admin and cannot target another tournament", async () => {
  const body = { whatsapp_number: "+918888888888" };
  assert.equal((await handler({ authenticated: false }).PATCH(patchRequest(body), context)).status, 401);
  const api = handler({ belongs: false });
  assert.equal((await api.PATCH(patchRequest(body), context)).status, 404);
  assert.equal(api.contact().whatsapp_number, "+919999999999");
});

test("contact failures report that player details were already saved", async () => {
  const api = handler({ contactError: true });
  const response = await api.PATCH(patchRequest({ whatsapp_number: "+918888888888" }), context);
  assert.equal(response.status, 500);
  assert.equal(api.playerSaved(), true);
  assert.match((await response.json()).error, /details were saved.*mobile number could not be saved/i);
});
