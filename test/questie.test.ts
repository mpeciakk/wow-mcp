import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeCbor } from "../src/questie/cbor.ts";
import { openQuestie, parseZones, questie } from "../src/questie/db.ts";
import { lookup, questFinisher } from "../src/tools/knowledge.ts";

const fixture = (name: string) => readFileSync(new URL(`fixtures/questie/${name}`, import.meta.url), "utf8");
const db = openQuestie(fixture("QuestieDB_Forever.toc"), fixture("zones.lua"));
const cbor = (...bytes: number[]) => decodeCbor(Uint8Array.from(bytes));

test("CBOR: major types 0-5 and 7", () => {
  assert.equal(cbor(0x17), 23);
  assert.equal(cbor(0x19, 0x18, 0xef), 6383);
  assert.equal(cbor(0x38, 0x63), -100);
  assert.equal(cbor(0x42, 0xc3, 0xa9), "é");
  assert.equal(cbor(0x61, 0x61), "a");
  assert.deepEqual(cbor(0x82, 0x01, 0x80), [1, []]);
  assert.deepEqual(cbor(0xa2, 0x01, 0x61, 0x78, 0x61, 0x70, 0xf5), { 1: "x", p: true });
  assert.equal(cbor(0xf4), false);
  assert.equal(cbor(0xf6), null);
  assert.equal(cbor(0xfb, 0x40, 0x52, 0x71, 0xeb, 0x85, 0x1e, 0xb8, 0x52), 73.78);
  assert.equal(cbor(0xf9, 0x3c, 0x00), 1);
});

test("CBOR: unsupported input fails with its position", () => {
  assert.throws(() => cbor(0x82, 0x01, 0xc1, 0x00), /unsupported major type 6 at byte 2/);
  assert.throws(() => cbor(0x9f), /unsupported additional info 31 at byte 1/);
  assert.throws(() => cbor(0x83, 0x01), /unexpected end of data at byte 2/);
});

test("lookup_quest(sharptalon) gives quest 2 as in spec 3.3", () => {
  assert.equal(
    lookup(db, "Quest", "sharptalon", 3),
    [
      "### [2] Sharptalon's Claw",
      "- Level: 30, requires 20",
      "- Zone: Ashenvale",
      "- Started by: item Sharptalon's Claw [16305]",
      "- Turn in: Senani Thunderheart [12696] (Ashenvale)",
      "- Objectives: Bring Sharptalon's Claw to Senani Thunderheart at Splintertree Post, Ashenvale.",
      "- Requires one of: The Ashenvale Hunt [6383]",
    ].join("\n"),
  );
  assert.deepEqual(questFinisher(db, 2), { name: "Senani Thunderheart", ref: "Senani Thunderheart [12696]", zone: "Ashenvale" });
});

test("lookup_npc and lookup_item read table fields, including a chunked one", () => {
  assert.equal(
    lookup(db, "Npc", "12696", 3),
    [
      "### [12696] Senani Thunderheart",
      "- Level: 30",
      "- Zone: Ashenvale",
      "- Spawns (x, y %): Ashenvale 73.78, 61.46",
      "- Starts quests: The Hunt Completed [247], The Ashenvale Hunt [6383]",
      "- Ends quests: Sharptalon's Claw [2], Ursangous's Paw [23], Shadumbra's Head [24], The Ashenvale Hunt [235], The Hunt Completed [247], The Ashenvale Hunt [742], The Ashenvale Hunt [6382], The Ashenvale Hunt [6383]",
    ].join("\n"),
  );
  const spawns = db.field("Npc", 40, 7) as Record<string, number[][]>;
  assert.equal(spawns["12"].length, 51);
  assert.match(lookup(db, "Npc", "kobold miner", 3), /- Level: 6-7\n- Zone: Elwynn Forest\n- Spawns \(x, y %\): (Elwynn Forest [\d.]+, [\d.]+; ){2}Elwynn Forest [\d.]+, [\d.]+$/);
  assert.equal(
    lookup(db, "Item", "Sharptalon's Claw", 3),
    "### [16305] Sharptalon's Claw\n- Item level: 20, requires 20\n- Dropped by NPCs: Sharptalon [12676]\n- Starts quest: Sharptalon's Claw [2]",
  );
  assert.equal(lookup(db, "Item", "arcanite bar", 3), "### [12360] Arcanite Bar\n- Item level: 55");
});

