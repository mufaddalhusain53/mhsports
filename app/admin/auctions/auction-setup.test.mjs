import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const pricingCode = ts.transpileModule(readFileSync(new URL("../../../lib/auction/pricing.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const pricingExports = {};
new Function("exports", pricingCode)(pricingExports);
const code = ts.transpileModule(readFileSync(new URL("./[slug]/auction-admin-panel.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function renderSetup(status, tab = "players", options = {}) {
  const data = {
    tournament: { id: "test", slug: "test", name: "Test", status, base_price: 0, bid_increment: 100, current_bid: null, min_squad_size: 1, rtm_enabled: options.rtmEnabled, current_player_id: options.player?.id, ...options.tournament },
    teams: options.teams ?? [], players: options.players ?? (options.player ? [options.player] : []), categories: options.categories ?? [], sponsors: [],
  };
  let stateIndex = 0;
  const state = [];
  const react = {
    ...React,
    useState(initial) {
      const index = stateIndex++;
      if (!(index in state)) state[index] = index === 0 ? data : initial === "overview" ? tab : typeof initial === "function" ? initial() : initial;
      return [state[index], (next) => { state[index] = typeof next === "function" ? next(state[index]) : next; }];
    },
    useEffect: () => {},
    useMemo: (callback) => callback(),
    useCallback: (callback) => callback,
    useRef: (value) => ({ current: value }),
    useSyncExternalStore: (_subscribe, _snapshot, serverSnapshot) => serverSnapshot(),
  };
  const exports = {};
  new Function("require", "exports", "fetch", code)((name) => {
    if (name === "react") return react;
    if (name === "xlsx" && options.xlsx) return options.xlsx;
    if (name === "@/lib/auction/projector-fields") return require("../../../lib/auction/projector-fields.ts");
    if (name === "@/lib/auction/color-theme") return require("../../../lib/auction/color-theme.ts");
    if (name === "@/lib/auction/domains") return require("../../../lib/auction/domains.ts");
    if (name === "@/lib/whatsapp/template-language") return require("../../../lib/whatsapp/template-language.ts");
    if (name === "@/lib/auction/pricing") return pricingExports;
    if (name === "@/lib/auction/sponsors") return { sortSponsors: (sponsors) => sponsors };
    if (name === "@/lib/supabase/client") return { supabase: {} };
    if (name === "@/app/auction/ViewerSelect") return { __esModule: true, default: ({ label, value, options }) => React.createElement("select", { "aria-label": label, value, onChange: () => {} }, options.map((option) => React.createElement("option", { key: option.value, value: option.value }, option.label))) };
    if (name === "@/app/components/AuctionImage" && options.renderImages) return { __esModule: true, default: ({ src, alt, className }) => React.createElement("img", { src, alt, className }) };
    if (name.startsWith("@/app/")) return { __esModule: true, default: () => null };
    return require(name);
  }, exports, options.fetch ?? globalThis.fetch);
  const render = () => {
    stateIndex = 0;
    return exports.default({ slug: "test", view: options.view ?? "setup" });
  };
  if (options.harness) return { render };
  if (options.queueCategory) {
    const find = (element, predicate) => {
      if (!React.isValidElement(element)) return undefined;
      if (predicate(element)) return element;
      return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
    };
    const initial = render();
    find(initial, (element) => element.props.label === "Category filter").props.onChange(options.queueCategory);
    const staged = render();
    find(staged, (element) => element.type === "button" && element.props.children === "Apply changes").props.onClick();
    return [initial, staged, render()].map((element) => renderToStaticMarkup(element));
  }
  if (options.collapseCheck) {
    const findToggle = (element) => {
      if (!React.isValidElement(element)) return undefined;
      if (element.props["aria-controls"] === "player-pool-content") return element;
      return React.Children.toArray(element.props.children).map(findToggle).find(Boolean);
    };
    const expanded = render();
    findToggle(expanded).props.onClick();
    const collapsed = render();
    findToggle(collapsed).props.onClick();
    return [expanded, collapsed, render()].map((element) => renderToStaticMarkup(element));
  }
  return renderToStaticMarkup(render());
}

test("corrected bids update immediately without an additional reload after confirmation", async () => {
  let resolveBid;
  const requests = [];
  const fetch = (url, options) => {
    requests.push({ url, options });
    return new Promise((resolve) => { resolveBid = resolve; });
  };
  const player = { id: "p1", full_name: "Player", player_number: 1, category: "A", status: "available" };
  const team = { id: "t1", name: "Team One", points_remaining: 5000, rtm_count: 0 };
  const harness = renderSetup("live", "overview", { view: "run", player, teams: [team], tournament: { current_bid: 1000, current_bid_team_id: "t1" }, harness: true, fetch });
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  find(harness.render(), (element) => element.props.id === "bid-amount").props.onChange({ target: { value: "900" } });
  find(harness.render(), (element) => element.type === "button" && element.props.title?.startsWith("Maximum bid")).props.onClick();
  const pending = renderToStaticMarkup(harness.render());
  assert.match(pending, /Highest bid · Team One.*900/);
  assert.match(pending, /Choose a team to place the bid · Updating/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].options.body), { action: "correct_bid", teamId: "t1", amount: 900 });
  resolveBid({ ok: true, json: async () => ({ success: true }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 1);
  assert.doesNotMatch(renderToStaticMarkup(harness.render()), /Choose a team to place the bid · Updating/);
});

for (const status of ["setup", "live"]) {
  test(`players tab shows the template and ${status === "setup" ? "enables" : "locks"} upload in ${status}`, () => {
    const html = renderSetup(status);
    const container = html.match(/<div class="([^"]*)"><section class="[^"]*"><h2 class="[^"]*">Player pool<\/h2>/);
    assert.ok(container, "Player pool section is rendered");
    assert.doesNotMatch(container[1], /\bhidden\b/);
    assert.match(html, /Download Excel template/);
    const upload = html.match(/Upload player list \(Excel\)<input ([^>]*)/);
    assert.ok(upload, "Player upload input is rendered");
    assert.equal(/\bdisabled\b/.test(upload[1]), status !== "setup");
  });
}

test("player template and upload include private WhatsApp and consent columns", async () => {
  let template;
  const requests = [];
  const xlsx = {
    read: () => ({ SheetNames: ["Players"], Sheets: { Players: {} } }),
    utils: {
      book_new: () => ({}),
      aoa_to_sheet: (rows) => { template = rows[0]; return {}; },
      book_append_sheet: () => {},
      sheet_to_json: () => [{ Name: "Player", Category: "A", WhatsappNumber: "+919999999999", PlayerConsent: "Yes" }],
    },
    writeFile: () => {},
  };
  const harness = renderSetup("setup", "players", {
    harness: true, xlsx,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => options?.method === "POST" ? { imported: 1 } : {
        tournament: { status: "setup" }, players: [], teams: [], categories: [], sponsors: [],
      } };
    },
  });
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  find(harness.render(), (element) => element.type === "button" && element.props.children === "Download Excel template").props.onClick();
  assert.deepEqual(template.slice(-2), ["WhatsappNumber", "PlayerConsent"]);
  const input = find(harness.render(), (element) => element.type === "input" && element.props.accept === ".xlsx,.xls");
  await input.props.onChange({ target: { files: [{ arrayBuffer: async () => new ArrayBuffer(0) }], value: "file" } });
  const row = JSON.parse(requests[0].options.body).players[0];
  assert.equal(row.whatsapp_number, "+919999999999");
  assert.equal(row.player_consent, "Yes");
});

test("player import accepts Grade and PlayerLink from the roster workbook", async () => {
  const requests = [];
  const xlsx = {
    read: () => ({ SheetNames: ["Players"], Sheets: { Players: {} } }),
    utils: { sheet_to_json: () => [{ Number: 1, "Player Name": "Test Player", Grade: "A", PlayerLink: "https://drive.google.com/file/d/test/view" }] },
  };
  const harness = renderSetup("setup", "players", {
    harness: true, xlsx,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => options?.method === "POST" ? { imported: 1 } : {
        tournament: { status: "setup" }, players: [], teams: [], categories: [], sponsors: [],
      } };
    },
  });
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  const input = find(harness.render(), (element) => element.type === "input" && element.props.accept === ".xlsx,.xls");
  await input.props.onChange({ target: { files: [{ arrayBuffer: async () => new ArrayBuffer(0) }], value: "file" } });
  const row = JSON.parse(requests[0].options.body).players[0];
  assert.equal(row.category, "A");
  assert.equal(row.photo_url, "https://drive.google.com/file/d/test/view");
});

