import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const xlsx = require("xlsx");
const code = ts.transpileModule(
  readFileSync(new URL("./quadclash-registration-admin.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

test("registration export matches the auction template and retains remaining details", () => {
  let workbook;
  const exports = {};
  new Function("require", "exports", `${code}\nexports.downloadPlayerExcel = downloadPlayerExcel;`)((name) => {
    if (name === "react" || name === "react/jsx-runtime") return {};
    if (name === "@/app/components/AuctionImage") return {};
    if (name === "./use-visible-refresh") return { useVisibleRefresh() {} };
    if (name === "xlsx") return { ...xlsx, writeFile: (book) => { workbook = book; } };
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  const player = {
    first_name: "Test", last_name: "Player", phone_number: "+919876543210",
    age: 24, its_id: "12345678", season1_team: "Team A", role: "Batter",
    batting_style: "Right", bowling_style: "Spin", photo_url: "https://example.com/photo.jpg",
    auction_available: false, created_at: "2026-01-01T00:00:00Z",
  };
  exports.downloadPlayerExcel([player, { ...player, first_name: "Second", last_name: "Person", auction_available: true }]);
  const rows = xlsx.utils.sheet_to_json(workbook.Sheets["QC100 Players"], { header: 1, defval: "" });
  assert.deepEqual(rows[0], [
    "Player Number", "Name", "Category", "Role", "Age", "Batting Style", "Bowling Style",
    "Last Season Team", "Photo URL", "WhatsappNumber", "PlayerConsent", "ITS ID / Ejamat",
    "Auction Status", "Registered",
  ]);
  assert.deepEqual(rows[1], [
    1, "Test Player", "", "Batter", 24, "Right", "Spin", "Team A",
    "https://example.com/photo.jpg", "+919876543210", "Yes", "12345678",
    "Inactive — not available for auction", new Date(player.created_at).toLocaleString("en-IN"),
  ]);
  assert.equal(rows[2][0], 2);
  assert.equal(rows[2][1], "Second Person");
  assert.equal(rows[2][10], "Yes");
  assert.equal(rows[2][12], "Available for auction");
});

test("availability icons toggle the player and delete icons require confirmation", async () => {
  const player = {
    id: 42, first_name: "Test", last_name: "Player", phone_number: "1234567890",
    age: 24, its_id: "12345678", season1_team: "Team A", role: "Batter",
    batting_style: "Right", bowling_style: "Spin", photo_url: "",
    auction_available: true, created_at: "2026-01-01",
  };
  const states = [true, [player], "", false, false, null, null, "", null, [], null, false];
  let stateIndex = 0;
  let onVisible;
  const react = {
    Fragment: "fragment",
    useState() {
      const index = stateIndex++;
      return [states[index], (value) => {
        states[index] = typeof value === "function" ? value(states[index]) : value;
      }];
    },
    useRef() { return { current: null }; },
    useEffect() {},
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "@/app/components/AuctionImage") return {};
    if (name === "./use-visible-refresh") return { useVisibleRefresh(refresh) { onVisible = refresh; } };
    if (name === "xlsx") return xlsx;
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);
  const render = () => {
    stateIndex = 0;
    return exports.default({ readOnly: false });
  };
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
  const requests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ auctionAvailable: JSON.parse(options.body).auctionAvailable }) };
  };
  try {
    let tree = render();
    const availabilityButton = () => {
      const component = find(tree, (node) => typeof node.type === "function" && node.type.name === "AuctionAvailabilityButton");
      return component.type(component.props);
    };
    const deleteButton = () => find(tree, (node) => node.type === "button" && node.props["aria-label"] === "Delete registration for Test Player");
    const dialog = () => find(tree, (node) => node.type === "dialog" && node.props["aria-labelledby"] === "delete-registration-title");
    const button = (text) => find(dialog(), (node) => node.type === "button" && node.props.children === text);

    assert.match(availabilityButton().props["aria-label"], /Available for auction\. Mark as Inactive/);
    availabilityButton().props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(JSON.parse(requests[0].options.body), { playerId: 42, auctionAvailable: false });
    tree = render();
    assert.match(availabilityButton().props["aria-label"], /Inactive\. Mark as Available/);
    availabilityButton().props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(JSON.parse(requests[1].options.body), { playerId: 42, auctionAvailable: true });
    requests.length = 0;
    tree = render();

    const mobileRow = find(tree, (node) => node.type === "article");
    assert.ok(find(mobileRow, (node) => node.type === "button" && node.props["aria-label"] === "Delete registration for Test Player"));
    assert.equal(find(mobileRow, (node) => node.props?.id === "player-details-42"), null);
    assert.equal(deleteButton().props["aria-haspopup"], "dialog");
    assert.equal(deleteButton().props.children.type.name, "DeleteIcon");
    deleteButton().props.onClick();
    tree = render();
    assert.ok(find(dialog(), (node) => node.type === "strong" && node.props.children.join("") === "Test Player"));
    button("Cancel").props.onClick();
    assert.equal(states[10], null);
    assert.equal(requests.length, 0);

    tree = render();
    deleteButton().props.onClick();
    tree = render();
    let prevented = false;
    dialog().props.onCancel({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(states[10], null);
    assert.equal(requests.length, 0);

    tree = render();
    const desktopTable = find(tree, (node) => node.type === "table");
    find(desktopTable, (node) => node.type === "button" && node.props["aria-label"] === "Delete registration for Test Player").props.onClick();
    tree = render();
    button("Delete Registration").props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "/api/admin/quadclash100-registration");
    assert.equal(requests[0].options.method, "DELETE");
    assert.deepEqual(JSON.parse(requests[0].options.body), { playerId: 42 });
    assert.deepEqual(states[1], []);
    assert.equal(states[10], null);

    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/admin/quadclash100-registration");
      assert.equal(options.cache, "no-store");
      return { ok: true, json: async () => ({ enabled: false, players: [player] }) };
    };
    tree = render();
    onVisible();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(states[0], false);
    assert.deepEqual(states[1], [player]);

    globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: "Refresh failed" }) });
    onVisible();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(states[7], "Refresh failed");
    assert.deepEqual(states[1], [player]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
