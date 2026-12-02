import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
function compile(path, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name in dependencies) return dependencies[name];
    if (name === "next/link") return { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) };
    return require(name);
  }, exports);
  return exports;
}

const policy = compile("./PolicyPage.tsx");
const privacy = compile("./privacy/page.tsx", { "../PolicyPage": policy });
const deletion = compile("./datadeletion/page.tsx", { "../PolicyPage": policy });

test("privacy and deletion pages provide the public contact and link to each other", () => {
  const privacyHtml = renderToStaticMarkup(React.createElement(privacy.default));
  const deletionHtml = renderToStaticMarkup(React.createElement(deletion.default));
  assert.match(privacyHtml, /Privacy policy/);
  assert.match(privacyHtml, /names, player details, photos and results/i);
  assert.match(privacyHtml, /href="\/auction\/datadeletion"/);
  assert.match(deletionHtml, /Requests are handled manually/);
  assert.match(deletionHtml, /href="\/auction\/privacy"/);
  for (const html of [privacyHtml, deletionHtml]) {
    assert.match(html, /mailto:mufaddalhusainsports@gmail\.com/);
  }
});
