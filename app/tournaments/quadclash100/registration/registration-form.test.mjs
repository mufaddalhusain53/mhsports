import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(
  readFileSync(new URL("./registration-form.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;
const photoCode = ts.transpileModule(
  readFileSync(new URL("./registration-photo.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }
).outputText;
const photoHelpers = {};
new Function("exports", photoCode)(photoHelpers);

function createForm({ step = 3, valid = true, phoneInvalid = false, confirmed = true, missing = null, consent = false, checkResult = { registered: false }, checkStatus = 200, withPhoto = false, cropError = null } = {}) {
  const states = [true, false, "", "", "", withPhoto ? "blob:test" : "", false, confirmed, withPhoto ? { width: 1200, height: 800 } : null, 1, { x: 0, y: 0 }, false, [], {}];
  const updates = [];
  const navigation = [];
  const redirects = [];
  const storage = new Map();
  const requests = [];
  const cropCalls = [];
  const photo = new File(["photo"], "photo.png", { type: "image/png" });
  const image = { complete: true, naturalWidth: 1200 };
  const form = {
    querySelector: (selector) => selector.includes("consent")
      ? { checkValidity: () => consent, focus: () => { focused = true; } }
      : { focus: () => { focused = true; } },
  };
  let focused = false;
  const fields = {
    querySelectorAll: () => [{ name: "first_name", value: "Test", checkValidity: () => valid, focus: () => { focused = true; } }],
  };
  const contactFields = {
    querySelectorAll: () => [{ name: "phone_number", value: "9876543210", checkValidity: () => !phoneInvalid, focus: () => { focused = true; } }],
  };
  let refIndex = 0;
  const react = {
    useState: () => {
      const index = updates.length;
      updates.push(undefined);
      return [states[index], (value) => { updates[index] = value; }];
    },
    useRef: (initial) => {
      const index = refIndex++;
      return { current: index === 0 ? fields : index === 1 ? contactFields : withPhoto && index === 2 ? { files: [photo], form } : withPhoto && index === 4 ? image : initial };
    },
    useEffect: () => {},
    useId: () => "test",
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "next/image") return { default: () => null };
    if (name === "next/navigation") return { useRouter: () => ({ replace: (value) => redirects.push(value) }) };
    if (name === "./registration-error") return { default: () => null };
    if (name === "../registration-select") return { default: () => null };
    if (name === "./summary-contact") return { SUMMARY_CONTACT_STORAGE_KEY: "quadclash100-summary-contact" };
    if (name === "./registration-photo") return withPhoto ? {
      ...photoHelpers,
      createCroppedPhoto: async (...args) => {
        cropCalls.push(args);
        if (cropError) throw new Error(cropError);
        return photo;
      },
    } : photoHelpers;
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  function find(node, type, name) {
    if (!node || typeof node !== "object") return null;
    if (node.type === type && (!name || node.props.name === name)) return node;
    const children = node.props?.children;
    for (const child of Array.isArray(children) ? children : [children]) {
      const match = find(child, type, name);
      if (match) return match;
    }
    return null;
  }

  const tree = exports.default({ step, onStepChange: (value) => navigation.push(value) });
  const formElement = find(tree, "form");
  const values = new Map([
    ["phone_number", "9876543210"],
    ["its_id", "12345678"],
    ["season1_team", "Strikers"],
    ["role", "Bowler"],
    ["batting_style", "RH Top Order"],
    ["bowling_style", "Off Spin"],
  ]);
  if (withPhoto) values.set("photo", photo);
  if (missing) values.delete(missing);

  function findButtonByText(node, text) {
    if (!node || typeof node !== "object") return null;
    if (node.type === "button" && node.props.children === text) return node;
    const children = node.props?.children;
    for (const child of Array.isArray(children) ? children : [children]) {
      const match = findButtonByText(child, text);
      if (match) return match;
    }
    return null;
  }

  return {
    navigation,
    redirects,
    storage,
    updates,
    requests,
    cropCalls,
    get focused() { return focused; },
    enterNumeric(name, value) {
      const input = { name, value };
      find(tree, "input", name).props.onChange({ currentTarget: input });
      return input.value;
    },
    async submit({ confirmPhoto = false, reopenPhoto = false } = {}) {
      const originalFormData = globalThis.FormData;
      const originalFetch = globalThis.fetch;
      const originalSessionStorage = globalThis.sessionStorage;
      const originalWindow = globalThis.window;
      const originalRequest = globalThis.Request;
      globalThis.sessionStorage = { setItem: (key, value) => storage.set(key, value) };
      globalThis.window = { location: { origin: "http://localhost" } };
      globalThis.FormData = class {
        constructor() { this.values = new Map(values); }
        get(name) { return this.values.get(name) ?? null; }
        set(name, value) { this.values.set(name, value); }
      };
      globalThis.Request = class {
        constructor(url, options) { this.url = String(url); this.body = options.body; }
        async arrayBuffer() { return new ArrayBuffer(1200); }
        clone() { return this; }
      };
      globalThis.fetch = async (url, options) => {
        requests.push({ url, options });
        if (url instanceof globalThis.Request) {
          return Response.json({ summaryToken: "A".repeat(43) }, { status: 201 });
        }
        return Response.json(checkResult, { status: checkStatus });
      };
      try {
        if (confirmPhoto) findButtonByText(tree, "Use This Photo").props.onClick();
        if (reopenPhoto) findButtonByText(tree, "Preview Or Edit").props.onClick();
        await formElement.props.onSubmit({ preventDefault() {}, currentTarget: form });
      } finally {
        globalThis.FormData = originalFormData;
        globalThis.fetch = originalFetch;
        globalThis.sessionStorage = originalSessionStorage;
        globalThis.window = originalWindow;
        globalThis.Request = originalRequest;
      }
    },
  };
}

test("registration details must be valid and photo confirmed before consent", async () => {
  const incomplete = createForm({ valid: false });
  await incomplete.submit();
  assert.deepEqual(incomplete.navigation, []);

  const missingSelect = createForm({ missing: "role" });
  await missingSelect.submit();
  assert.deepEqual(missingSelect.navigation, []);
  assert.deepEqual(missingSelect.updates[12], ["role"]);
  assert.equal(missingSelect.focused, true);

  const unconfirmed = createForm({ confirmed: false });
  await unconfirmed.submit();
  assert.deepEqual(unconfirmed.navigation, []);
  assert.match(unconfirmed.updates[2], /confirm your photo/i);

  const complete = createForm();
  await complete.submit();
  assert.deepEqual(complete.navigation, [4]);
});

test("contact details are validated and checked before opening the player profile", async () => {
  const invalid = createForm({ step: 2, phoneInvalid: true });
  await invalid.submit();
  assert.deepEqual(invalid.navigation, []);
  assert.deepEqual(invalid.requests, []);
  assert.match(invalid.updates[13].phone_number, /10-digit WhatsApp number/);
  assert.equal(invalid.focused, true);

  const fresh = createForm({ step: 2 });
  await fresh.submit();
  assert.deepEqual(fresh.navigation, [3]);
  assert.equal(fresh.requests[0].url, "/api/quadclash100-registration/check");
  assert.deepEqual(JSON.parse(fresh.requests[0].options.body), {
    phone_number: "9876543210", its_id: "12345678",
  });

  const duplicate = createForm({ step: 2, checkResult: { registered: true } });
  await duplicate.submit();
  assert.deepEqual(duplicate.navigation, []);
  assert.deepEqual(duplicate.redirects, ["/tournaments/quadclash100/registration/summary"]);
  assert.deepEqual(JSON.parse(duplicate.storage.get("quadclash100-summary-contact")), {
    phone_number: "9876543210", its_id: "12345678",
  });

  const failed = createForm({ step: 2, checkStatus: 500, checkResult: { error: "Please retry." } });
  await failed.submit();
  assert.deepEqual(failed.navigation, []);
  assert.equal(failed.updates[2], "Please retry.");
});

test("consent must be checked before submitting", async () => {
  const form = createForm({ step: 4 });
  await form.submit();
  assert.deepEqual(form.navigation, []);
  assert.match(form.updates[13].consent, /agree to the player consent terms/);
  assert.equal(form.focused, true);
  assert.equal(form.updates[1], undefined);
});

test("photo preparation starts on confirmation and is reused for submission", async () => {
  const form = createForm({ step: 4, consent: true, withPhoto: true });
  await form.submit({ confirmPhoto: true });
  assert.equal(form.cropCalls.length, 1);
  assert.equal(form.requests.length, 1);
  assert.match(form.redirects[0], /registration\/summary#/);
});

test("reopening the crop discards the prepared photo and preparation errors stop submission", async () => {
  const edited = createForm({ step: 4, consent: true, withPhoto: true });
  await edited.submit({ confirmPhoto: true, reopenPhoto: true });
  assert.equal(edited.cropCalls.length, 2);
  assert.equal(edited.requests.length, 1);

  const failed = createForm({ step: 4, consent: true, withPhoto: true, cropError: "Photo preparation failed." });
  await failed.submit({ confirmPhoto: true });
  assert.equal(failed.requests.length, 0);
  assert.equal(failed.updates[2], "Photo preparation failed.");
});

test("phone number, ITS ID and age remove non-digits from input", () => {
  const form = createForm();
  for (const name of ["phone_number", "its_id", "age"]) {
    assert.equal(form.enterNumeric(name, "12a+3.4"), "1234");
  }
});
