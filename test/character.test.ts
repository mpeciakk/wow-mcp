import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatTime } from "../src/format.ts";
import { NO_DATA, selectCharacter, type CharDB, type Character } from "../src/game/characters.ts";
import { parseSavedVariables, type LuaValue } from "../src/game/savedvariables.ts";
import { priceRows } from "../src/pricing.ts";
import { openQuestie } from "../src/questie/db.ts";
import { groupItems, inventoryText, listCharactersText, NO_BANK, questLogText } from "../src/tools/character.ts";
import { inventoryValueLines } from "../src/tools/prices.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const fixtureDb = (path: string) => parseSavedVariables(read(path)).WowMcpCharDB as CharDB;
const ana: Character = { path: "WowMcp.lua", name: "Ana Example", db: fixtureDb("fixtures/WowMcp.lua") };
const TAKEN_AT = ana.db.taken_at!;
const SNAPSHOT = `Snapshot: ${formatTime(TAKEN_AT)} (12 min ago), from the last /reload or logout.`;

const char = (name: string, takenAt: number, version = 1): Character => ({ path: name, name, db: { version, taken_at: takenAt, basics: { name } } });
const all = [char("Ana Example", 100), char("Ana Other", 300), char("Bo Third", 200)];

beforeEach(() => mock.timers.enable({ apis: ["Date"], now: (TAKEN_AT + 12 * 60) * 1000 }));
afterEach(() => mock.timers.reset());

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

test("list_characters: every snapshot with its age; a broken file is skipped with a warning", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wow-mcp-"));
  process.env.WOW_FOREVER_DIR = dir;
  const save = (folder: string, text: string) => {
    const path = join(dir, "WTF/Account/1#1/R", folder, "SavedVariables");
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "WowMcp.lua"), text);
  };
  await assert.rejects(listCharactersText(), { message: NO_DATA });
  const manual = read("fixtures/WowMcp.lua").toString();
  save("A", manual);
  save("B", manual.replace('"Ana Example"', '"Ana Other"'));
  save("C", "WowMcpCharDB = {");
  const lines = (await listCharactersText()).split("\n");
  assert.equal(lines[0], `- Ana Example: level 34 Dwarf Shaman, Alliance, realm PvE; snapshot ${formatTime(TAKEN_AT)} (12 min ago)`);
  assert.equal(lines[1], lines[0].replace("Ana Example", "Ana Other"));
  assert.match(lines[2], /^- Warning: Skipped .*C\/SavedVariables\/WowMcp\.lua: /);
});

test("quest log: the line from spec 3.1, turn-in NPC from QuestieDB; a quest outside QuestieDB has none", () => {
  const db = openQuestie(read("fixtures/questie/QuestieDB_Forever.toc").toString(), read("fixtures/questie/zones.lua").toString());
  assert.equal(
    questLogText(ana, db),
    [
      SNAPSHOT,
      "[2] Sharptalon's Claw (30) in progress — turn in: Senani Thunderheart (Ashenvale)",
      "  - 0/1 Sharptalon's Claw",
      "[92456] A Green Sample (33) complete",
    ].join("\n"),
  );
});

test("inventory: summed by id + bkey, not by link (D25); no bank snapshot is the sentence from spec 3.1", () => {
  assert.equal(
    inventoryText(ana, "all"),
    [
      SNAPSHOT,
      "### Bags",
      "- Lesser Mana Potion [3385] x9",
      "- Arcanite Bar [12360] x1 (bound)",
      "- Scaled Leather Belt of the Champion [9827] x2",
      "- Scaled Leather Belt of the Monkey [9827] x1",
      "- Empty Vial [3371] x2",
      "- Hearthstone [6948] x1 (bound)",
      "### Bank",
      NO_BANK,
    ].join("\n"),
  );
  assert.equal(inventoryText(ana, "bank"), [SNAPSHOT, NO_BANK].join("\n"));
});

