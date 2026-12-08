import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("./registration-photo.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const helpers = {};
new Function("exports", code)(helpers);

function mockCanvas(sizes) {
  const encodes = [];
  const draws = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: (...args) => draws.push(args) }),
    toBlob(callback, type, quality) {
      encodes.push({ width: this.width, height: this.height, type, quality });
      const size = sizes[Math.min(encodes.length - 1, sizes.length - 1)];
      callback(size === null ? null : new Blob([new Uint8Array(size)], { type }));
    },
  };
  return { canvas, encodes, draws };
}

async function withCanvas(sizes, run) {
  const originalDocument = globalThis.document;
  const mock = mockCanvas(sizes);
  globalThis.document = { createElement: () => mock.canvas };
  try {
    return await run(mock);
  } finally {
    globalThis.document = originalDocument;
  }
}

const image = { complete: true, naturalWidth: 1200 };
const offset = { x: 0, y: 0 };
const maxBytes = 4_400_000;

test("a crop that fits retains its original crop resolution", async () => {
  await withCanvas([1_000_000], async ({ encodes, draws }) => {
    const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
    const result = await helpers.createCroppedPhoto(image, file, { width: 1200, height: 800 }, 1, offset, maxBytes);
    assert.equal(result.size, 1_000_000);
    assert.deepEqual(encodes, [{ width: 800, height: 800, type: "image/jpeg", quality: 1 }]);
    assert.equal(draws[0][1], 200);
    assert.equal(draws[0][3], 800);
  });
});

test("an oversized JPEG is compressed only as far as necessary", async () => {
  await withCanvas([4_500_000, 4_200_000], async ({ encodes }) => {
    const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
    const result = await helpers.createCroppedPhoto(image, file, { width: 1200, height: 800 }, 1, offset, maxBytes);
    assert.equal(result.size, 4_200_000);
    assert.deepEqual(encodes.map(({ quality }) => quality), [1, 0.92]);
    assert.ok(encodes.every(({ width }) => width === 800));
  });
});

test("an oversized PNG is resized to fit while keeping its format and chosen crop", async () => {
  await withCanvas([7_000_000, 3_000_000], async ({ encodes, draws }) => {
    const file = new File(["photo"], "photo.png", { type: "image/png" });
    const result = await helpers.createCroppedPhoto(image, file, { width: 1200, height: 800 }, 1, { x: 10, y: 0 }, maxBytes);
    assert.equal(result.size, 3_000_000);
    assert.equal(result.type, "image/png");
    assert.equal(encodes[0].width, 800);
    assert.ok(encodes[1].width < 800);
    assert.equal(draws[0][1], draws[1][1]);
    assert.equal(draws[0][3], draws[1][3]);
  });
});

test("an invalid size budget or failed image encoding produces an error", async () => {
  const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
  await assert.rejects(helpers.createCroppedPhoto(image, file, { width: 1200, height: 800 }, 1, offset, 0), /too large/);
  await withCanvas([null], async () => {
    await assert.rejects(helpers.createCroppedPhoto(image, file, { width: 1200, height: 800 }, 1, offset, maxBytes), /Could not prepare/);
  });
});