test("setup and run player tables show circular photos with initials for missing images", () => {
  const players = [
    { id: "p1", full_name: "Player One", player_number: 1, category: "A", status: "available", photo_url: "https://example.com/photo.png" },
    { id: "p2", full_name: "Player Two", player_number: 2, category: "A", status: "available", photo_url: null },
  ];
  for (const view of ["setup", "run"]) {
    const html = renderSetup("setup", "players", { view, players, renderImages: true });
    assert.match(html, /src="https:\/\/example.com\/photo.png"[^>]*class="[^"]*rounded-full/);
    assert.match(html, />PT<\/span><span>Player Two<\/span>/);
    assert.doesNotMatch(html, /<\/th>\s+<th/);
  }
});

test("auction header omits the public URL while retaining viewer and sharing controls", () => {
  for (const view of ["setup", "run"]) {
    const html = renderSetup("live", "overview", { view });
    assert.doesNotMatch(html, /Public page:/);
    assert.match(html, /href="[^"]*\/auction\/test"[^>]*>Viewer ↗<\/a>/);
    assert.match(html, /aria-label="Copy viewer URL"/);
  }
});

test("overview offers the viewer squad view setting", () => {
  const html = renderSetup("setup", "overview");
  assert.match(html, /Viewer squad view/);
  assert.match(html, /<option value="cards" selected="">Cards<\/option>/);
  assert.match(html, /<option value="field">Field view<\/option>/);
  assert.match(html, /Save squad view/);
});

