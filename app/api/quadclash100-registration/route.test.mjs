import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);

function compile(path, dependencies) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name in dependencies) return dependencies[name];
    return require(name);
  }, exports);
  return exports;
}

const tokenHelpers = compile("../../../lib/quadclash-registration-summary.ts", {});

function setup({ existing = false, lookupError = null, insertError = null, summaryError = null, enabled = true, settingsError = null, settingsGate = null, settingsThrows = false, lookupThrows = false } = {}) {
  const state = { inserted: null, removed: [], summaryHash: null, summaryRecord: null, checks: [], selected: [], lookupStarted: false, uploaded: 0 };
  const supabaseAdmin = {
    from(table) {
      let columns;
      return {
        select(value) { columns = value; state.selected.push([table, columns]); return this; },
        eq(column, value) {
          state.checks.push([table, column, value]);
          if (column === "summary_token_hash") state.summaryHash = value;
          return this;
        },
        limit() { return this; },
        async single() {
          if (settingsGate) await settingsGate;
          if (settingsThrows) throw new Error("settings failure");
          return { data: { enabled }, error: settingsError };
        },
        async maybeSingle() {
          if (columns?.includes("first_name")) return { data: state.summaryRecord, error: summaryError };
          state.lookupStarted = true;
          if (lookupThrows) throw new Error("lookup failure");
          return { data: existing ? { id: 1 } : null, error: lookupError };
        },
        async insert(row) {
          assert.equal(table, "qc100_player_registrations");
          state.inserted = row;
          return { error: insertError };
        },
      };
    },
    storage: {
      from() {
        return {
          async upload() { state.uploaded++; return { error: null }; },
          getPublicUrl() { return { data: { publicUrl: "https://example.test/photo.png" } }; },
          async remove(paths) { state.removed.push(...paths); return { error: null }; },
        };
      },
    },
  };
  const deps = {
    "next/server": { NextResponse: Response },
    "@/lib/quadclash-registration-summary": tokenHelpers,
    "@/lib/supabase/admin": { supabaseAdmin },
  };
  return {
    state,
    registration: compile("./route.ts", deps),
    check: compile("./check/route.ts", deps),
    summary: compile("./summary/route.ts", deps),
  };
}

function contactRequest(body) {
  return new Request("http://localhost/api/quadclash100-registration/check", {
    method: "POST", headers: { "content-type": "application/json" }, body,
  });
}

test("contact check returns only the registered status and queries the normalized pair", async () => {
  for (const existing of [false, true]) {
    const { check, state } = setup({ existing });
    const response = await check.POST(contactRequest(JSON.stringify({
      phone_number: "9876543210", its_id: "12345678",
    })));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(await response.json(), { registered: existing });
    assert.ok(state.selected.some(([table, columns]) => table === "qc100_player_registrations" && columns === "id"));
    assert.ok(state.checks.some(([table, column, value]) => table === "qc100_player_registrations" && column === "phone_number" && value === "+919876543210"));
    assert.ok(state.checks.some(([table, column, value]) => table === "qc100_player_registrations" && column === "its_id" && value === "12345678"));
  }
});

test("contact check rejects malformed input and surfaces unavailable registration and lookup errors", async () => {
  for (const body of ["{", "null", "{}", '{"phone_number":"987654321x","its_id":"12345678"}', '{"phone_number":"9876543210","its_id":"1234567"}']) {
    const { check, state } = setup();
    const response = await check.POST(contactRequest(body));
    assert.equal(response.status, 400);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(state.selected, []);
  }
  const body = JSON.stringify({ phone_number: "9876543210", its_id: "12345678" });
  for (const [options, status] of [
    [{ enabled: false }, 403],
    [{ settingsError: { message: "settings unavailable" } }, 500],
    [{ lookupError: { message: "lookup unavailable" } }, 500],
  ]) {
    const { check } = setup(options);
    const response = await check.POST(contactRequest(body));
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(typeof (await response.json()).error, "string");
  }
});

function registrationRequest(names = {}) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    first_name: "Test", last_name: "Player", phone_number: "9876543210",
    age: "25", its_id: "12345678", season1_team: "Strikers", role: "Bowler",
    batting_style: "RH Top Order", bowling_style: "Off Spin", consent: "yes",
    ...names,
  })) form.set(name, value);
  form.set("photo", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }), "photo.png");
  return new Request("http://localhost/api/quadclash100-registration", { method: "POST", body: form });
}

function summaryRequest(body) {
  return new Request("http://localhost/api/quadclash100-registration/summary", {
    method: "POST", headers: { "content-type": "application/json" }, body,
  });
}

test("registration saves first and last names in title case", async () => {
  const { registration, state } = setup();
  const response = await registration.POST(registrationRequest({
    first_name: "  mOHSIN aLI  ",
    last_name: "  d’COSTA-ÉLIE  ",
  }));
  assert.equal(response.status, 201);
  assert.equal(state.inserted.first_name, "Mohsin Ali");
  assert.equal(state.inserted.last_name, "D’Costa-Élie");
});

