import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
const require = createRequire(import.meta.url);

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const fieldsSource = readFileSync(new URL("../../../../../lib/auction/projector-fields.ts", import.meta.url), "utf8");
const fieldsCompiled = ts.transpileModule(fieldsSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const fieldsExports = {};
new Function("exports", fieldsCompiled)(fieldsExports);
const themeSource = readFileSync(new URL("../../../../../lib/auction/projector-theme.ts", import.meta.url), "utf8");
const themeCompiled = ts.transpileModule(themeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const themeExports = {};
new Function("exports", themeCompiled)(themeExports);
const colorThemeSource = readFileSync(new URL("../../../../../lib/auction/color-theme.ts", import.meta.url), "utf8");
const colorThemeCompiled = ts.transpileModule(colorThemeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const colorThemeExports = {};
new Function("exports", colorThemeCompiled)(colorThemeExports);
const squadViewSource = readFileSync(new URL("../../../../../lib/auction/viewer-squad-view.ts", import.meta.url), "utf8");
const squadViewCompiled = ts.transpileModule(squadViewSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const squadViewExports = {};
new Function("exports", squadViewCompiled)(squadViewExports);

function createHandler({ authenticated = true, updateError = null, updated = true, rpcError = null } = {}) {
  const updates = [];
  const calls = [];
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/auction/projector-fields": fieldsExports,
    "@/lib/auction/projector-theme": themeExports,
    "@/lib/auction/color-theme": colorThemeExports,
    "@/lib/auction/viewer-squad-view": squadViewExports,
    "@/lib/auction/domains": { AUCTION_DOMAIN: "beyondauctions.vercel.app" },
    "@/lib/whatsapp/sale": { saleTestConfig: () => ({ enabled: false }) },
    "@/lib/whatsapp/template-language": require("../../../../../lib/whatsapp/template-language.ts"),
    "@/lib/supabase/admin": {
      supabaseAdmin: {
        rpc: async (name, args) => { calls.push({ name, args }); return { error: rpcError }; },
        from: (table) => {
          assert.equal(table, "auction_tournaments");
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "tournament-1" }, error: null }) }) }),
            update: (values) => ({
              eq: (column, id) => {
                updates.push({ values, column, id });
                return { select: () => ({ maybeSingle: async () => ({ data: updated ? { id } : null, error: updateError }) }) };
              },
            }),
          };
        },
      },
    },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports);
  return { PATCH: exports.PATCH, updates, calls };
}

function request(enabled) {
  return new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "rtm_visibility", enabled }),
  });
}

const context = { params: Promise.resolve({ slug: "test" }) };

test("player holds require admin authentication, valid input, and propagate database errors", async () => {
  const request = (body) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "set_player_hold", ...body }) });
  const api = createHandler();
  for (const onHold of [true, false]) {
    assert.equal((await api.PATCH(request({ playerId: "player", onHold }), context)).status, 200);
    assert.deepEqual(api.calls.at(-1), { name: "auction_set_player_hold", args: { p_slug: "test", p_player_id: "player", p_on_hold: onHold } });
  }
  for (const body of [{ playerId: "", onHold: true }, { playerId: "player", onHold: "true" }, { onHold: true }]) {
    assert.equal((await api.PATCH(request(body), context)).status, 400);
  }
  assert.equal(api.calls.length, 2);
  assert.equal((await createHandler({ authenticated: false }).PATCH(request({ playerId: "player", onHold: true }), context)).status, 401);
  const response = await createHandler({ rpcError: { message: "The player on the auction block cannot be held." } }).PATCH(request({ playerId: "player", onHold: true }), context);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /cannot be held/);
});

