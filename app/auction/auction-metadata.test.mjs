import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(source, identity) {
  const code = ts.transpileModule(readFileSync(new URL(source, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "@/lib/auction/tournament-identity") return { getTournamentIdentity: async () => ({ data: identity, error: null }) };
    return require(name);
  }, exports);
  return exports;
}

test("auction listing uses Beyond Auctions link previews", () => {
  const { metadata } = load("./layout.tsx");
  assert.equal(metadata.openGraph.title, "Beyond Auctions");
  assert.equal(new URL(metadata.openGraph.images[0].url, metadata.metadataBase).href, "https://beyondauctions.vercel.app/beyond-auctions-logo.png");
  assert.equal(metadata.twitter.title, "Beyond Auctions");
});

test("tournament link previews use its name and logo with an auction fallback", async () => {
  const params = Promise.resolve({ tournament: "league" });
  const withLogo = await load("./[tournament]/layout.tsx", { name: "Example League", tournament_logo_url: "https://example.com/logo.png" }).generateMetadata({ params });
  assert.equal(withLogo.openGraph.title, "Example League | Beyond Auctions");
  assert.equal(withLogo.openGraph.images[0].url, "https://example.com/logo.png");
  assert.equal(withLogo.twitter.images[0], "https://example.com/logo.png");
  assert.match(withLogo.description, /Example League/);

  const noLogo = await load("./[tournament]/layout.tsx", { name: "Example League", tournament_logo_url: null }).generateMetadata({ params });
  assert.equal(noLogo.openGraph.images[0].url, "/beyond-auctions-logo.png");
  const missing = await load("./[tournament]/layout.tsx", null).generateMetadata({ params });
  assert.deepEqual(missing, {});
});
