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

function createAdmin(row, readOnly = false) {
  const states = [[row], "", true, false, null, null, false, null, []];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let onVisible;
  const react = {
    Fragment: "fragment",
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
    if (name === "./use-visible-refresh") return { useVisibleRefresh(refresh) { onVisible = refresh; } };
    if (name === "xlsx") return {};
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  function render() {
    stateIndex = 0;
    refIndex = 0;
    return exports.default({ readOnly });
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
  return { render, find, states, refreshOnVisible: () => onVisible() };
}

test("returning to jersey requests refreshes data and reports errors without losing rows", async () => {
  const row = { id: "request-id", team: "Strikers", payment_status: "pending" };
  const admin = createAdmin(row);
  const originalFetch = globalThis.fetch;
  try {
    admin.render();
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/admin/quadclash100-jersey");
      assert.equal(options.cache, "no-store");
      return { ok: true, json: async () => ({ enabled: false, requests: [row, { ...row, id: "new" }] }) };
    };
    admin.refreshOnVisible();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(admin.states[0].length, 2);
    assert.equal(admin.states[2], false);
    assert.equal(admin.states[1], "");

    globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: "Refresh failed" }) });
    admin.refreshOnVisible();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(admin.states[1], "Refresh failed");
    assert.equal(admin.states[0].length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("references link to each jersey payment page without displaying the ID", () => {
  for (const readOnly of [false, true]) {
    const row = {
      id: "cb03395b-34e9-4c80-a205-e62e3072c142", player_name: "Test Player", jersey_name: "",
      team: "Strikers", jersey_size: "40", jersey_option: "1 Full", amount: 150,
      payment_status: "pending", payment_provider: "manual_qr", created_at: "2026-01-01",
    };
    const admin = createAdmin(row, readOnly);
    let tree = admin.render();
    const link = admin.find(tree, (node) => node.type === "a" && node.props["aria-label"] === "Payment URL for Test Player");
    assert.equal(link.props.href, `/tournaments/quadclash100/jerseyform?request=${row.id}`);
    assert.equal(link.props.target, "_blank");
    assert.equal(link.props.rel, "noopener noreferrer");
    assert.ok(admin.find(link, (node) => node.props?.children === "URL" && node.props.className === "sm:hidden"));
    assert.ok(admin.find(link, (node) => node.props?.children === "Payment URL" && node.props.className === "hidden sm:inline"));
    assert.equal(admin.find(tree, (node) => node.props?.children === row.id), null);
    const toggle = admin.find(tree, (node) => node.type === "button" && node.props["aria-label"] === "Expand details for Test Player");
    assert.equal(toggle.props["aria-expanded"], false);
    assert.match(toggle.props.className, /\bsm:hidden\b/);
    if (!readOnly) {
      const paid = admin.find(tree, (node) => node.type === "button" && node.props["aria-label"] === "Mark paid for Test Player");
      const remove = admin.find(tree, (node) => node.type === "button" && node.props["aria-label"] === "Delete request for Test Player");
      assert.doesNotMatch(paid.props.className, /\bsm:hidden\b/);
      assert.doesNotMatch(remove.props.className, /\bsm:hidden\b/);
      assert.ok(admin.find(paid, (node) => node.props?.children === "₹"));
      assert.ok(admin.find(remove, (node) => node.type === "svg"));
    }
    toggle.props.onClick();
    tree = admin.render();
    const expanded = admin.find(tree, (node) => node.type === "tr" && node.props.id === `jersey-details-${row.id}`);
    assert.match(expanded.props.className, /\bsm:hidden\b/);
    assert.ok(admin.find(tree, (node) => node.type === "button" && node.props["aria-label"] === "Collapse details for Test Player" && node.props["aria-expanded"]));
    for (const value of ["Not provided", "40", "Payment pending"]) {
      assert.ok(admin.find(expanded, (node) => node.type === "dd" && node.props.children === value));
    }
    const detailCell = admin.find(tree, (node) => node.type === "td" && node.props.colSpan);
    assert.equal(detailCell.props.colSpan, 6);
  }
});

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
    const button = (text) => admin.find(tree, (node) => node.type === "button" && (node.props.children === text || node.props["aria-label"] === `${text} for Test Player`));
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
    const button = (text) => admin.find(tree, (node) => node.type === "button" && (node.props.children === text || (text === "Delete" && node.props["aria-label"] === "Delete request for Delete Player")));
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
