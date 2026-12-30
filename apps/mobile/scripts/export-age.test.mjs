// Run: node --test apps/mobile/scripts/export-age.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { expiredExport } from "../src/export-age.ts";

test("only our own exports expire, a day after they were made", () => {
  const now = Date.UTC(2026, 11, 28, 12);
  assert.equal(expiredExport("kafka-story-20261227115959.pdf", now), true);
  assert.equal(expiredExport("kafka-story-20261227120001.png", now), false);
  assert.equal(expiredExport("kafka-story-20261227115959.mp4", now), true);
  for (const other of ["photo.jpg", "voice-20261101000000.m4a", "20261101000000.pdf", "her.html"]) assert.equal(expiredExport(other, now), false, other);
});
