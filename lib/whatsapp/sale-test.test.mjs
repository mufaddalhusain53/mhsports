import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./sale.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const require = createRequire(import.meta.url);
const configured = {
  WHATSAPP_PHONE_NUMBER_ID: "123",
  WHATSAPP_ACCESS_TOKEN: "token",
};
const templateData = {
  tournamentName: "Tournament",
  playerName: "Player",
  teamName: "Team",
  auctionValue: "1000",
  auctionLink: "https://example.com/auction",
};

function createModule({
  env = configured,
  contact = { whatsapp_number: "+919999999999", player_consent: true },
  contactError = null,
  enabled = true,
  sender = { whatsapp_phone_number_id: "123", whatsapp_template_name: "hello_world", whatsapp_template_language: "en_US" },
  fetchImpl = async () => Response.json({ messages: [{ id: "message-id" }] }),
  logger = console,
} = {}) {
  let status = "pending";
  const calls = [];
  const db = { from(table) {
    if (table === "auction_tournaments") return { select: () => ({ eq: (key, value) => {
      assert.equal(key, "id");
      assert.equal(value, "tournament");
      return { maybeSingle: async () => ({ data: { whatsapp_notifications_enabled: enabled, ...sender }, error: null }) };
    } }) };
    if (table === "auction_player_contacts") return { select: () => ({ eq: (key, value) => {
      assert.equal(key, "player_id");
      assert.equal(value, "sold-player");
      return { maybeSingle: async () => ({ data: contact, error: contactError }) };
    } }) };
    assert.equal(table, "auction_whatsapp_sale_tests");
    return { update(values) {
      const filters = [];
      const run = () => {
        if (filters.find(([key]) => key === "status")?.[1] !== status) return { data: null, error: null };
        status = values.status;
        return { data: { player_id: "sold-player", tournament_id: "tournament" }, error: null };
      };
      const query = {
        eq(key, value) { filters.push([key, value]); return query; },
        select() { return query; },
        async maybeSingle() { return run(); },
        then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
      };
      return query;
    } };
  } };
  const exports = {};
  new Function("require", "exports", "process", "fetch", "console", compiled)(
    (name) => {
      if (name === "@/lib/supabase/admin") return { supabaseAdmin: db };
      if (name === "@/lib/whatsapp/template-language") return require("./template-language.ts");
      throw new Error(`Unexpected dependency: ${name}`);
    }, exports, { env }, async (...args) => { calls.push(args); return fetchImpl(...args); }, logger,
  );
  return { ...exports, calls, getStatus: () => status };
}

test("rejection diagnostics log only safe error codes, even for malformed responses", async () => {
  for (const [fetchImpl, expectedCode, expectedSubcode, expectedMismatch] of [
    [async () => Response.json({ error: { code: 132000, error_subcode: 42, message: "private details", error_data: { details: "body: number of localizable_params (5) does not match the expected number of params (1)" } } }, { status: 400 }), 132000, 42, "body:5/1"],
    [async () => Response.json({ error: { code: 132000, error_data: { details: "private details" } } }, { status: 400 }), 132000, undefined, undefined],
    [async () => new Response("private response", { status: 403 }), undefined, undefined, undefined],
  ]) {
    const logs = [];
    const api = createModule({ fetchImpl, logger: { error: (...args) => logs.push(args) } });
    await api.dispatchSaleTest("event", api.saleTestConfig(), {
      tournamentName: "Tournament", playerName: "Player", teamName: "Team",
      auctionValue: "1000", auctionLink: "https://example.com/auction",
    });
    assert.equal(api.getStatus(), "rejected");
    assert.deepEqual(logs, [[
      `WhatsApp sale message rejected by Meta: testId=event httpStatus=${expectedCode ? 400 : 403} errorCode=${expectedCode ?? "unavailable"} errorSubcode=${expectedSubcode ?? "unavailable"} parameterMismatch=${expectedMismatch ?? "unavailable"}`,
    ]]);
  }
});

test("sends the language selected for each tournament", async () => {
  for (const language of ["en", "en_US"]) {
    const api = createModule({ sender: { whatsapp_phone_number_id: "123", whatsapp_template_name: "hello_world", whatsapp_template_language: language } });
    await api.dispatchSaleTest("event", api.saleTestConfig(), templateData);
    assert.equal(JSON.parse(api.calls[0][1].body).template.language.code, language);
    assert.equal(api.getStatus(), "accepted");
  }
});

test("live-sale test requires the access token", () => {
  assert.match(createModule({ env: {} }).saleTestConfig().error, /missing/);
});

