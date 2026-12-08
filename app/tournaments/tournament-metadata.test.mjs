import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);

test("tournament link previews use their own names and logos", () => {
  for (const [path, name, logo] of [
    ["./friendshipcup/layout.tsx", "Friendship Cup", "friendship-cup-logo.png"],
    ["./quadclash100/layout.tsx", "QuadClash 100", "quadclash100-season2-logo.png"],
  ]) {
    const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const exports = {};
    new Function("require", "exports", source)(require, exports);
    const { metadata } = exports;
    assert.equal(metadata.openGraph.title, name);
    assert.match(metadata.openGraph.description, new RegExp(name));
    assert.equal(new URL(metadata.openGraph.images[0].url, metadata.metadataBase).href, `https://mhsports53.vercel.app/${logo}`);
    assert.equal(metadata.twitter.title, name);
    assert.equal(metadata.twitter.images[0], `/${logo}`);
  }
});