function createReauctionHandler({ authenticated = true, updateError = null } = {}) {
  const players = [
    { id: "a-unsold", tournament_id: "tournament-1", category: "A", status: "unsold", sold_team_id: "old", sold_price: 10, rtm_team_id: "old" },
    { id: "a-sold", tournament_id: "tournament-1", category: "A", status: "sold" },
    { id: "a-available", tournament_id: "tournament-1", category: "A", status: "available" },
    { id: "b-unsold", tournament_id: "tournament-1", category: "B", status: "unsold" },
    { id: "other", tournament_id: "tournament-2", category: "A", status: "unsold" },
  ];
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/auction/projector-fields": fieldsExports,
    "@/lib/auction/projector-theme": themeExports,
    "@/lib/auction/color-theme": colorThemeExports,
    "@/lib/auction/viewer-squad-view": squadViewExports,
    "@/lib/auction/domains": { AUCTION_DOMAIN: "beyondauctions.vercel.app" },
    "@/lib/whatsapp/sale": { saleTestConfig: () => ({ enabled: false }) },
    "@/lib/whatsapp/template-language": require("../../../../../lib/whatsapp/template-language.ts"),
    "@/lib/supabase/admin": {
      supabaseAdmin: {
        from(table) {
          if (table === "auction_tournaments") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "tournament-1" }, error: null }) }) }) };
          assert.equal(table, "auction_players");
          return { update(values) {
            const filters = [];
            const execute = () => {
              if (updateError) return { data: null, error: updateError };
              const matches = players.filter((player) => filters.every(([key, value]) => player[key] === value));
              for (const player of matches) Object.assign(player, values);
              return { data: matches.map(({ id }) => ({ id })), error: null };
            };
            const query = {
              eq(key, value) { filters.push([key, value]); return query; },
              select: async () => execute(),
              then: (resolve, reject) => Promise.resolve(execute()).then(resolve, reject),
            };
            return query;
          } };
        },
      },
    },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports);
  return { PATCH: exports.PATCH, players };
}

function reauctionRequest(fields = {}) {
  return new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "reauction_unsold", ...fields }),
  });
}

test("filtered re-auction updates only unsold players in the selected tournament and category", async () => {
  const handler = createReauctionHandler();
  const response = await handler.PATCH(reauctionRequest({ category: "A" }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).count, 1);
  assert.deepEqual(handler.players.map(({ status }) => status), ["available", "sold", "available", "unsold", "unsold"]);
  assert.equal(handler.players[0].sold_team_id, null);
  assert.equal(handler.players[0].sold_price, null);
  assert.equal(handler.players[0].rtm_team_id, null);
});

test("all-unsold re-auction retains its original tournament-wide behavior", async () => {
  const handler = createReauctionHandler();
  assert.equal((await handler.PATCH(reauctionRequest(), context)).status, 200);
  assert.deepEqual(handler.players.map(({ status }) => status), ["available", "sold", "available", "available", "unsold"]);
});

test("filtered re-auction rejects invalid or empty categories and reports failures", async () => {
  const handler = createReauctionHandler();
  for (const category of ["", " ", null, 2, "A".repeat(81)]) {
    assert.equal((await handler.PATCH(reauctionRequest({ category }), context)).status, 400);
  }
  assert.equal((await handler.PATCH(reauctionRequest({ category: "missing" }), context)).status, 409);
  assert.equal(handler.players[0].status, "unsold");
  assert.equal((await createReauctionHandler({ authenticated: false }).PATCH(reauctionRequest(), context)).status, 401);
  for (const fields of [{}, { category: "A" }]) {
    const response = await createReauctionHandler({ updateError: { message: "database unavailable" } }).PATCH(reauctionRequest(fields), context);
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /database unavailable/);
  }
});

test("RTM visibility can be enabled and disabled for the tournament", async () => {
  const handler = createHandler();
  for (const enabled of [false, true]) {
    const response = await handler.PATCH(request(enabled), context);
    assert.equal(response.status, 200);
    const update = handler.updates.at(-1);
    assert.equal(update.values.rtm_enabled, enabled);
    assert.equal(update.column, "id");
    assert.equal(update.id, "tournament-1");
  }
});

