import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { CborValue } from "../questie/cbor.ts";
import { describePrice, itemName } from "../pricing.ts";
import { questie, type Entity, type Questie } from "../questie/db.ts";
import { market, priceFooter } from "./prices.ts";

const QUEST = { startedBy: 2, finishedBy: 3, requiredLevel: 4, level: 5, objectivesText: 8, preQuestGroup: 12, preQuestSingle: 13, zoneOrSort: 17, nextQuestInChain: 22 };
const NPC = { minLevel: 4, maxLevel: 5, spawns: 7, zoneID: 9, questStarts: 10, questEnds: 11, subName: 14 };
const ITEM = { npcDrops: 2, objectDrops: 3, startQuest: 5, itemLevel: 9, requiredLevel: 10, vendors: 14, relatedQuests: 15 };
const OBJECT_ZONE = 5;
const MAX_LISTED = 10;
const MAX_SPAWNS = 3;
const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 20;

function at(value: CborValue | undefined, index: number): CborValue | undefined {
  if (Array.isArray(value)) return value[index - 1];
  if (value && typeof value === "object") return value[index];
  return undefined;
}

function ids(value: CborValue | undefined): number[] {
  if (typeof value === "number") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.values(value).filter((v): v is number => typeof v === "number");
}

function num(value: CborValue | undefined): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function ref(db: Questie, entity: Entity, id: number): string {
  const name = db.name(entity, id);
  return name === undefined ? `[${id}]` : `${name} [${id}]`;
}

function list(db: Questie, entity: Entity, idList: number[]): string {
  const shown = idList.slice(0, MAX_LISTED).map((id) => ref(db, entity, id));
  const more = idList.length - shown.length;
  return shown.join(", ") + (more > 0 ? `, +${more} more` : "");
}

function zoneOf(db: Questie, entity: "Npc" | "Object", id: number): string | undefined {
  const zone = num(db.field(entity, id, entity === "Npc" ? NPC.zoneID : OBJECT_ZONE));
  return zone === undefined ? undefined : db.zoneName(zone);
}

export function questFinisher(db: Questie, questId: number): { name: string; ref: string; zone?: string } | undefined {
  const by = db.field("Quest", questId, QUEST.finishedBy);
  for (const [position, entity] of [[1, "Npc"], [2, "Object"]] as const) {
    const id = ids(at(by, position))[0];
    if (id !== undefined) return { name: db.name(entity, id) ?? `[${id}]`, ref: ref(db, entity, id), zone: zoneOf(db, entity, id) };
  }
  return undefined;
}

function lines(title: string, items: [string, string | undefined][]): string {
  return [title, ...items.filter(([, v]) => v).map(([label, v]) => `- ${label}: ${v}`)].join("\n");
}

function levelText(level: number | undefined, required: number | undefined): string | undefined {
  const parts = [level !== undefined && `${level}`, required !== undefined && `requires ${required}`].filter(Boolean);
  return parts.length ? parts.join(", ") : undefined;
}

export function describeQuest(db: Questie, id: number): string {
  const field = (i: number) => db.field("Quest", id, i);
  const startedBy = field(QUEST.startedBy);
  const starters = (["Npc", "Object", "Item"] as const)
    .map((entity, i) => {
      const found = ids(at(startedBy, i + 1));
      return found.length ? `${entity.toLowerCase()} ${list(db, entity, found)}` : "";
    })
    .filter(Boolean)
    .join("; ");
  const finisher = questFinisher(db, id);
  const zone = num(field(QUEST.zoneOrSort));
  const objectives = field(QUEST.objectivesText);
  const next = num(field(QUEST.nextQuestInChain));
  return lines(`### [${id}] ${db.name("Quest", id)}`, [
    ["Level", levelText(num(field(QUEST.level)), num(field(QUEST.requiredLevel)))],
    ["Zone", zone === undefined ? undefined : db.zoneName(zone)],
    ["Started by", starters],
    ["Turn in", finisher && finisher.ref + (finisher.zone ? ` (${finisher.zone})` : "")],
    ["Objectives", Array.isArray(objectives) ? objectives.join(" ") : undefined],
    ["Requires all of", list(db, "Quest", ids(field(QUEST.preQuestGroup)))],
    ["Requires one of", list(db, "Quest", ids(field(QUEST.preQuestSingle)))],
    ["Next in chain", next === undefined ? undefined : list(db, "Quest", [next])],
  ]);
}

