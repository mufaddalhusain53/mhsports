import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const code = ts.transpileModule(
  readFileSync(new URL("./route.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText;

function createHandler() {
  let saved;
  const supabaseAdmin = {
    from(table) {
      if (table === "qc100_jersey_settings") return {
        select() { return this; },
        eq() { return this; },
        async single() { return { data: { enabled: true }, error: null }; },
      };
      return {
        async insert(values) {
          if (saved) return { error: { code: "23505" } };
          saved = values;
          return { error: null };
        },
        select() { return this; },
        eq() { return this; },
        async maybeSingle() { return { data: saved, error: null }; },
      };
    },
  };
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "next/server") return { NextResponse: Response };
    if (name === "@/lib/supabase/admin") return { supabaseAdmin };
    if (name === "@/lib/jersey-options") return require("../../../lib/jersey-options.ts");
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  return { post: exports.POST, saved: () => saved };
}

const details = {
  id: "cb03395b-34e9-4c80-a205-e62e3072c142",
  player_name: "Test Player",
  team: "Royal Strikers",
  jersey_size: "M/40",
  jersey_option: "1 Half",
};

function request(body) {
  return new Request("http://localhost/api/quadclash100-jersey", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("blank and omitted jersey names are saved blank and retries stay idempotent", async () => {
  for (const jerseyName of ["", "  ", undefined]) {
    const handler = createHandler();
    const body = { ...details, jersey_name: jerseyName };
    assert.equal((await handler.post(request(body))).status, 201);
    assert.equal(handler.saved().jersey_name, "");
    assert.equal((await handler.post(request(body))).status, 200);
  }
});

test("player name remains required and invalid jersey names are rejected", async () => {
  const handler = createHandler();
  for (const body of [
    { ...details, player_name: " " },
    { ...details, jersey_name: 42 },
    { ...details, jersey_name: "x".repeat(101) },
  ]) {
    assert.equal((await handler.post(request(body))).status, 400);
  }
  assert.equal(handler.saved(), undefined);
  assert.equal((await handler.post(request({ ...details, jersey_name: "  Jersey Name  " }))).status, 201);
  assert.equal(handler.saved().jersey_name, "Jersey Name");
});

test("two full sleeves can be submitted without a jersey name", async () => {
  const handler = createHandler();
  const response = await handler.post(request({ ...details, jersey_name: "", jersey_option: "2 Full" }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { success: true, amount: 800, status: "pending" });
  assert.equal(handler.saved().jersey_name, "");
});

test("payment status returns jersey details for pending and paid requests", async () => {
  const paymentCode = ts.transpileModule(
    readFileSync(new URL("./payment/route.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }
  ).outputText;
  let row = { player_name: "Test Player", jersey_name: "", team: "Royal Strikers", jersey_size: "40", jersey_option: "1 Full", payment_status: "pending", payment_provider: "manual_qr", amount: 150 };
  const jerseyDetails = { playerName: "Test Player", jerseyName: "", team: "Royal Strikers", jerseySize: "40", jerseyOption: "1 Full" };
  const exports = {};
  new Function("require", "exports", paymentCode)((name) => {
    if (name === "next/server") return { NextResponse: Response };
    if (name === "@/lib/cashfree-jersey") return { getJerseyRequest: async () => row };
    if (name === "@/lib/jersey-options") return require("../../../lib/jersey-options.ts");
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  const url = `http://localhost/api/quadclash100-jersey/payment?request=${details.id}`;
  let response = await exports.GET(new Request(url));
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    status: "pending", amount: 150, manual: true, playerName: "Test Player", team: "Royal Strikers", details: jerseyDetails,
  });
  row = { ...row, payment_status: "paid" };
  response = await exports.GET(new Request(url));
  assert.deepEqual(await response.json(), { status: "paid", amount: 150, manual: true, details: jerseyDetails });
});
