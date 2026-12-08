import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const contact = require("../../../../lib/beyond-boundaries-contact.ts");
const code = ts.transpileModule(
  readFileSync(new URL("./jersey-form.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function renderJerseyForm(states, updates = [], effects = []) {
  let stateIndex = 0;
  const react = {
    useState: () => {
      const index = stateIndex++;
      return [states.shift(), (value) => { updates.push([index, value]); }];
    },
    useRef: (initial) => ({ current: initial }),
    useEffect: (effect) => { effects.push(effect); },
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "next/image") return { default: () => null };
    if (name === "../registration-select") return { default: () => null };
    if (name === "../registration/registration-error") return { default: "registration-error" };
    if (name === "../../../components/TournamentLogo") return { default: "tournament-logo" };
    if (name === "@/lib/beyond-boundaries-contact") return contact;
    if (name === "@/lib/jersey-options") return require("../../../../lib/jersey-options.ts");
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  return exports.default();
}

function find(node, predicate) {
    if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
    if (!node || typeof node !== "object") return undefined;
    if (predicate(node)) return node;
    return find(node.props?.children, predicate);
}

test("loading shows the tournament logo, while a status error remains visible", () => {
  const loading = renderJerseyForm(["", "", false, undefined, null, null, false]);
  assert.equal(loading.props.role, "status");
  assert.equal(loading.props["aria-label"], "Loading jersey form");
  assert.ok(find(loading, (node) => node.type === "tournament-logo" && node.props.tournament === "quadclash100"));

  const failed = renderJerseyForm(["", "Status check failed.", false, null, null, null, false]);
  assert.ok(find(failed, (node) => node.props?.children === "Jersey form unavailable"));
  assert.ok(find(failed, (node) => node.props?.children === "Status check failed."));

  const closed = renderJerseyForm(["", "", false, false, null, null, false]);
  assert.ok(find(closed, (node) => node.props?.children === "Jersey form closed"));
  assert.ok(find(closed, (node) => node.props?.children === "New jersey requests are currently closed."));
});

test("returning payment requests load even if the form status check fails", async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    for (const statusFails of [false, true]) {
      const updates = [];
      const effects = [];
      const calls = [];
      globalThis.fetch = async (url) => {
        calls.push(url);
        if (url === "/api/quadclash100-jersey") {
          if (statusFails) throw new Error("Status check failed.");
          return { ok: true, json: async () => ({ enabled: false }) };
        }
        return { ok: true, json: async () => ({ status: "pending", amount: 150, manual: true }) };
      };
      Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { href: "https://example.com/jerseyform?request=abc" } } });
      renderJerseyForm(["", "", false, undefined, null, null, false], updates, effects);
      effects[0]();
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(calls, ["/api/quadclash100-jersey", "/api/quadclash100-jersey/payment?request=abc"]);
      assert.ok(updates.some(([index, value]) => index === 3 && value === (statusFails ? null : false)));
      assert.ok(updates.some(([index, value]) => index === 4 && value === "abc"));
      assert.ok(updates.some(([index, value]) => index === 5 && value?.status === "pending"));
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
  }
});

test("pending jersey payment links to Beyond Boundaries with the requested message", () => {
  const tree = renderJerseyForm(["", "", false, true, "request-id", { status: "pending", amount: 150, manual: true }]);
  const link = find(tree, (node) => node.type === "a" && node.props["aria-label"] === "Payment Confirmation via WhatsApp");
  assert.ok(link);
  const actual = new URL(link.props.href);
  const original = new URL(contact.BEYOND_BOUNDARIES_WHATSAPP_URL);
  assert.equal(actual.origin + actual.pathname, original.origin + original.pathname);
  assert.equal(actual.searchParams.get("text"), "Hi,\nI have made payment towards the jersey modification, please approve my request.");
});

