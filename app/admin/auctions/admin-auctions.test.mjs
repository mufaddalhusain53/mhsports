import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(new URL("./admin-auctions.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function renderPage({ tournaments = [], loading = false, loadError = "" } = {}) {
  const states = [tournaments, "", "", "", false, loading, loadError];
  let index = 0;
  const react = { ...React, useState: () => [states[index++], () => {}], useEffect: () => {} };
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "@/app/components/AuctionImage") return { __esModule: true, default: ({ src, alt }) => React.createElement("img", { src, alt }) };
    return require(name);
  }, exports);
  return renderToStaticMarkup(exports.default());
}

test("management list distinguishes loading, errors, and an empty result", () => {
  const loading = renderPage({ loading: true });
  assert.match(loading, /Loading tournaments/);
  assert.doesNotMatch(loading, /No auction tournaments created yet/);

  const error = renderPage({ loadError: "Unable to load tournaments." });
  assert.match(error, /role="alert"[^>]*>Unable to load tournaments/);
  assert.doesNotMatch(error, /No auction tournaments created yet/);

  assert.match(renderPage(), /No auction tournaments created yet/);
});

test("management list retains tournament links and statuses", () => {
  const html = renderPage({ tournaments: [{ id: "1", name: "Example League", slug: "example", status: "live" }] });
  assert.match(html, /href="\/admin\/auctions\/example"/);
  assert.match(html, /Example League/);
  assert.match(html, /\/auction\/example/);
  assert.match(html, />live<\/span>/);
});

test("management list shows tournament logos and falls back to initials", () => {
  const html = renderPage({ tournaments: [
    { id: "1", name: "Example League", slug: "example", status: "live", tournament_logo_url: "https://example.com/logo.png" },
    { id: "2", name: "Other League", slug: "other", status: "setup", tournament_logo_url: null },
  ] });
  assert.match(html, /src="https:\/\/example\.com\/logo\.png" alt=""/);
  assert.match(html, />OL<\/span>/);
  assert.doesNotMatch(html, />EL<\/span>/);
});

test("admin tournament list includes the stored logo URL", async () => {
  const routeCode = ts.transpileModule(readFileSync(new URL("../../api/admin/auctions/route.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  let selected = "";
  const exports = {};
  new Function("require", "exports", routeCode)((name) => {
    if (name === "@/lib/admin/auth") return { isAdminAuthenticated: async () => true };
    if (name === "@/lib/supabase/admin") return { supabaseAdmin: { from: () => ({ select: (columns) => {
      selected = columns;
      return { order: async () => ({ data: [{ tournament_logo_url: "https://example.com/logo.png" }], error: null }) };
    } }) } };
    if (name === "next/server") return { NextResponse: { json: (body) => body } };
    return require(name);
  }, exports);
  const result = await exports.GET();
  assert.ok(selected.split(",").includes("tournament_logo_url"));
  assert.equal(result.tournaments[0].tournament_logo_url, "https://example.com/logo.png");
});
