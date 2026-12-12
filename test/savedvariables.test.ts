import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_DEPTH, parseSavedVariables } from "../src/game/savedvariables.ts";

const parse = (text: string) => parseSavedVariables(new TextEncoder().encode(text));

test("parses a fragment written by the game (CRLF, links, escapes, raw bytes)", () => {
  const data = parseSavedVariables(readFileSync(new URL("fixtures/SavedVariables.sample.lua", import.meta.url))) as any;
  const bags = data.SYNDICATOR_DATA.Characters["Ana Example-PvE"].containerInfo.bags;
  assert.equal(bags.length, 5);
  assert.deepEqual(bags[0], {
    itemCount: 1,
    itemID: 3352,
    isBound: true,
    quality: 1,
    itemLink: "|cnIQ1:|Hitem:3352::::::::34:1489:::::::::|h[Ooze-covered Bag]|h|r",
    iconTexture: 133642,
  });
  assert.deepEqual(bags[4], []);
  assert.equal(data.BUGGRABBER_LOCALS, 'self=<table>\nevent="ADDON_ACTION_BLOCKED"\naddonName="ForeverTotems"\n');
  assert.ok(data.AUCTIONATOR_BYTES.startsWith("\0\x01\\\x0cAm\x1a\0\x01\\\x0cJgr:6611:41"));
});

test("reads the escapes the game writes", () => {
  assert.deepEqual(parse('X = "a\\\\b\\"c\\nd\\065\\r\\195\\169"'), { X: 'a\\b"c\nd' + "A\ré" });
});

test("tables: lists, maps, positional nil, comments, numbers", () => {
  const data = parse(`
A = {
"x", -- [1]
nil, -- [2]
"z", -- [3]
}
B = { [1] = 1, [2] = 2.5, [3] = -3e2 }
C = { ["k"] = true, [5] = false, ["gone"] = nil }
D = nil
`);
  assert.deepEqual(data, { A: { 1: "x", 3: "z" }, B: [1, 2.5, -300], C: { k: true, 5: false } });
});

test("block comments the game writes for skipped functions", () => {
  assert.deepEqual(parse('X = {\r\n["TransformIf"] = nil --[[ skipped inline function ]],\r\n["value"] = 0,\r\n}'), { X: { value: 0 } });
  assert.throws(() => parse("X = 1 --[[ open"), /unterminated comment/);
});

test("nesting deeper than the limit is an error", () => {
  const nested = (n: number) => "X = " + "{".repeat(n) + "}".repeat(n);
  assert.doesNotThrow(() => parse(nested(MAX_DEPTH)));
  assert.throws(() => parse(nested(MAX_DEPTH + 1)), /nesting deeper than 64/);
});

test("a syntax error names its line and column", () => {
  assert.throws(() => parse('X = {\n["a"] = ,\n}'), /unexpected value at line 2, column 9/);
});

test("Lua code is not executed", () => {
  assert.throws(() => parse("X = os.exit(1)"), /unexpected value/);
  assert.throws(() => parse('os.exit(1)'), /expected '='/);
});
