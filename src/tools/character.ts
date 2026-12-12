import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { formatAge, formatMoney, formatTime } from "../format.ts";
import { loadCharacters, NO_DATA, selectCharacter, type Character } from "../game/characters.ts";
import type { LuaValue } from "../game/savedvariables.ts";
import { bonusKey } from "../pricing.ts";
import { questie, type Questie } from "../questie/db.ts";
import { questFinisher } from "./knowledge.ts";

export const NO_BANK = "No bank snapshot yet: open the bank in game, then /reload.";
const SLOT_NAMES: Record<number, string> = {
  1: "Head", 2: "Neck", 3: "Shoulder", 4: "Shirt", 5: "Chest", 6: "Waist", 7: "Legs", 8: "Feet", 9: "Wrist", 10: "Hands",
  11: "Finger", 12: "Finger", 13: "Trinket", 14: "Trinket", 15: "Back", 16: "Main hand", 17: "Off hand", 18: "Ranged", 19: "Tabard",
};

type Fields = { [key: string]: LuaValue | undefined };
export type Position = { id: number; bkey: string; name: string; link?: string; count: number; bound?: boolean; sell?: number };

const nowS = () => Date.now() / 1000;
const list = (value: LuaValue | undefined): Fields[] => (Array.isArray(value) ? (value as Fields[]) : []);
const section = (value: LuaValue | undefined): Fields => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const num = (value: LuaValue | undefined) => (typeof value === "number" ? value : undefined);
const str = (value: LuaValue | undefined) => (typeof value === "string" ? value : undefined);

export function snapshotLine(takenAt: number): string {
  return `Snapshot: ${formatTime(takenAt)} (${formatAge(nowS() - takenAt)}), from the last /reload or logout.`;
}

export function linkName(link: string | undefined, id: number): string {
  return (link && /\|h\[(.*?)\]\|h/.exec(link)?.[1]) || `item ${id}`;
}

export function groupItems(items: LuaValue | undefined): Position[] {
  const groups = new Map<string, Position>();
  for (const item of list(items)) {
    const id = num(item.id);
    if (id === undefined) continue;
    const link = str(item.link);
    const bkey = link === undefined ? "" : bonusKey(link);
    const bound = item.bound === true;
    const key = `${id}:${bkey}:${bound}`;
    const group = groups.get(key);
    if (group) {
      group.count += num(item.count) ?? 1;
      group.sell ??= num(item.sell);
    }
    else groups.set(key, { id, bkey, name: linkName(link, id), link, count: num(item.count) ?? 1, bound, sell: num(item.sell) });
  }
  return [...groups.values()];
}

export function bankItems(character: Character): LuaValue | undefined {
  return section(character.db.bank).items;
}

function describeCharacterLine(c: Character): string {
  const b = section(c.db.basics);
  const who = [b.race, b.class].filter((v) => typeof v === "string").join(" ");
  const age = c.db.taken_at === undefined ? "no snapshot time" : `snapshot ${formatTime(c.db.taken_at)} (${formatAge(nowS() - c.db.taken_at)})`;
  return `- ${c.name}: level ${b.level ?? "?"} ${who}, ${b.faction ?? "?"}, realm ${b.realm || "?"}; ${age}`;
}

export async function listCharactersText(): Promise<string> {
  const { characters, warnings } = await loadCharacters();
  if (characters.length === 0 && warnings.length === 0) throw new Error(NO_DATA);
  return [...characters.map(describeCharacterLine), ...warnings.map((w) => `- Warning: ${w}`)].join("\n");
}

export function characterText(c: Character): string {
  const b = section(c.db.basics);
  const professions = list(c.db.professions).map((p) => `${p.name} ${p.rank}/${p.max_rank}`);
  const gear = list(c.db.gear).map((g) => {
    const id = num(g.id) ?? 0;
    const slot = SLOT_NAMES[num(g.slot) ?? 0] ?? `slot ${g.slot}`;
    return `- ${slot}: ${linkName(str(g.link), id)} [${id}]${g.ilvl === undefined ? "" : `, ilvl ${g.ilvl}`}`;
  });
  return [
    snapshotLine(c.db.taken_at ?? 0),
    `## ${c.name}: level ${b.level ?? "?"} ${b.race ?? ""} ${b.class ?? ""} (${b.faction ?? "?"}, realm ${b.realm || "?"})`,
    `- XP: ${b.xp ?? "?"} / ${b.xp_max ?? "?"}, rested XP: ${b.rested_xp ?? 0}`,
    `- Gold: ${b.money === undefined ? "?" : formatMoney(num(b.money) ?? 0)}`,
    `- Professions: ${professions.join(", ") || "none"}`,
    "### Gear",
    ...(gear.length ? gear : ["- none"]),
  ].join("\n");
}

