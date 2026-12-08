import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const code = ts.transpileModule(
  readFileSync(new URL("./quadclash-jersey-admin.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function createAdmin(row) {
  const states = [[row], "", true, false, null, null, false, null];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  const react = {
    useState() {
      const index = stateIndex++;
      return [states[index], (value) => {
        states[index] = typeof value === "function" ? value(states[index]) : value;
      }];
    },
    useRef(initial) {
      const index = refIndex++;
      if (!refs[index]) refs[index] = { current: initial };
      return refs[index];
    },
    useEffect() {},
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "@/lib/jersey-options") return require("../../lib/jersey-options.ts");
    if (name === "xlsx") return {};
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  function render() {
    stateIndex = 0;
    refIndex = 0;
    return exports.default({ readOnly: false });
  }
  function find(node, predicate) {
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = find(child, predicate);
        if (found) return found;
      }
      return null;
    }
    if (!node || typeof node !== "object") return null;
    if (predicate(node)) return node;
    return find(node.props?.children, predicate);
  }
  return { render, find, states };
}

test("payment dialog cancels without a request and confirms the selected payment", async () => {
  const row = {
    id: "request-id", player_name: "Test Player", jersey_name: "Test", team: "Strikers",
    jersey_size: "40", jersey_option: "1 Full", amount: 150,
    payment_status: "pending", payment_provider: "manual_qr", created_at: "2026-01-01",
  };
  const admin = createAdmin(row);
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({}) };
  };
  try {
    let tree = admin.render();
    const button = (text) => admin.find(tree, (node) => node.type === "button" && node.props.children === text);
    button("Mark paid").props.onClick();
    tree = admin.render();
    const dialog = admin.find(tree, (node) => node.type === "dialog");
    assert.ok(admin.find(dialog, (node) => node.props?.children === "Test Player"));
    assert.ok(admin.find(dialog, (node) => node.props?.children === "request-id"));
    assert.ok(admin.find(dialog, (node) => Array.isArray(node.props?.children) && node.props.children.includes(150)));
    button("Cancel").props.onClick();
    assert.equal(admin.states[7], null);
    assert.equal(requests.length, 0);

    tree = admin.render();
    button("Mark paid").props.onClick();
    tree = admin.render();
    button("Confirm Payment").props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].options.method, "PATCH");
    assert.deepEqual(JSON.parse(requests[0].options.body), { action: "confirm_payment", id: row.id });
    assert.equal(admin.states[0][0].payment_status, "paid");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("delete dialog retains the warning and only deletes after confirmation", async () => {
  const row = {
    id: "delete-id", player_name: "Delete Player", jersey_name: "Test", team: "Strikers",
    jersey_size: "40", jersey_option: "1 Full", amount: 150,
    payment_status: "paid", payment_provider: "manual_qr", created_at: "2026-01-01",
  };
  const admin = createAdmin(row);
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({}) };
  };
  try {
    let tree = admin.render();
    const button = (text) => admin.find(tree, (node) => node.type === "button" && node.props.children === text);
    button("Delete").props.onClick();
    tree = admin.render();
    const dialog = admin.find(tree, (node) => node.type === "dialog");
    assert.ok(admin.find(dialog, (node) => node.props?.children === "Delete Player"));
    assert.ok(admin.find(dialog, (node) => node.props?.children === "delete-id"));
    assert.ok(admin.find(dialog, (node) => typeof node.props?.children === "string" && node.props.children.includes("will not cancel or refund a payment")));
    let prevented = false;
    dialog.props.onCancel({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(admin.states[7], null);
    assert.equal(requests.length, 0);

    tree = admin.render();
    button("Delete").props.onClick();
    tree = admin.render();
    button("Delete Request").props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].options.method, "DELETE");
    assert.deepEqual(JSON.parse(requests[0].options.body), { id: row.id });
    assert.deepEqual(admin.states[0], []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