test("WhatsApp notifications are saved per tournament with their sender settings", async () => {
  const api = createHandler();
  const send = (body) => api.PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ action: "whatsapp_notifications", ...body }) }), context);
  const response = await send({ enabled: true, phoneNumberId: " 123 ", templateName: "hello_world", templateLanguage: "en" });
  assert.equal(response.status, 200);
  const { values, id } = api.updates.at(-1);
  assert.equal(values.whatsapp_notifications_enabled, true);
  assert.equal(values.whatsapp_phone_number_id, "123");
  assert.equal(values.whatsapp_template_name, "hello_world");
  assert.equal(values.whatsapp_template_language, "en");
  assert.equal(id, "tournament-1");
  assert.equal((await send({ enabled: true, phoneNumberId: "123", templateName: "hello_world", templateLanguage: "en_US" })).status, 200);
  assert.equal(api.updates.at(-1).values.whatsapp_template_language, "en_US");
  assert.equal((await send({ enabled: false })).status, 200);
  assert.equal(api.updates.at(-1).values.whatsapp_phone_number_id, null);
  assert.equal("whatsapp_template_language" in api.updates.at(-1).values, false);
  const count = api.updates.length;
  for (const body of [
    { enabled: "yes" },
    { enabled: true },
    { enabled: false, phoneNumberId: "abc" },
    { enabled: false, templateName: "Bad Name" },
    { enabled: false, templateLanguage: "fr" },
    { enabled: false, templateLanguage: null },
  ]) assert.equal((await send(body)).status, 400);
  assert.equal(api.updates.length, count);
});

test("RTM visibility rejects invalid values and unauthenticated requests", async () => {
  const handler = createHandler();
  assert.equal((await handler.PATCH(request("no"), context)).status, 400);
  assert.equal(handler.updates.length, 0);
  assert.equal((await createHandler({ authenticated: false }).PATCH(request(false), context)).status, 401);
});

test("RTM visibility reports database failures", async () => {
  const response = await createHandler({ updateError: { message: "database unavailable" } }).PATCH(request(false), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /database unavailable/);
  assert.equal((await createHandler({ updated: false }).PATCH(request(false), context)).status, 404);
});

test("projector player fields save a selection or an empty list", async () => {
  const handler = createHandler();
  for (const fields of [["skill", "previous_team"], []]) {
    const response = await handler.PATCH(new Request("http://localhost/api/admin/auctions/test", {
      method: "PATCH",
      body: JSON.stringify({ action: "projector_player_fields", fields }),
    }), context);
    assert.equal(response.status, 200);
    assert.deepEqual(handler.updates.at(-1).values.projector_player_fields, fields);
  }
});

test("player detail settings save category visibility independently of other fields", async () => {
  const handler = createHandler();
  for (const showCategory of [true, false]) {
    const response = await handler.PATCH(new Request("http://localhost/api/admin/auctions/test", {
      method: "PATCH",
      body: JSON.stringify({ action: "projector_player_fields", fields: ["skill"], showCategory }),
    }), context);
    assert.equal(response.status, 200);
    assert.equal(handler.updates.at(-1).values.show_player_category, showCategory);
    assert.deepEqual(handler.updates.at(-1).values.projector_player_fields, ["skill"]);
  }
  const invalid = await handler.PATCH(new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "projector_player_fields", fields: [], showCategory: "false" }),
  }), context);
  assert.equal(invalid.status, 400);
  assert.equal(handler.updates.length, 2);
});

test("projector player fields reject invalid or duplicate selections", async () => {
  const handler = createHandler();
  for (const fields of [["unknown"], ["skill", "skill"], [null], "skill"]) {
    const response = await handler.PATCH(new Request("http://localhost/api/admin/auctions/test", {
      method: "PATCH",
      body: JSON.stringify({ action: "projector_player_fields", fields }),
    }), context);
    assert.equal(response.status, 400);
  }
  assert.equal(handler.updates.length, 0);
});