test("overview settings are grouped into collapsed sections", () => {
  const html = renderSetup("setup", "overview");
  const sections = [...html.matchAll(/<details\b([^>]*)>([\s\S]*?)<\/details>/g)];
  assert.equal(sections.length, 3);
  for (const [, attributes] of sections) assert.doesNotMatch(attributes, /\bopen(?:\s|=|$)/);
  assert.match(sections[0][2], /Tournament settings/);
  assert.match(sections[0][2], /Tournament name/);
  assert.match(sections[0][2], /RTM enabled league/);
  assert.match(sections[1][2], /Auction Look &amp; Feel/);
  assert.match(sections[1][2], /Viewer squad view/);
  assert.match(sections[1][2], /Projector theme/);
  assert.match(sections[1][2], /Auction color palette/);
  assert.match(sections[2][2], /WhatsApp Notification Enable\?/);
  assert.match(sections[2][2], /Phone Number ID/);
  assert.match(sections[2][2], /WhatsApp Notification Feature/);
});

test("setup navigation selects each workspace without changing its controls", () => {
  const harness = renderSetup("setup", "overview", { harness: true, tournament: { points_per_team: 1000, max_squad_size: 25 } });
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  for (const [label, heading] of [["Teams", "Teams"], ["Players", "Player pool"], ["Branding", "Public page background"], ["Sponsors", "Sponsors"], ["Categories & Rules", "Player categories"], ["Overview", "Auction overview"]]) {
    const nav = find(harness.render(), (element) => element.type === "nav" && element.props["aria-label"] === "Tournament setup sections");
    const button = find(nav, (element) => element.type === "button" && React.Children.toArray(element.props.children)
      .some((child) => React.isValidElement(child) && React.Children.toArray(child.props.children)
        .some((item) => React.isValidElement(item) && item.props.children === label)));
    assert.ok(button, `${label} navigation button exists`);
    button.props.onClick();
    assert.match(renderToStaticMarkup(harness.render()), new RegExp(heading));
  }
});

