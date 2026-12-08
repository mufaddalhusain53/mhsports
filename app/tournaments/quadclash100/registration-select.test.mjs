import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(
  readFileSync(new URL("./registration-select.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function createSelect() {
  const states = [];
  const refs = [];
  const changes = [];
  let stateIndex = 0;
  let refIndex = 0;
  const react = {
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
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
    useId: () => "test",
  };
  const element = (type, props) => ({ type, props: props ?? {} });
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (name === "./registration/registration-error") return { default: "error" };
    throw new Error(`Unexpected dependency: ${name}`);
  }, exports);

  function render() {
    stateIndex = 0;
    refIndex = 0;
    return exports.default({
      label: "Jersey Modification",
      name: "jersey_option",
      options: ["1 Half", "1 Full"],
      icon: "shirt",
      nativeRequired: true,
      getOptionLabel: (value) => value === "1 Half" ? "1 Half — ₹0" : "1 Full — ₹150",
      onValueChange: (value) => changes.push(value),
    });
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
  return { render, find, changes };
}

test("required jersey dropdown reports invalid fields and submits the selected value", () => {
  const select = createSelect();
  let tree = select.render();
  const findType = (type) => select.find(tree, (node) => node.type === type);
  let native = findType("select");
  const trigger = findType("button");
  let focused = false;
  trigger.props.ref.current = { focus() { focused = true; } };
  const target = { form: { querySelector: (selector) => {
    assert.equal(selector, "input:invalid, select:invalid, textarea:invalid");
    return target;
  } } };
  let prevented = false;
  native.props.onInvalid({ currentTarget: target, preventDefault() { prevented = true; } });
  tree = select.render();
  assert.equal(prevented, true);
  assert.equal(focused, true);
  assert.equal(findType("button").props["aria-invalid"], true);
  assert.equal(native.props.required, true);
  assert.equal(native.props.name, "jersey_option");

  findType("button").props.onClick();
  tree = select.render();
  const full = select.find(tree, (node) => node.props?.role === "option" && node.props.children[0].props.children === "1 Full — ₹150");
  full.props.onClick();
  tree = select.render();
  native = findType("select");
  assert.equal(native.props.value, "1 Full");
  assert.deepEqual(select.changes, ["1 Full"]);
  assert.equal(findType("button").props["aria-invalid"], undefined);
  assert.equal(findType("button").props["aria-expanded"], false);
});

test("jersey dropdown supports keyboard selection with the original submitted value", () => {
  const select = createSelect();
  let tree = select.render();
  const trigger = () => select.find(tree, (node) => node.type === "button");
  function press(key) {
    trigger().props.onKeyDown({ key, preventDefault() {} });
    tree = select.render();
  }
  press("ArrowDown");
  press("ArrowDown");
  press("Enter");
  assert.deepEqual(select.changes, ["1 Full"]);
  assert.equal(select.find(tree, (node) => node.type === "select").props.value, "1 Full");
  assert.equal(trigger().props["aria-expanded"], false);
});