test("search: id, then exact name, then names containing the text by ascending id, up to limit", () => {
  const row = (name: string) => Buffer.from([0xa1, 0x01, 0x60 + name.length, ...Buffer.from(name)]).toString("base64");
  const small = openQuestie(
    ["## X-Contract-Version: 5", `## X-Quest-9-S: ${row("Hunt")}`, `## X-Quest-5-S: ${row("Big Hunt")}`, `## X-Quest-7-S: ${row("Hunter")}`, `## X-Quest-3-S: ${row("Hunt")}`].join("\n"),
    "",
  );
  assert.deepEqual(small.search("Quest", "HUNT", 10), [3, 9, 5, 7]);
  assert.deepEqual(small.search("Quest", "hunt", 3), [3, 9, 5]);
  assert.deepEqual(small.search("Quest", "7", 10), [7]);
  assert.deepEqual(small.search("Quest", "8", 10), []);
  assert.equal(lookup(small, "Npc", "nobody", 3), 'No NPC matching "nobody".');
  const nextUnknown = Buffer.from([0xa2, 0x01, 0x64, ...Buffer.from("Lost"), 0x16, 0x18, 0x63]).toString("base64");
  const withRef = openQuestie(`## X-Contract-Version: 5\n## X-Quest-1-S: ${nextUnknown}`, "");
  assert.equal(lookup(withRef, "Quest", "lost", 3), "### [1] Lost\n- Next in chain: [99]");
});

test("zone names from zones.lua; unknown and negative ids", () => {
  const zones = parseZones("constants.zoneIDs = {\n  ASHENVALE = 331,\n  ELWYNN_FOREST = 12,\n  ASHENVALE_INSTANCE = 16169, -- note\n}");
  assert.deepEqual([...zones], [[331, "Ashenvale"], [12, "Elwynn Forest"], [16169, "Ashenvale Instance"]]);
  assert.equal(db.zoneName(331), "Ashenvale");
  assert.equal(db.zoneName(999), "zone 999");
  assert.equal(db.zoneName(-364), "zone -364");
});

test("contract 5, or newer while its src/config.lua still supports 5; otherwise the error from spec 3.4", () => {
  const config = (oldest: number) => `config.contractVersion = 6\n--- note\nconfig.minSupportedContract = ${oldest}\n`;
  assert.equal(openQuestie("## X-Contract-Version: 6\n", "", config(1)).name("Quest", 1), undefined);
  assert.equal(openQuestie("## X-Contract-Version: 6\n", "", config(5)).name("Quest", 1), undefined);
  assert.throws(() => openQuestie("## X-Contract-Version: 7\n", "", config(6)), { message: "QuestieDB contract 7 no longer supports contract 5 (oldest supported: 6)." });
  assert.throws(() => openQuestie("## X-Contract-Version: 6\n", ""), { message: "QuestieDB contract 6 no longer supports contract 5 (oldest supported: unknown)." });
  assert.throws(() => openQuestie("## X-Contract-Version: 4\n", ""), { message: "QuestieDB contract 4 is not supported (expected 5 or newer)." });
  assert.throws(() => openQuestie("## Title: x\n", ""), { message: "QuestieDB contract none is not supported (expected 5 or newer)." });
});

test("QuestieDB is read on the first tool call, not at startup", async () => {
  process.env.WOW_FOREVER_DIR = mkdtempSync(join(tmpdir(), "wow-mcp-"));
  const { registerKnowledgeTools } = await import("../src/tools/knowledge.ts");
  const registered: string[] = [];
  registerKnowledgeTools({ registerTool: (name: string) => registered.push(name) } as never);
  assert.deepEqual(registered, ["lookup_quest", "lookup_npc", "lookup_item"]);
  await assert.rejects(questie(), /QuestieDB not found: .*QuestieDB_Forever\.toc\./);
});
