import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { NextRequest } = require("next/server");
const compile = (path) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

let token;
const store = {
  get: () => token ? { value: token } : undefined,
  set: (_name, value) => { token = value; },
};
const dependencies = {
  jose: require("jose"),
  "node:crypto": require("node:crypto"),
  "next/headers": { cookies: async () => store },
  "next/server": require("next/server"),
};
function load(path) {
  const exports = {};
  new Function("require", "exports", "process", compile(path))((name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, exports, { env: { ADMIN_SESSION_SECRET: "test-secret", NODE_ENV: "production" } });
  return exports;
}
dependencies["@/lib/auction/domains"] = load("../auction/domains.ts");
dependencies["@/lib/admin/auth"] = load("./auth.ts");
dependencies["@/lib/admin/auction-handoff"] = load("./auction-handoff.ts");
const start = load("../../app/api/admin/auction-handoff/start/route.ts");
const issue = load("../../app/api/admin/auction-handoff/issue/route.ts");
const complete = load("../../app/api/admin/auction-handoff/complete/route.ts");
const auth = dependencies["@/lib/admin/auth"];
const cookieName = dependencies["@/lib/admin/auction-handoff"].AUCTION_HANDOFF_COOKIE;

test("handoff transfers only a valid super session to the initiating browser without extending it", async () => {
  token = undefined;
  const startUrl = "https://beyondauctions.vercel.app/api/admin/auction-handoff/start?next=%2Fadmin%2Fauctions%2Ftest%2Frun%3Ftab%3Dplayers";
  const started = await start.GET(new NextRequest(startUrl));
  const verifier = started.cookies.get(cookieName)?.value;
  assert.match(verifier, /^[a-f0-9]{64}$/);
  assert.match(started.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(started.headers.get("set-cookie"), /Secure/i);
  assert.equal(started.headers.get("referrer-policy"), "no-referrer");

  await auth.createAdminSession("super", Math.floor(Date.now() / 1000) + 600);
  const original = await auth.getAdminSession();
  const issued = await issue.GET(new NextRequest(started.headers.get("location")));
  const callback = issued.headers.get("location");
  assert.equal(new URL(callback).hostname, "beyondauctions.vercel.app");

  token = undefined;
  const wrong = await complete.GET(new NextRequest(callback, { headers: { cookie: `${cookieName}=${"0".repeat(64)}` } }));
  assert.equal(wrong.status, 400);
  assert.equal(await auth.getAdminRole(), null);
  const completed = await complete.GET(new NextRequest(callback, { headers: { cookie: `${cookieName}=${verifier}` } }));
  assert.equal(completed.status, 307);
  assert.equal(completed.headers.get("location"), "https://beyondauctions.vercel.app/admin/auctions/test/run?tab=players");
  assert.equal(completed.cookies.get(cookieName).value, "");
  const transferred = await auth.getAdminSession();
  assert.equal(transferred.role, "super");
  assert.equal(transferred.expiresAt, original.expiresAt);
});

test("viewer sessions cannot issue tickets and unsafe destinations are rejected", async () => {
  await auth.createAdminSession("viewer");
  const challenge = createHash("sha256").update("test").digest("hex");
  const url = new URL("https://mhsports53.vercel.app/api/admin/auction-handoff/issue");
  url.searchParams.set("next", "/admin/auctions");
  url.searchParams.set("challenge", challenge);
  const response = await issue.GET(new NextRequest(url));
  assert.equal(response.headers.get("location"), "https://beyondauctions.vercel.app/admin/auctions");
  for (const next of ["//evil.test/admin/auctions", "/admin/auctions/../../admin", "/admin/auctions\\@evil.test", "/admin/auctions#fragment"]) {
    const invalid = new URL("https://beyondauctions.vercel.app/api/admin/auction-handoff/start");
    invalid.searchParams.set("next", next);
    assert.equal((await start.GET(new NextRequest(invalid))).status, 400, next);
  }
});

test("tickets reject wrong challenges, expired sessions and invalid signatures", async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 120;
  const ticket = await auth.createAuctionHandoff("valid", "/admin/auctions", expiresAt);
  await assert.rejects(auth.verifyAuctionHandoff(ticket, "wrong"));
  await assert.rejects(auth.verifyAuctionHandoff(`${ticket.slice(0, -1)}!`, "valid"));
  await assert.rejects(auth.createAuctionHandoff("valid", "/admin/auctions", Math.floor(Date.now() / 1000) - 1));
});
