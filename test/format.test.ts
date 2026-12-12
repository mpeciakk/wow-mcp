import { test } from "node:test";
import assert from "node:assert/strict";
import { formatAge, formatMoney } from "../src/format.ts";

test("money drops zero parts, as in spec 3 and 3.2", () => {
  assert.equal(formatMoney(270293), "27g 2s 93c");
  assert.equal(formatMoney(205), "2s 5c");
  assert.equal(formatMoney(0), "0c");
  assert.equal(formatMoney(6000), "60s");
  assert.equal(formatMoney(150), "1s 50c");
  assert.equal(formatMoney(10005), "1g 5c");
  assert.equal(formatMoney(-150), "-1s 50c");
});

test("snapshot age: minutes below 120, hours below 48, then days (D23)", () => {
  assert.equal(formatAge(12 * 60 + 59), "12 min ago");
  assert.equal(formatAge(119 * 60 + 59), "119 min ago");
  assert.equal(formatAge(120 * 60), "2 h ago");
  assert.equal(formatAge(47 * 3600 + 3599), "47 h ago");
  assert.equal(formatAge(48 * 3600), "2 days ago");
  assert.equal(formatAge(-30), "0 min ago");
});