test("overview has no connection test and takes the sender's Phone Number ID and template", () => {
  const html = renderSetup("setup", "overview");
  assert.doesNotMatch(html, /connection test|Send test message/);
  assert.match(html, /Phone Number ID/);
  assert.match(html, /<option value="1447029281830791">Live \(1447029281830791\)<\/option>/);
  assert.match(html, /<option value="1541823812340897">Test \(1541823812340897\)<\/option>/);
  assert.match(html, /Template name/);
  assert.match(html, /Template language/);
  assert.doesNotMatch(html, /Send the approved auction template to sold players|Use the Phone Number ID \(not the phone number\)/);
  assert.match(html, /<option value="en">English<\/option>/);
  assert.match(html, /<option value="en_US" selected="">English \(US\)<\/option>/);
});

test("overview lets admins save the tournament WhatsApp setting", async () => {
  const requests = [];
  const harness = renderSetup("setup", "overview", {
    harness: true,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => options?.method === "PATCH" ? { success: true } : {
        tournament: { status: "setup", whatsapp_notifications_enabled: true, whatsapp_phone_number_id: "1447029281830791", whatsapp_template_language: "en", projector_player_fields: [] }, players: [], teams: [], categories: [], sponsors: [],
      } };
    },
  });
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  const initial = renderToStaticMarkup(harness.render());
  assert.match(initial, /WhatsApp Notification Enable\?/);
  assert.match(initial, /<option value="no" selected="">No<\/option>/);
  const whatsapp = find(harness.render(), (element) => element.props.title === "WhatsApp notifications");
  const select = find(whatsapp, (element) => element.type === "select" &&
    element.props.children?.some?.((child) => child?.props?.value === "yes"));
  select.props.onChange({ target: { value: "yes" } });
  const language = find(harness.render(), (element) => element.type === "select" &&
    element.props.children?.some?.((child) => child?.props?.value === "en"));
  language.props.onChange({ target: { value: "en" } });
  const sender = find(harness.render(), (element) => element.type === "select" &&
    element.props.children?.some?.((child) => child?.props?.value === "1447029281830791"));
  sender.props.onChange({ target: { value: "1447029281830791" } });
  find(harness.render(), (element) => element.type === "button" && element.props.children === "Save WhatsApp setting").props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(JSON.parse(requests[0].options.body), { action: "whatsapp_notifications", enabled: true, phoneNumberId: "1447029281830791", templateName: "", templateLanguage: "en" });
  assert.match(renderToStaticMarkup(harness.render()), /<option value="en" selected="">English<\/option>/);
  assert.match(renderToStaticMarkup(harness.render()), /<option value="1447029281830791" selected="">Live/);
});

test("the sender dropdown preserves a different saved Phone Number ID", () => {
  const html = renderSetup("setup", "overview", { tournament: { whatsapp_phone_number_id: "12345" } });
  assert.match(html, /<option value="12345">Current saved ID \(12345\)<\/option>/);
});

test("overview offers tournament color palettes for the public viewer and projector", () => {
  const html = renderSetup("setup", "overview");
  assert.match(html, /Auction color palette/);
  for (const [value, label] of [["blue", "Ocean Blue"], ["emerald", "Forest Green"], ["crimson", "Crimson"], ["violet", "Royal Purple"], ["orange", "Sunset Orange"], ["teal", "Deep Teal"], ["magenta", "Vibrant Magenta"], ["gold", "Golden Amber"], ["light-sky", "Light Sky"], ["light-mint", "Light Mint"], ["light-lavender", "Light Lavender"], ["light-peach", "Light Peach"]]) {
    assert.match(html, new RegExp(`name="auction-color-theme"[^>]*value="${value}"`));
    assert.match(html, new RegExp(`>${label}</label>`));
  }
  assert.match(html, /Save color palette/);
});

test("overview includes a category visibility checkbox", () => {
  const html = renderSetup("setup", "overview");
  assert.match(html, /<input type="checkbox"[^>]*checked=""\/>Category/);
});

