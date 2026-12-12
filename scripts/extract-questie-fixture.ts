import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gameDir } from "../src/game/files.ts";

const QUESTIE_DIR = "Interface/AddOns/QuestieDB";
const OUT_DIR = new URL("../test/fixtures/questie/", import.meta.url);
const ALL_FIELDS: Record<string, number[]> = { Quest: [2], Npc: [12696, 40], Item: [12360, 16305] };
const NAME_ONLY: Record<string, number[]> = { Quest: [23, 24, 235, 247, 742, 6382, 6383], Npc: [12676] };
const ZONES = ["ASHENVALE", "ELWYNN_FOREST"];

const questie = join(await gameDir(), QUESTIE_DIR);
const toc = readFileSync(join(questie, "QuestieDB_Forever.toc"), "utf8").split("\n");
const kept = toc.filter((line) => {
  if (line.startsWith("## X-Contract-Version:")) return true;
  const key = /^## X-(Quest|Npc|Item|Object)-(\d+)-(S|\d+(?:-\d+)?):/.exec(line);
  if (!key) return false;
  const [, entity, id, field] = key;
  return ALL_FIELDS[entity]?.includes(Number(id)) || (field === "S" && NAME_ONLY[entity]?.includes(Number(id)));
});

const zones = readFileSync(join(questie, "src/corrections/enum/zones.lua"), "utf8").split("\n");
const keptZones = zones.filter((line) => /^constants\.zoneIDs = \{/.test(line) || ZONES.some((z) => line.trim().startsWith(z + " =")));

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(new URL("QuestieDB_Forever.toc", OUT_DIR), kept.join("\n") + "\n");
writeFileSync(new URL("zones.lua", OUT_DIR), [...keptZones, "}"].join("\n") + "\n");
writeFileSync(new URL("LICENSE", OUT_DIR), readFileSync(join(questie, "gpl-3.0.md")));
writeFileSync(new URL("QUESTIEDB-LICENSE.md", OUT_DIR), readFileSync(join(questie, "LICENSE.md")));
console.log(`kept ${kept.length} toc lines, ${keptZones.length} zone lines`);
