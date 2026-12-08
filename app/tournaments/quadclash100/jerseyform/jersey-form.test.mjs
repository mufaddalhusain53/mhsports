import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const contact = require("../../../../lib/beyond-boundaries-contact.ts");
const { GifReader } = require("omggif");
const jsQR = require("jsqr");
const jerseyDetails = { playerName: "Test Player", jerseyName: "", team: "Strikers", jerseySize: "40", jerseyOption: "1 Full" };
const code = ts.transpileModule(
  readFileSync(new URL("./jersey-form.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function renderJerseyForm(states, updates = [], effects = [], refs = []) {
  let stateIndex = 0;
  let refIndex = 0;
  const react = {
    useState: () => {
      const index = stateIndex++;
      return [states.shift(), (value) => { updates.push([index, value]); }];
    },
    useRef: (initial) => {
      const index = refIndex++;
      return refs[index] ?? (refs[index] = { current: initial });
    },
    useEffect: (effect) => { effects.push(effect); },
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "next/image") return { default: () => null };
    if (name === "qrcode-generator") return { default: require("qrcode-generator") };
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
        return { ok: true, json: async () => ({ status: "pending", amount: 150, manual: true, playerName: "Test Player", team: "Strikers", details: jerseyDetails }) };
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

test("a missing player or team on a pending payment reports an error", async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    const updates = [];
    const effects = [];
    globalThis.fetch = async (url) => url === "/api/quadclash100-jersey"
      ? { ok: true, json: async () => ({ enabled: true }) }
      : { ok: true, json: async () => ({ status: "pending", amount: 150, manual: true }) };
    Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { href: "https://example.com/jerseyform?request=abc" } } });
    renderJerseyForm(["", "", false, undefined, null, null, false], updates, effects);
    effects[0]();
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(updates.some(([index, value]) => index === 1 && value === "Could not load the player and team for this payment. Please try again."));
    assert.ok(!updates.some(([index, value]) => index === 5 && value?.status === "pending"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
  }
});

test("submitting a jersey request retains its details for the payment summary", async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalFormData = globalThis.FormData;
  try {
    const updates = [];
    const refs = [];
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: "pending", amount: 150 }) });
    globalThis.FormData = class {
      get(name) { return { player_name: "  Test Player  ", team: "Strikers", jersey_name: "", jersey_size: "40", jersey_option: "1 Full" }[name]; }
    };
    Object.defineProperty(globalThis, "window", { configurable: true, value: {
      location: { href: "https://example.com/jerseyform" },
      history: { replaceState() {} },
    } });
    const tree = renderJerseyForm(["1 Full", "", false, true, null, null, false], updates, [], refs);
    const form = find(tree, (node) => node.type === "form");
    await form.props.onSubmit({ preventDefault() {}, currentTarget: {} });
    assert.ok(updates.some(([index, value]) => index === 5 && value?.playerName === "Test Player" && value?.team === "Strikers"));
    assert.deepEqual(updates.find(([index, value]) => index === 5 && value?.details)[1].details, jerseyDetails);
    let scrolled = false;
    let focused = false;
    refs[1].current = {
      scrollIntoView(options) { scrolled = options.block === "start"; },
      focus(options) { focused = options.preventScroll; },
    };
    const effects = [];
    renderJerseyForm(["1 Full", "", false, true, "request-id", { status: "pending", amount: 150, manual: true, playerName: "Test Player", team: "Strikers" }, false], [], effects, refs);
    effects[1]();
    assert.equal(scrolled, true);
    assert.equal(focused, true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
  }
});