test("the sold-player RTM action is shown only when RTM is enabled", () => {
  const player = { id: "player", full_name: "Test Player", player_number: 1, category: "A", status: "sold", sold_team_id: "team", sold_price: 100, photo_url: null };
  for (const rtmEnabled of [false, true]) {
    const html = renderSetup("live", "overview", { view: "run", player, rtmEnabled });
    assert.equal(html.includes(">RTM</button>"), rtmEnabled);
    assert.match(html, />Re-Auction<\/button>/);
    assert.match(html, /Next Player/);
  }
});

test("live player and bid summary keeps bid controls and sold safeguards", () => {
  const player = { id: "player", full_name: "Test Player", player_number: 1, category: "A", status: "available", photo_url: null };
  const team = { id: "team", name: "Team One", points_remaining: 5000, rtm_count: 0 };
  const opening = renderSetup("live", "overview", { view: "run", player, teams: [team] });
  assert.match(opening, /aria-label="Current player and bid"[^>]*>.*Test Player.*Opening price.*Bid increment/);
  assert.match(opening, /aria-label="Bid amount"/);
  assert.match(opening, /aria-label="Decrease bid"[^>]*disabled=""/);
  assert.match(opening, /disabled=""[^>]*>✓ Sold<\/button>/);
  const bidding = renderSetup("live", "overview", { view: "run", player, teams: [team], tournament: { current_bid_team_id: "team", current_bid: 1000 } });
  assert.match(bidding, /aria-label="Current player and bid"[^>]*>.*Test Player.*Highest bid · Team One.*1000.*Bid increment/);
  assert.match(bidding, /aria-label="Bid amount"[^>]*value="1100"/);
  assert.doesNotMatch(bidding, /disabled=""[^>]*>✓ Sold<\/button>/);
});

test("console shows the category-aware maximum bid used by public screens", () => {
  const categories = [
    { id: "a", name: "A", base_price: 5000, min_players: 1, max_players: 1 },
    { id: "b", name: "B", base_price: 2000, min_players: 2, max_players: 3 },
    { id: "c", name: "C", base_price: 3000, min_players: 1, max_players: 2 },
  ];
  const player = { id: "current", full_name: "Current Player", player_number: 2, category: "C", category_id: "c", status: "available", sold_team_id: null };
  const sold = { id: "sold", full_name: "Sold Player", player_number: 1, category: "A", category_id: "a", status: "sold", sold_team_id: "team", sold_price: 5000 };
  const team = { id: "team", name: "Team One", points_remaining: 23200, rtm_count: 1 };
  const options = { view: "run", player, players: [sold, player], teams: [team], categories, tournament: { min_squad_size: 5, base_price: 500 } };
  assert.match(renderSetup("live", "overview", options), /Balance 23200 · Max 20200/);
  const full = { ...player, category_id: "a" };
  assert.match(renderSetup("live", "overview", { ...options, player: full, players: [sold, full] }), /Player Category Fulfilled/);
});

test("queue keeps both filters and re-auction actions together", () => {
  const html = renderSetup("live", "overview", { view: "run" });
  assert.match(html, /Selection method.*Category filter.*>Applied<\/button>/);
  assert.match(html, />Re-auction selected category /);
  assert.match(html, />Re-auction all unsold /);
  assert.match(html, /No available players/);
});

test("held players cannot be called, including the player on the block", () => {
  const players = [
    { id: "held", full_name: "Held Player", player_number: 1, category: "A", status: "available", is_on_hold: true },
    { id: "current", full_name: "Current Player", player_number: 2, category: "A", status: "available", is_on_hold: false },
  ];
  const html = renderSetup("live", "overview", { view: "run", players, player: players[1] });
  assert.match(html, /1 on hold/);
  assert.match(html, /Players on hold are excluded from the queue/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Call player<\/button>/);
  assert.match(html, /aria-label="Release Held Player"[^>]*>Release hold<\/button>/);
  assert.match(html, /aria-label="Hold Current Player" disabled=""/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Next Player/);
  assert.doesNotMatch(html, /are completed \(sold or unsold\)/);
});