test("projector player fields report database failures", async () => {
  const makeRequest = () => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "projector_player_fields", fields: [] }),
  });
  const response = await createHandler({ updateError: { message: "database unavailable" } }).PATCH(makeRequest(), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /database unavailable/);
  assert.equal((await createHandler({ updated: false }).PATCH(makeRequest(), context)).status, 404);
  assert.equal((await createHandler({ authenticated: false }).PATCH(makeRequest(), context)).status, 401);
});

test("projector theme saves either valid theme and rejects other values", async () => {
  const handler = createHandler();
  const makeRequest = (theme) => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "projector_theme", theme }),
  });
  for (const theme of ["classic", "spotlight"]) {
    assert.equal((await handler.PATCH(makeRequest(theme), context)).status, 200);
    assert.equal(handler.updates.at(-1).values.projector_theme, theme);
    assert.equal(handler.updates.at(-1).id, "tournament-1");
  }
  for (const theme of ["other", "", null]) {
    assert.equal((await handler.PATCH(makeRequest(theme), context)).status, 400);
  }
  assert.equal(handler.updates.length, 2);
});

test("projector theme reports authentication and database errors", async () => {
  const makeRequest = () => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "projector_theme", theme: "spotlight" }),
  });
  assert.equal((await createHandler({ authenticated: false }).PATCH(makeRequest(), context)).status, 401);
  const response = await createHandler({ updateError: { message: "database unavailable" } }).PATCH(makeRequest(), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /database unavailable/);
  assert.equal((await createHandler({ updated: false }).PATCH(makeRequest(), context)).status, 404);
});

test("auction color theme saves curated palettes and rejects unsupported values", async () => {
  const handler = createHandler();
  const makeRequest = (theme) => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "color_theme", theme }),
  });
  for (const theme of ["blue", "emerald", "crimson", "violet", "orange", "teal", "magenta", "gold", "light-sky", "light-mint", "light-lavender", "light-peach"]) {
    assert.equal((await handler.PATCH(makeRequest(theme), context)).status, 200);
    assert.equal(handler.updates.at(-1).values.color_theme, theme);
    assert.equal(handler.updates.at(-1).id, "tournament-1");
  }
  for (const theme of ["other", "", null]) {
    assert.equal((await handler.PATCH(makeRequest(theme), context)).status, 400);
  }
  assert.equal(handler.updates.length, 12);
});

test("auction color theme reports authentication and database errors", async () => {
  const makeRequest = () => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "color_theme", theme: "emerald" }),
  });
  assert.equal((await createHandler({ authenticated: false }).PATCH(makeRequest(), context)).status, 401);
  const response = await createHandler({ updateError: { message: "database unavailable" } }).PATCH(makeRequest(), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /database unavailable/);
  assert.equal((await createHandler({ updated: false }).PATCH(makeRequest(), context)).status, 404);
});

test("viewer squad view saves supported values and rejects invalid input", async () => {
  const handler = createHandler();
  const makeRequest = (view) => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "viewer_squad_view", view }),
  });
  for (const view of ["cards", "field"]) {
    assert.equal((await handler.PATCH(makeRequest(view), context)).status, 200);
    assert.equal(handler.updates.at(-1).values.viewer_squad_view, view);
    assert.equal(handler.updates.at(-1).id, "tournament-1");
  }
  for (const view of ["other", "", null]) assert.equal((await handler.PATCH(makeRequest(view), context)).status, 400);
  assert.equal(handler.updates.length, 2);
});

test("viewer squad view reports authentication and database errors", async () => {
  const makeRequest = () => new Request("http://localhost/api/admin/auctions/test", {
    method: "PATCH",
    body: JSON.stringify({ action: "viewer_squad_view", view: "field" }),
  });
  assert.equal((await createHandler({ authenticated: false }).PATCH(makeRequest(), context)).status, 401);
  const response = await createHandler({ updateError: { message: "database unavailable" } }).PATCH(makeRequest(), context);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /database unavailable/);
  assert.equal((await createHandler({ updated: false }).PATCH(makeRequest(), context)).status, 404);
});