test("submitted and returning requests show a summary instead of a blank form", () => {
  for (const status of ["pending", "paid", "free", "not_collected"]) {
    const details = { ...jerseyDetails, jerseyName: status === "paid" ? "Jersey Name" : "" };
    const tree = renderJerseyForm(["", "", false, true, "request-id", { status, amount: 150, manual: true, playerName: "Test Player", team: "Strikers", details }, false]);
    assert.equal(find(tree, (node) => node.type === "form"), undefined);
    const summary = find(tree, (node) => node.type === "section" && node.props["aria-labelledby"] === "jersey-summary-title");
    for (const value of ["Test Player", "Strikers", "40", "1 Full", "₹150", status === "paid" ? "Jersey Name" : "Not provided"]) {
      assert.ok(find(summary, (node) => node.type === "dd" && node.props.children === value));
    }
  }
  const loading = renderJerseyForm(["", "", true, true, "request-id", null, false]);
  assert.equal(find(loading, (node) => node.type === "form"), undefined);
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

test("pending jersey payments open UPI with the exact amount and formatted note", () => {
  const tree = renderJerseyForm(["", "", false, true, "request-id", { status: "pending", amount: 650, manual: true, playerName: "Test Player", team: "Multiplize Highlanders" }]);
  const paymentQr = find(tree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr");
  const qr = paymentQr.type(paymentQr.props);
  const link = find(qr, (node) => node.type === "a" && node.props.href.startsWith("upi://pay?"));
  const intent = new URL(link.props.href);
  assert.deepEqual(link.props.children, ["Pay with UPI · ₹", 650]);
  assert.equal(link.props["aria-label"], "Pay ₹650 with UPI");
  assert.equal(intent.searchParams.get("pa"), "mohsinboi@ybl");
  assert.equal(intent.searchParams.get("am"), "650");
  assert.equal(intent.searchParams.get("cu"), "INR");
  assert.equal(intent.searchParams.get("tn"), "Test Player (Multiplize Highlanders)");
  assert.ok(link.props.href.includes("tn=Test%20Player%20%28Multiplize%20Highlanders%29"));
});

test("pending jersey QR codes encode the UPI amount and note", () => {
  for (const [option, requestId, payment, amount] of [
    ["", "request-id", { status: "pending", amount: 150, manual: true, playerName: "A & B", team: "Strikers" }, 150],
    ["", "request-id", { status: "pending", amount: 650, manual: true, playerName: "Renée & A", team: "Multiplize Highlanders" }, 650],
    ["", "request-id", { status: "pending", amount: 800, manual: true, playerName: "A & B", team: "Strikers" }, 800],
  ]) {
    const tree = renderJerseyForm([option, "", false, true, requestId, payment, false]);
    const paymentQr = find(tree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr");
    const qr = paymentQr.type(paymentQr.props);
    const image = find(qr, (node) => node.props?.alt === `UPI payment QR code for ₹${amount}`);
    assert.equal(image.props.width, 256);
    assert.equal(image.props.height, 256);
    const gif = new GifReader(Buffer.from(image.props.src.split(",")[1], "base64"));
    const pixels = new Uint8ClampedArray(gif.width * gif.height * 4);
    gif.decodeAndBlitFrameRGBA(0, pixels);
    const displayedPixels = new Uint8ClampedArray(256 * 256 * 4);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const source = (Math.floor(y * gif.height / 256) * gif.width + Math.floor(x * gif.width / 256)) * 4;
        displayedPixels.set(pixels.subarray(source, source + 4), (y * 256 + x) * 4);
      }
    }
    const decoded = jsQR(displayedPixels, 256, 256);
    assert.ok(decoded, `QR for ₹${amount} must be scannable`);
    const intent = new URL(decoded.data);
    assert.equal(intent.protocol, "upi:");
    assert.equal(intent.host, "pay");
    assert.equal(intent.searchParams.get("pa"), "mohsinboi@ybl");
    assert.ok(intent.searchParams.get("pn"));
    assert.equal(intent.searchParams.get("mc"), "0000");
    assert.equal(intent.searchParams.get("mode"), "02");
    assert.equal(intent.searchParams.get("purpose"), "00");
    assert.equal(intent.searchParams.get("am"), String(amount));
    assert.equal(intent.searchParams.get("cu"), "INR");
    assert.equal(intent.searchParams.get("tn"), `${payment.playerName} (${payment.team})`);
    const payLink = find(qr, (node) => node.type === "a" && node.props.href.startsWith("upi://pay?"));
    assert.equal(decoded.data, payLink.props.href);
  }
  for (const [option, requestId, payment] of [
    ["1 Half", null, null],
    ["", "request-id", { status: "paid", amount: 150, manual: true }],
    ["", "request-id", { status: "pending", amount: 150, manual: false }],
  ]) {
    const tree = renderJerseyForm([option, "", false, true, requestId, payment, false]);
    assert.equal(find(tree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr"), undefined);
  }
});

test("jersey form hides the QR and labels the submit button according to the amount", () => {
  for (const [option, label] of [
    ["", "Submit Jersey Details"],
    ["1 Half", "Submit Jersey Details"],
    ["1 Full", "Proceed To Payment"],
    ["1 Full, 1 Half", "Proceed To Payment"],
    ["2 Full", "Proceed To Payment"],
  ]) {
    const tree = renderJerseyForm([option, "", false, true, null, null, false]);
    assert.equal(find(tree, (node) => typeof node.type === "function" && node.type.name === "PaymentQr"), undefined);
    const submit = find(tree, (node) => node.type === "button" && node.props.type === "submit");
    assert.equal(submit.props.children, label);
  }
  const busy = renderJerseyForm(["1 Full", "", true, true, null, null, false]);
  assert.equal(find(busy, (node) => node.type === "button" && node.props.type === "submit").props.children, "Saving...");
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