test("UPI ID can be copied and clipboard failures show a fallback", async () => {
  const updates = [];
  const tree = renderJerseyForm(["", "", false, true, "request-id", { status: "pending", amount: 150, manual: true }, false], updates);
  const paymentQr = find(tree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr");
  assert.ok(paymentQr);
  const qr = paymentQr.type();
  const button = find(qr, (node) => node.type === "button" && node.props["aria-label"] === "Copy UPI ID");
  const download = find(qr, (node) => node.type === "a" && node.props["aria-label"] === "Download QR code");
  assert.ok(download.props.download);
  assert.ok(find(qr, (node) => node.props?.children === "mohsinboi@ybl"));
  let copied;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  try {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { async writeText(value) { copied = value; } } } });
    button.props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(copied, "mohsinboi@ybl");
    assert.deepEqual(updates.pop(), [7, "UPI ID copied."]);
    const copiedTree = renderJerseyForm(["", "", false, true, "request-id", { status: "pending", amount: 150, manual: true }, false, "UPI ID copied."]);
    const copiedQr = find(copiedTree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr").type();
    const copiedButton = find(copiedQr, (node) => node.type === "button" && node.props["aria-label"] === "UPI ID copied. Copy again");
    assert.ok(find(copiedButton, (node) => node.type === "path" && node.props.d === "m5 12 4 4L19 6"));

    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { async writeText() { throw new Error("denied"); } } } });
    button.props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(updates.pop(), [7, "Unable to copy. Please select and copy the UPI ID."]);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else delete globalThis.navigator;
  }
});

test("jersey charges pair the correct sleeve illustration and price", () => {
  const tree = renderJerseyForm(["", "", false, true, null, null]);
  const list = find(tree, (node) => node.type === "ul");
  assert.ok(list);
  const cards = list.props.children;
  assert.deepEqual(cards.map((card) => {
    const images = card.props.children[0].props.children.map((image) => image.props.src);
    const text = card.props.children[1].props.children;
    return [text[0].props.children, text[1].props.children, images];
  }), [
    ["Half Sleeves", "Included", ["/quadclash100/jersey-half-sleeve.webp"]],
    ["Full Sleeves", "₹150", ["/quadclash100/jersey-full-sleeve.webp"]],
    ["Extra Half Sleeves", "₹500", ["/quadclash100/jersey-half-sleeve.webp", "/quadclash100/jersey-half-sleeve.webp"]],
    ["Extra Full Sleeves", "₹650", ["/quadclash100/jersey-half-sleeve.webp", "/quadclash100/jersey-full-sleeve.webp"]],
    ["2 Full Sleeves", "₹800", ["/quadclash100/jersey-full-sleeve.webp", "/quadclash100/jersey-full-sleeve.webp"]],
  ]);
});

test("player name is required and jersey name may be left blank", () => {
  const tree = renderJerseyForm(["", "", false, true, null, null]);
  const playerName = find(tree, (node) => node.type === "input" && node.props.name === "player_name");
  const jerseyName = find(tree, (node) => node.type === "input" && node.props.name === "jersey_name");
  assert.equal(playerName.props.required, true);
  assert.notEqual(jerseyName.props.required, true);
});

test("invalid player name shows an inline error and focuses the first invalid field", () => {
  const updates = [];
  const tree = renderJerseyForm(["", "", false, true, null, null, false], updates);
  const input = find(tree, (node) => node.type === "input" && node.props.name === "player_name");
  let focused = false;
  let prevented = false;
  const target = { focus() { focused = true; }, form: { querySelector: () => target } };
  input.props.onInvalid({ currentTarget: target, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(focused, true);
  assert.deepEqual(updates, [[6, true]]);

  const invalidTree = renderJerseyForm(["", "", false, true, null, null, true]);
  const invalidInput = find(invalidTree, (node) => node.type === "input" && node.props.name === "player_name");
  const error = find(invalidTree, (node) => node.type === "registration-error");
  assert.equal(invalidInput.props["aria-invalid"], true);
  assert.equal(invalidInput.props["aria-describedby"], "jersey-player-name-error");
  assert.equal(error.props.message, "Please enter your player name.");

  let validity;
  input.props.onChange({ currentTarget: { value: "  ", setCustomValidity(value) { validity = value; } } });
  assert.equal(validity, "Please enter your player name.");
  input.props.onChange({ currentTarget: { value: "Player", setCustomValidity(value) { validity = value; } } });
  assert.equal(validity, "");
});