test("inventory_value: AH and vendor sums, bound items only at a vendor, sell nil counted as no vendor price (D19, D20)", () => {
  const byId = priceRows(JSON.parse(read("fixtures/umbral/items.json").toString()));
  const link = (name: string, id: number) => `[${name}](https://umbralmarket.com/forever/item/${id}) [${id}]`;
  assert.deepEqual(inventoryValueLines(groupItems(ana.db.bags), byId, 3, true), [
    "Auction house value: 2g 63s 27c",
    "Vendor value: 51s 70c",
    "Positions without an auction price: 0; without a vendor price: 1.",
    NO_BANK,
    "Most valuable 3:",
    `- ${link("Scaled Leather Belt of the Monkey", 9827)} x1: AH 1g 60s, vendor 3s`,
    `- ${link("Scaled Leather Belt of the Champion", 9827)} x2: AH 1g, vendor 6s`,
    `- ${link("Lesser Mana Potion", 3385)} x9: AH 3s 15c, vendor 2s 70c`,
  ]);
});

test("a stack without sell does not hide the sell of another stack of the same item, in either order", () => {
  const stacks: LuaValue[] = [
    { id: 785, link: "|Hitem:785::::::::34:1489:::::::::|h[Mageroyal]|h", count: 2, bound: false },
    { id: 785, link: "|Hitem:785::::::::34:1489:::::::::|h[Mageroyal]|h", count: 3, bound: false, sell: 10 },
  ];
  for (const order of [stacks, [...stacks].reverse()]) {
    assert.deepEqual(
      groupItems(order).map((p) => [p.count, p.sell]),
      [[5, 10]],
    );
  }
});

const SCHEMA: Record<string, Record<string, string>> = {
  basics: { name: "string", realm: "string", level: "number", class: "string", race: "string", faction: "string", xp: "number", xp_max: "number", rested_xp: "number?", money: "number" },
  professions: { name: "string", rank: "number", max_rank: "number" },
  gear: { slot: "number", id: "number", link: "string", ilvl: "number" },
  bags: { bag: "number", slot: "number", id: "number", link: "string", count: "number", bound: "boolean", sell: "number?" },
  quests: { id: "number", title: "string", level: "number", complete: "boolean", objectives: "object" },
  objectives: { text: "string", have: "number", need: "number", done: "boolean" },
};

function schemaErrors(where: string, value: LuaValue | undefined, kind: string): string[] {
  const fields = SCHEMA[kind];
  const row = (value ?? {}) as Record<string, LuaValue>;
  const errors = Object.keys(row).filter((k) => !(k in fields)).map((k) => `${where}.${k} is not in spec 4.1`);
  for (const [field, type] of Object.entries(fields)) {
    const optional = type.endsWith("?");
    if (row[field] === undefined ? !optional : typeof row[field] !== type.replace("?", "")) errors.push(`${where}.${field} is ${JSON.stringify(row[field])}`);
  }
  return errors;
}

test("the anonymized file written by the game matches the schema of spec 4.1", () => {
  const db = fixtureDb("fixtures/WowMcp.real.lua") as Record<string, LuaValue>;
  const list = (v: LuaValue | undefined) => (Array.isArray(v) ? v : []);
  const errors = [
    ...schemaErrors("basics", db.basics, "basics"),
    ...list(db.professions).flatMap((p, i) => schemaErrors(`professions[${i}]`, p, "professions")),
    ...list(db.gear).flatMap((g, i) => schemaErrors(`gear[${i}]`, g, "gear")),
    ...list(db.bags).flatMap((b, i) => schemaErrors(`bags[${i}]`, b, "bags")),
    ...list(db.quests).flatMap((q, i) => [
      ...schemaErrors(`quests[${i}]`, q, "quests"),
      ...list((q as Record<string, LuaValue>).objectives).flatMap((o, j) => schemaErrors(`quests[${i}].objectives[${j}]`, o, "objectives")),
    ]),
  ];
  const basics = db.basics as Record<string, LuaValue>;
  if (!basics.realm) errors.push("basics.realm is empty: no auction house can match it");
  if (!((basics.xp_max as number) > 0)) errors.push("basics.xp_max is 0: values read at logout");
  for (const kind of ["professions", "gear", "bags", "quests"]) if (list(db[kind]).length === 0) errors.push(`${kind} is empty`);
  if (!list(db.quests).some((q) => list((q as Record<string, LuaValue>).objectives).length > 0)) errors.push("no quest has objectives");
  assert.equal(db.version, 1);
  assert.equal(typeof db.taken_at, "number");
  assert.deepEqual(errors, []);
});
