import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const compile = (path, jsx = false) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: jsx ? ts.JsxEmit.ReactJSX : undefined },
}).outputText;
const urls = {};
new Function("exports", compile("../../lib/auction/image-url.ts"))(urls);
const component = {};
new Function("require", "exports", compile("./AuctionImage.tsx", true))((name) => {
  if (name === "@/lib/auction/image-url") return urls;
  if (name === "next/image") return { __esModule: true, default: ({ src, alt, referrerPolicy }) => React.createElement("img", { src, alt, referrerPolicy }) };
  return require(name);
}, component);

test("Google Drive photos omit the referrer, without changing other image requests", () => {
  for (const src of [
    "https://drive.google.com/file/d/example-id/view",
    "https://drive.google.com/thumbnail?id=example-id&sz=w1000",
  ]) {
    const html = renderToStaticMarkup(React.createElement(component.default, { src, alt: "", width: 40, height: 40, className: "" }));
    assert.match(html, /src="https:\/\/drive\.google\.com\/thumbnail\?/);
    assert.match(html, /referrerPolicy="no-referrer"/i);
  }
  const other = renderToStaticMarkup(React.createElement(component.default, { src: "https://example.com/image.png", alt: "", width: 40, height: 40, className: "" }));
  assert.doesNotMatch(other, /referrerPolicy=/i);
});
