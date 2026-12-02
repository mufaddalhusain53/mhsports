import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function createHandler() {
  const inserts = [];
  const dependencies = {
    "next/server": { NextResponse: Response },
    "@/lib/admin/auth": { isAdminAuthenticated: async () => true },
    "@/lib/supabase/admin": { supabaseAdmin: { from: () => ({
      insert: (row) => {
        inserts.push(row);
        return { select: () => ({ single: async () => ({ data: row, error: null }) }) };
      },
    }) } },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => dependencies[name], exports);
  return { POST: exports.POST, inserts };
}

test("policy paths cannot be used as tournament slugs", async () => {
  const handler = createHandler();
  for (const body of [{ name: "Privacy" }, { name: "Event", slug: "DataDeletion" }]) {
    const response = await handler.POST(new Request("http://localhost", { method: "POST", body: JSON.stringify(body) }));
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /reserved/);
  }
  assert.equal(handler.inserts.length, 0);
  const response = await handler.POST(new Request("http://localhost", { method: "POST", body: JSON.stringify({ name: "Cricket" }) }));
  assert.equal(response.status, 201);
  assert.equal(handler.inserts[0].slug, "cricket");
});
