import assert from "node:assert/strict";
import test from "node:test";
import { auctionImageUrl } from "./image-url.ts";

test("Google Drive share links become embeddable images", () => {
  const expected = "https://drive.google.com/thumbnail?id=abc-123_foo&sz=w1000";
  assert.equal(auctionImageUrl("https://drive.google.com/file/d/abc-123_foo/view?usp=sharing"), expected);
  assert.equal(auctionImageUrl("https://drive.google.com/open?id=abc-123_foo"), expected);
});

test("other and malformed URLs are preserved", () => {
  for (const url of ["/local.png", "https://example.com/image.png", "https://drive.google.com.evil.test/file/d/abc/view", "https://drive.google.com/drive/folders/abc"]) {
    assert.equal(auctionImageUrl(url), url);
  }
});