test("hold and release updates the queue and respects the selected category and order", async () => {
  const players = [
    { id: "held", full_name: "Held Player", player_number: 1, category: "A", status: "available", is_on_hold: true },
    { id: "next", full_name: "Next Player", player_number: 2, category: "A", status: "available", is_on_hold: false },
    { id: "other", full_name: "Other Player", player_number: 3, category: "B", status: "available", is_on_hold: false },
  ];
  const requests = [];
  const fetch = async (_url, options) => {
    if (options?.method === "PATCH") {
      const body = JSON.parse(options.body);
      requests.push(body);
      if (body.action === "set_player_hold") players.find((player) => player.id === body.playerId).is_on_hold = body.onHold;
      return { ok: true, json: async () => ({ success: true }) };
    }
    return { ok: true, json: async () => ({
      tournament: { id: "test", slug: "test", name: "Test", status: "live", base_price: 0, bid_increment: 100, current_bid: null, min_squad_size: 1 },
      teams: [], players: players.map((player) => ({ ...player })), categories: [], sponsors: [],
    }) };
  };
  const find = (element, predicate) => {
    if (!React.isValidElement(element)) return undefined;
    if (predicate(element)) return element;
    return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
  };
  const harness = renderSetup("live", "overview", { view: "run", players: players.map((player) => ({ ...player })), harness: true, fetch });
  find(harness.render(), (element) => element.props.label === "Selection method").props.onChange("sequence");
  find(harness.render(), (element) => element.props.label === "Category filter").props.onChange("A");
  find(harness.render(), (element) => element.type === "button" && element.props.children === "Apply changes").props.onClick();
  find(harness.render(), (element) => element.props["aria-label"] === "Release Held Player").props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests[0], { action: "set_player_hold", playerId: "held", onHold: false });
  assert.match(renderToStaticMarkup(harness.render()), /aria-label="Hold Held Player"/);
  find(harness.render(), (element) => element.props["aria-label"] === "Hold Held Player").props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests[1], { action: "set_player_hold", playerId: "held", onHold: true });
  find(harness.render(), (element) => element.type === "button" && element.props.children?.[0] === "Select 1st Player").props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests[2], { action: "select_player", playerId: "next" });
});

test("releasing a held player makes them selectable in the applied category in both queue modes", async () => {
  for (const mode of ["random", "sequence"]) {
    const players = [
      { id: "held", full_name: "Held Player", player_number: 1, category: "A", status: "available", is_on_hold: true },
      { id: "other", full_name: "Other Player", player_number: 2, category: "B", status: "available", is_on_hold: false },
    ];
    const requests = [];
    const fetch = async (_url, options) => {
      if (options?.method === "PATCH") {
        const body = JSON.parse(options.body);
        requests.push(body);
        if (body.action === "set_player_hold") players[0].is_on_hold = body.onHold;
        return { ok: true, json: async () => ({ success: true }) };
      }
      return { ok: true, json: async () => ({
        tournament: { id: "test", slug: "test", name: "Test", status: "live", base_price: 0, bid_increment: 100, current_bid: null, min_squad_size: 1 },
        teams: [], players: players.map((player) => ({ ...player })), categories: [], sponsors: [],
      }) };
    };
    const find = (element, predicate) => {
      if (!React.isValidElement(element)) return undefined;
      if (predicate(element)) return element;
      return React.Children.toArray(element.props.children).map((child) => find(child, predicate)).find(Boolean);
    };
    const harness = renderSetup("live", "overview", { view: "run", players: players.map((player) => ({ ...player })), harness: true, fetch });
    find(harness.render(), (element) => element.props.label === "Selection method").props.onChange(mode);
    find(harness.render(), (element) => element.props.label === "Category filter").props.onChange("A");
    find(harness.render(), (element) => element.type === "button" && element.props.children === "Apply changes").props.onClick();
    assert.equal(find(harness.render(), (element) => element.type === "button" && element.props.children?.[0] === "Select 1st Player").props.disabled, true);
    find(harness.render(), (element) => element.props["aria-label"] === "Release Held Player").props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    const select = find(harness.render(), (element) => element.type === "button" && element.props.children?.[0] === "Select 1st Player");
    assert.equal(select.props.disabled, false);
    select.props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(requests.at(-1), { action: "select_player", playerId: "held" });
  }
});

