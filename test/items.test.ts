import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noItemText, priceRows, resolveItem } from "../src/pricing.ts";
import { openQuestie } from "../src/questie/db.ts";

const read = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const byId = priceRows(JSON.parse(read("umbral/items.json")));
const db = openQuestie(read("questie/QuestieDB_Forever.toc"), read("questie/zones.lua"));
const questieExact = (q: string) => db.search("Item", q, Infinity).filter((id) => db.name("Item", id)?.toLowerCase() === q.toLowerCase());

test("a number is an id", () => {
  assert.deepEqual(resolveItem(" 12360 ", byId, questieExact), [12360]);
});

test("exact name in QuestieDB first, then in /items, case-insensitive", () => {
  assert.deepEqual(resolveItem("sharptalon's claw", byId, questieExact), [16305]);
  assert.deepEqual(resolveItem("LESSER MANA POTION", byId, questieExact), [3385]);
  assert.deepEqual(resolveItem("Arcanite", byId, questieExact), []);
});

test("several items with one name: all ids", () => {
  assert.deepEqual(resolveItem("Hunt", byId, () => [235, 742]), [235, 742]);
});

test("no match: the sentence with up to 5 names containing the text", () => {
  assert.equal(noItemText("bar", byId), 'No item named "bar". Similar: Arcanite Bar.');
  assert.equal(noItemText("e", byId).split(": ")[1].split(", ").length, 5);
  assert.equal(noItemText("zzz", byId), 'No item named "zzz".');
});