function positionLines(positions: Position[]): string[] {
  return positions.map((p) => `- ${p.name} [${p.id}] x${p.count}${p.bound ? " (bound)" : ""}`);
}

export function inventoryText(c: Character, where: "bags" | "bank" | "all"): string {
  const out = [snapshotLine(c.db.taken_at ?? 0)];
  if (where !== "bank") out.push("### Bags", ...positionLines(groupItems(c.db.bags)));
  if (where !== "bags") {
    const bank = section(c.db.bank);
    const takenAt = num(bank.taken_at);
    if (takenAt === undefined) out.push(...(where === "all" ? ["### Bank"] : []), NO_BANK);
    else out.push(`### Bank (snapshot ${formatTime(takenAt)}, ${formatAge(nowS() - takenAt)})`, ...positionLines(groupItems(bank.items)));
  }
  return out.join("\n");
}

function objectiveText(o: Fields): string {
  const text = (str(o.text) ?? "").replace(/\s+/g, " ").trim();
  const count = `${o.have ?? "?"}/${o.need ?? "?"}`;
  return text.includes(count) ? text : `${count} ${text}`.trim();
}

export function questLogText(c: Character, db: Questie | undefined, dbError?: string): string {
  const quests = list(c.db.quests).map((q) => {
    const id = num(q.id);
    const finisher = db && id !== undefined ? questFinisher(db, id) : undefined;
    const turnIn = finisher ? ` — turn in: ${finisher.name}${finisher.zone ? ` (${finisher.zone})` : ""}` : "";
    const line = `[${q.id}] ${q.title} (${q.level ?? "?"}) ${q.complete === true ? "complete" : "in progress"}${turnIn}`;
    return [line, ...list(q.objectives).map((o) => `  - ${objectiveText(o)}`)].join("\n");
  });
  return [snapshotLine(c.db.taken_at ?? 0), ...(quests.length ? quests : ["No quests in the log."]), ...(dbError ? [dbError] : [])].join("\n");
}

async function selected(query?: string): Promise<Character> {
  return selectCharacter((await loadCharacters()).characters, query);
}

const character = z.string().optional().describe("Full name or its first part; default: the latest snapshot");
const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

export function registerCharacterTools(server: McpServer) {
  server.registerTool(
    "list_characters",
    { description: "Characters with a WowMcp snapshot: name, level, race, class, faction, realm, snapshot age.", inputSchema: {} },
    async () => text(await listCharactersText()),
  );
  server.registerTool(
    "get_character",
    {
      description: "Character from the last /reload or logout: level, XP, rested XP, gold, professions, equipped gear with item levels.",
      inputSchema: { character },
    },
    async ({ character }) => text(characterText(await selected(character))),
  );
  server.registerTool(
    "get_inventory",
    {
      description: "Bag and bank contents from the last /reload or logout, summed per item: name, count, bound.",
      inputSchema: { character, where: z.enum(["bags", "bank", "all"]).default("all") },
    },
    async ({ character, where }) => text(inventoryText(await selected(character), where)),
  );
  server.registerTool(
    "get_quest_log",
    {
      description: "Quest log from the last /reload or logout: id, title, level, status, objectives, and the NPC (with zone) who takes the quest.",
      inputSchema: { character },
    },
    async ({ character }) => {
      const c = await selected(character);
      let db: Questie | undefined;
      let dbError: string | undefined;
      try {
        db = await questie();
      } catch (e) {
        dbError = e instanceof Error ? e.message : String(e);
      }
      return text(questLogText(c, db, dbError));
    },
  );
}