test("completed categories remain selectable and show completion and filtered unsold counts", () => {
  const players = [
    { id: "a1", full_name: "Sold A", player_number: 1, category: "A", status: "sold", sold_team_id: "team", sold_price: 10 },
    { id: "a2", full_name: "Unsold A", player_number: 2, category: "A", status: "unsold" },
    { id: "b1", full_name: "Unsold B", player_number: 3, category: "B", status: "unsold" },
    { id: "b2", full_name: "Available B", player_number: 4, category: "B", status: "available" },
  ];
  const [initial, staged, applied] = renderSetup("live", "overview", { view: "run", players, queueCategory: "A" });
  assert.match(initial, /<option value="A">A<\/option>/);
  assert.doesNotMatch(initial, /All players in the queue are completed/);
  assert.match(staged, /Apply changes to use the selected category/);
  assert.match(staged, /<button[^>]*disabled=""[^>]*>Re-auction selected category /);
  assert.match(applied, /Active: A/);
  assert.match(applied, /Selected category: A · 1 unsold/);
  assert.match(applied, /All players in A are completed \(sold or unsold\)/);
  assert.match(applied, /Re-auction selected category <span[^>]*>1<\/span>/);
  assert.match(applied, /Re-auction all unsold <span[^>]*>2<\/span>/);
});

test("the queue does not say completed while its current player is available", () => {
  const player = { id: "one", full_name: "Player", player_number: 1, category: "A", status: "available" };
  const html = renderSetup("live", "overview", { view: "run", player });
  assert.doesNotMatch(html, /All players in the queue are completed/);
  assert.doesNotMatch(renderSetup("live", "overview", { view: "run" }), /are completed \(sold or unsold\)/);
});

test("only the current highest-bidding team is highlighted, even when it cannot bid again", () => {
  const player = { id: "player", full_name: "Test Player", player_number: 1, category: "A", status: "available", photo_url: null };
  const teams = [
    { id: "team-1", name: "Team One", points_remaining: 1000, rtm_count: 0 },
    { id: "team-2", name: "Team Two", points_remaining: 5000, rtm_count: 0 },
  ];
  const render = (current_bid_team_id) => renderSetup("live", "overview", { view: "run", player, teams, tournament: { current_bid_team_id, current_bid: 1000 } });
  const html = render("team-1");
  assert.match(html, /<button[^>]*disabled=""[^>]*border-emerald-400\/80[^>]*>.*?Team One<\/span><span[^>]*>Highest bid<\/span>/);
  assert.equal((html.match(/>Highest bid<\/span>/g) ?? []).length, 1);
  for (const id of [null, "unknown"]) assert.doesNotMatch(render(id), />Highest bid<\/span>/);
});

test("the auction console shows a TRIAL watermark only in trial mode", () => {
  for (const [mode, expected] of [["trial", true], ["live", false]]) {
    const html = renderSetup("live", "overview", { view: "run", tournament: { auction_mode: mode } });
    assert.equal(/data-testid="trial-watermark"[^>]*>.*?Trial/.test(html), expected);
  }
});

test("player pool starts collapsed and can be opened and closed", () => {
  const [collapsed, expanded, closedAgain] = renderSetup("live", "overview", { view: "run", collapseCheck: true });
  assert.match(collapsed, /aria-expanded="false" aria-controls="player-pool-content"[^>]*>Show player pool/);
  assert.match(collapsed, /<div id="player-pool-content" hidden="">/);
  assert.match(expanded, /aria-expanded="true" aria-controls="player-pool-content"[^>]*>Hide player pool/);
  assert.match(expanded, /<div id="player-pool-content"><div[^>]*>.*Search by Name/);
  assert.match(closedAgain, /aria-expanded="false" aria-controls="player-pool-content"/);
  assert.match(closedAgain, /<div id="player-pool-content" hidden="">/);
});