test("registration checks duplicates while settings are loading", async () => {
  let release;
  const settingsGate = new Promise((resolve) => { release = resolve; });
  const { registration, state } = setup({ settingsGate });
  const response = registration.POST(registrationRequest());
  try {
    for (let attempt = 0; attempt < 20 && !state.lookupStarted; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(state.lookupStarted, true);
    assert.equal(state.uploaded, 0);
  } finally {
    release();
  }
  assert.equal((await response).status, 201);
});

test("parallel checks preserve closed and invalid registration handling", async () => {
  for (const [options, input, status] of [
    [{ enabled: false, existing: true }, {}, 403],
    [{ enabled: false, lookupThrows: true }, {}, 403],
    [{ settingsError: { message: "unavailable" } }, {}, 500],
    [{ settingsThrows: true }, {}, 500],
    [{ lookupThrows: true }, {}, 500],
    [{}, { age: "101" }, 400],
  ]) {
    const { registration, state } = setup(options);
    assert.equal((await registration.POST(registrationRequest(input))).status, status);
    assert.equal(state.uploaded, 0);
    assert.equal(state.inserted, null);
  }
  const { registration } = setup();
  const malformed = new Request("http://localhost/api/quadclash100-registration", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=broken" },
    body: "not a multipart body",
  });
  assert.equal((await registration.POST(malformed)).status, 400);
});

test("new registration stores only a token hash and the private token retrieves its summary", async () => {
  const { registration, summary, state } = setup();
  const response = await registration.POST(registrationRequest());
  assert.equal(response.status, 201);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const { summaryToken } = await response.json();
  assert.match(summaryToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(state.inserted.summary_token_hash, tokenHelpers.hashRegistrationSummaryToken(summaryToken));
  assert.notEqual(state.inserted.summary_token_hash, summaryToken);

  state.summaryRecord = { first_name: "Test", last_name: "Player" };
  const result = await summary.POST(summaryRequest(JSON.stringify({ token: summaryToken })));
  assert.equal(result.status, 200);
  assert.match(result.headers.get("cache-control"), /no-store/);
  assert.equal(state.summaryHash, state.inserted.summary_token_hash);
  assert.deepEqual(await result.json(), { registration: state.summaryRecord });
});

test("duplicate registration does not disclose a name, summary, or private token", async () => {
  const { registration, state } = setup({ existing: true });
  const response = await registration.POST(registrationRequest());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "You are already registered." });
  assert.equal(state.inserted, null);
});

test("a concurrent duplicate removes the uploaded photo without issuing a link", async () => {
  const { registration, state } = setup({
    insertError: { code: "23505", message: "qc100_player_registrations_its_id_phone_number_unique" },
  });
  const response = await registration.POST(registrationRequest());
  assert.equal(response.status, 409);
  assert.equal(state.removed.length, 1);
  assert.deepEqual(await response.json(), { error: "You are already registered." });
});

test("summary requires a valid private token and reports lookup errors", async () => {
  const { summary, state } = setup();
  for (const body of ["{", "null", "{}", '{"token":"not-a-token"}']) {
    const response = await summary.POST(summaryRequest(body));
    assert.equal(response.status, 400);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  assert.equal(state.summaryHash, null);

  const token = tokenHelpers.createRegistrationSummaryToken();
  assert.equal((await summary.POST(summaryRequest(JSON.stringify({ token })))).status, 404);
  const failed = setup({ summaryError: { message: "database unavailable" } });
  assert.equal((await failed.summary.POST(summaryRequest(JSON.stringify({ token })))).status, 500);
});

test("existing registrations can be viewed using the contact pair, without exposing extra fields", async () => {
  const { summary, state } = setup();
  state.summaryRecord = { first_name: "Test", last_name: "Player" };
  const response = await summary.POST(summaryRequest(JSON.stringify({
    phone_number: "9876543210", its_id: "12345678",
  })));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await response.json(), { registration: state.summaryRecord });
  assert.ok(state.checks.some(([, column, value]) => column === "phone_number" && value === "+919876543210"));
  assert.ok(state.checks.some(([, column, value]) => column === "its_id" && value === "12345678"));
  const selected = state.selected.find(([table]) => table === "qc100_player_registrations")[1];
  assert.ok(!selected.includes("summary_token_hash"));

  const missing = setup();
  assert.equal((await missing.summary.POST(summaryRequest(JSON.stringify({
    phone_number: "9876543210", its_id: "12345678",
  })))).status, 404);
  const failed = setup({ summaryError: { message: "lookup unavailable" } });
  assert.equal((await failed.summary.POST(summaryRequest(JSON.stringify({
    phone_number: "9876543210", its_id: "12345678",
  })))).status, 500);
  for (const body of [
    { phone_number: "987654321x", its_id: "12345678" },
    { phone_number: "9876543210", its_id: "1234567" },
  ]) {
    assert.equal((await summary.POST(summaryRequest(JSON.stringify(body)))).status, 400);
  }
});
