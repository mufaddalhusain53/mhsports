import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function handler(authenticated) {
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => authenticated },
    "@/lib/whatsapp/sale-test": { saleTestConfig: () => ({ token: "secret", phoneNumberId: "123" }) },
    "@/lib/supabase/admin": { supabaseAdmin: { from: (table) => table === "auction_tournaments"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "t", whatsapp_notifications_enabled: true }, error: null }) }) }) }
      : { select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [{ id: "e", player_id: "p", status: "accepted", created_at: "2026-01-02" }, { id: "old", player_id: "p", status: "rejected", created_at: "2026-01-01" }], error: null }) }) }) }) } } },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => dependencies[name], exports);
  return exports.GET;
}

test("sale-test status is admin-only and never returns sender credentials or recipient", async () => {
  const context = { params: Promise.resolve({ slug: "bcl1" }) };
  assert.equal((await handler(false)(new Request("http://localhost"), context)).status, 401);
  const response = await handler(true)(new Request("http://localhost"), context);
  assert.equal(response.status, 200);
  const result = await response.text();
  assert.match(result, /accepted/);
  assert.doesNotMatch(result, /rejected/);
  assert.doesNotMatch(result, /secret|private|123/);
});