function spawnText(db: Questie, spawns: CborValue | undefined): string | undefined {
  if (!spawns || typeof spawns !== "object" || Array.isArray(spawns)) return undefined;
  const points: string[] = [];
  for (const [zone, coords] of Object.entries(spawns)) {
    for (const point of Array.isArray(coords) ? coords : []) {
      if (points.length < MAX_SPAWNS && Array.isArray(point)) points.push(`${db.zoneName(Number(zone))} ${point[0]}, ${point[1]}`);
    }
  }
  return points.join("; ") || undefined;
}

export function describeNpc(db: Questie, id: number): string {
  const field = (i: number) => db.field("Npc", id, i);
  const min = num(field(NPC.minLevel));
  const max = num(field(NPC.maxLevel));
  const subName = field(NPC.subName);
  return lines(`### [${id}] ${db.name("Npc", id)}${typeof subName === "string" ? ` <${subName}>` : ""}`, [
    ["Level", min === undefined ? undefined : min === max || max === undefined ? `${min}` : `${min}-${max}`],
    ["Zone", zoneOf(db, "Npc", id)],
    ["Spawns (x, y %)", spawnText(db, field(NPC.spawns))],
    ["Starts quests", list(db, "Quest", ids(field(NPC.questStarts)))],
    ["Ends quests", list(db, "Quest", ids(field(NPC.questEnds)))],
  ]);
}

export function describeItem(db: Questie, id: number): string {
  const field = (i: number) => db.field("Item", id, i);
  return lines(`### [${id}] ${db.name("Item", id)}`, [
    ["Item level", levelText(num(field(ITEM.itemLevel)), num(field(ITEM.requiredLevel)))],
    ["Dropped by NPCs", list(db, "Npc", ids(field(ITEM.npcDrops)))],
    ["Dropped by objects", list(db, "Object", ids(field(ITEM.objectDrops)))],
    ["Sold by", list(db, "Npc", ids(field(ITEM.vendors)))],
    ["Starts quest", list(db, "Quest", ids(field(ITEM.startQuest)))],
    ["Related quests", list(db, "Quest", ids(field(ITEM.relatedQuests)))],
  ]);
}

export function lookup(db: Questie, entity: "Quest" | "Npc" | "Item", query: string, limit: number): string {
  const found = db.search(entity, query, limit);
  if (found.length === 0) return `No ${entity === "Npc" ? "NPC" : entity.toLowerCase()} matching "${query}".`;
  const describe = { Quest: describeQuest, Npc: describeNpc, Item: describeItem }[entity];
  return found.map((id) => describe(db, id)).join("\n\n");
}

async function withPrices(db: Questie, ids: number[]): Promise<string | undefined> {
  if (ids.length === 0) return undefined;
  try {
    const m = await market();
    const blocks = ids.map((id) => `${describeItem(db, id)}\n${describePrice(m.byId, id, itemName(m.byId, id, db.name("Item", id)))}`);
    return [...blocks, priceFooter(m.notes)].join("\n\n");
  } catch (e) {
    return [...ids.map((id) => describeItem(db, id)), e instanceof Error ? e.message : String(e)].join("\n\n");
  }
}

const lookupInput = {
  query: z.string().min(1).describe("Name or id"),
  limit: z.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
};

export function registerKnowledgeTools(server: McpServer) {
  const tools = [
    ["lookup_quest", "Quest", "Quest from QuestieDB: level, zone, who starts and ends it, objectives, prerequisites, next quest in chain."],
    ["lookup_npc", "Npc", "NPC from QuestieDB: level, title, zone, up to 3 spawn points, quests started and ended."],
    ["lookup_item", "Item", "Item from QuestieDB: item level, required level, drops, vendors, related quests; auction house price from the latest character's house."],
  ] as const;
  for (const [name, entity, description] of tools) {
    server.registerTool(name, { description, inputSchema: lookupInput }, async ({ query, limit }) => {
      const db = await questie();
      const found = entity === "Item" ? await withPrices(db, db.search("Item", query, limit)) : undefined;
      return { content: [{ type: "text", text: found ?? lookup(db, entity, query, limit) }] };
    });
  }
}