test("live-sale test uses the tournament's own phone number ID and template", async () => {
  const api = createModule({ sender: { whatsapp_phone_number_id: "456", whatsapp_template_name: "3p_direct_integration_test_template", whatsapp_template_language: "en_US" } });
  await api.dispatchSaleTest("event", api.saleTestConfig(), templateData);
  assert.match(api.calls[0][0], /\/456\/messages$/);
  const template = JSON.parse(api.calls[0][1].body).template;
  assert.equal(template.name, "3p_direct_integration_test_template");
  assert.deepEqual(template.language, { code: "en_US" });
  assert.deepEqual(template.components[0].parameters[0], {
    type: "text",
    parameter_name: "tournament_name",
    text: templateData.tournamentName,
  });
});

test("missing or invalid tournament sender settings never send", async () => {
  for (const sender of [
    { whatsapp_phone_number_id: null, whatsapp_template_name: "hello_world", whatsapp_template_language: "en_US" },
    { whatsapp_phone_number_id: "abc", whatsapp_template_name: "hello_world", whatsapp_template_language: "en_US" },
    { whatsapp_phone_number_id: "123", whatsapp_template_name: "Bad Name", whatsapp_template_language: "en_US" },
    { whatsapp_phone_number_id: "123", whatsapp_template_name: "hello_world", whatsapp_template_language: "fr" },
    { whatsapp_phone_number_id: "123", whatsapp_template_name: "hello_world" },
  ]) {
    const api = createModule({ sender });
    await api.dispatchSaleTest("event", api.saleTestConfig());
    assert.equal(api.getStatus(), "settings_error");
    assert.equal(api.calls.length, 0);
  }
});

test("a claimed test uses the sold player's private number and cannot be sent twice", async () => {
  for (const phone of ["+919999999999", "+918888888888"]) {
    const api = createModule({ contact: { whatsapp_number: phone, player_consent: true } });
    const config = api.saleTestConfig();
    await api.dispatchSaleTest("event", config, templateData);
    await api.dispatchSaleTest("event", config, templateData);
    assert.equal(api.calls.length, 1);
    assert.equal(api.getStatus(), "accepted");
    assert.deepEqual(JSON.parse(api.calls[0][1].body), {
      messaging_product: "whatsapp", to: phone,
      type: "template",
      template: {
        name: "hello_world",
        language: { code: "en_US" },
        components: [
          {
            type: "header",
            parameters: [{ type: "text", parameter_name: "tournament_name", text: templateData.tournamentName }],
          },
          {
            type: "body",
            parameters: [
              { type: "text", parameter_name: "tournament_name", text: templateData.tournamentName },
              { type: "text", parameter_name: "player_name", text: templateData.playerName },
              { type: "text", parameter_name: "team_name", text: templateData.teamName },
              { type: "text", parameter_name: "auction_value", text: templateData.auctionValue },
              { type: "text", parameter_name: "auction_link", text: templateData.auctionLink },
            ],
          },
        ],
      },
    });
  }
});

test("missing consent, missing number, or failed lookup never sends a message", async () => {
  for (const [options, expected] of [
    [{ contact: null }, "no_consent"],
    [{ contact: { whatsapp_number: "+919999999999", player_consent: false } }, "no_consent"],
    [{ contact: { whatsapp_number: "+919999999999", player_consent: null } }, "no_consent"],
    [{ contact: { whatsapp_number: null, player_consent: true } }, "no_number"],
    [{ contact: { whatsapp_number: "invalid", player_consent: true } }, "no_number"],
    [{ contactError: { message: "lookup unavailable" } }, "contact_error"],
  ]) {
    const api = createModule(options);
    await api.dispatchSaleTest("event", api.saleTestConfig());
    assert.equal(api.getStatus(), expected);
    assert.equal(api.calls.length, 0);
  }
});

test("turning off a tournament prevents a queued test from sending", async () => {
  const api = createModule({ enabled: false });
  await api.dispatchSaleTest("event", api.saleTestConfig());
  assert.equal(api.getStatus(), "disabled");
  assert.equal(api.calls.length, 0);
});

test("provider rejection and ambiguous responses are recorded without retry", async () => {
  for (const [fetchImpl, expected] of [
    [async () => Response.json({}, { status: 400 }), "rejected"],
    [async () => Response.json({}, { status: 500 }), "uncertain"],
    [async () => { throw new Error("timeout"); }, "uncertain"],
    [async () => Response.json({}), "uncertain"],
  ]) {
    const api = createModule({ fetchImpl });
    await api.dispatchSaleTest("event", api.saleTestConfig(), templateData);
    await api.dispatchSaleTest("event", api.saleTestConfig(), templateData);
    assert.equal(api.getStatus(), expected);
    assert.equal(api.calls.length, 1);
  }
});
