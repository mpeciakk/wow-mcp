import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_DATA, selectCharacter, type Character } from "../src/game/characters.ts";

const char = (name: string, takenAt: number, version = 1): Character => ({ path: name, name, db: { version, taken_at: takenAt, basics: { name } } });
const all = [char("Ana Example", 100), char("Ana Other", 300), char("Bo Third", 200)];

test("no parameter: the latest taken_at", () => {
  assert.equal(selectCharacter(all).name, "Ana Other");
});

test("full name or first part, case-insensitive; ambiguous or unknown is the error from spec 3.4", () => {
  assert.equal(selectCharacter(all, "ana example").name, "Ana Example");
  assert.equal(selectCharacter(all, "BO").name, "Bo Third");
  const known = { message: 'No character matching "ana". Known: Ana Example, Ana Other, Bo Third.' };
  assert.throws(() => selectCharacter(all, "ana"), known);
  assert.throws(() => selectCharacter(all, "Cy"), { message: 'No character matching "Cy". Known: Ana Example, Ana Other, Bo Third.' });
});

test("no files and other data versions are the errors from spec 3.4", () => {
  assert.throws(() => selectCharacter([]), { message: NO_DATA });
  assert.throws(() => selectCharacter([char("Ana Example", 1, 2)]), { message: "WowMcp data version 2 is not supported (expected 1). Update wow-mcp." });
});
