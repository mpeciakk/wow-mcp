import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gameDir } from "../game/files.ts";
import { decodeCbor, type CborValue } from "./cbor.ts";

export type Entity = "Quest" | "Npc" | "Item" | "Object";
export type Row = { [key: string]: CborValue };

const CONTRACT_VERSION = 5;
const MIN_SUPPORTED = /^config\.minSupportedContract = (\d+)/m;
const QUESTIE_DIR = "Interface/AddOns/QuestieDB";
const NAME_FIELD = 1;
const CHUNKED = /^~(\d+)~$/;
const ROW_KEY = /^X-(Quest|Npc|Item|Object)-(\d+)-S$/;
const ZONE_LINE = /^\s*([A-Z][A-Z0-9_]*) = (-?\d+),/gm;

export type Questie = {
  row(entity: Entity, id: number): Row | undefined;
  field(entity: Entity, id: number, index: number): CborValue | undefined;
  name(entity: Entity, id: number): string | undefined;
  search(entity: Entity, query: string, limit: number): number[];
  zoneName(id: number): string;
};

function zoneLabel(symbol: string): string {
  return symbol
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function parseZones(source: string): Map<number, string> {
  const zones = new Map<number, string>();
  for (const [, symbol, id] of source.matchAll(ZONE_LINE)) {
    if (!zones.has(Number(id))) zones.set(Number(id), zoneLabel(symbol));
  }
  return zones;
}

function checkContract(contract: string | undefined, configSource: string) {
  const version = Number(contract);
  if (!(version >= CONTRACT_VERSION)) {
    throw new Error(`QuestieDB contract ${contract ?? "none"} is not supported (expected ${CONTRACT_VERSION} or newer).`);
  }
  if (version === CONTRACT_VERSION) return;
  const oldest = MIN_SUPPORTED.exec(configSource)?.[1];
  if (oldest === undefined || Number(oldest) > CONTRACT_VERSION) {
    throw new Error(`QuestieDB contract ${contract} no longer supports contract ${CONTRACT_VERSION} (oldest supported: ${oldest ?? "unknown"}).`);
  }
}

export function openQuestie(toc: string, zonesSource: string, configSource = ""): Questie {
  const stored = new Map<string, string>();
  for (const line of toc.split(/\r?\n/)) {
    const colon = line.indexOf(": ");
    if (line.startsWith("## X-") && colon > 0) stored.set(line.slice(3, colon), line.slice(colon + 2));
  }
  checkContract(stored.get("X-Contract-Version"), configSource);

  function value(key: string): CborValue | undefined {
    let text = stored.get(key);
    if (text === undefined) return undefined;
    const chunks = CHUNKED.exec(text);
    if (chunks) {
      const parts = Array.from({ length: Number(chunks[1]) }, (_, i) => stored.get(`${key}-${i + 1}`));
      if (parts.includes(undefined)) throw new Error(`QuestieDB key ${key} is missing a part`);
      text = parts.join("");
    }
    return decodeCbor(Buffer.from(text, "base64"));
  }

  const rows: Record<Entity, Map<number, Row>> = { Quest: new Map(), Npc: new Map(), Item: new Map(), Object: new Map() };
  for (const key of stored.keys()) {
    const match = ROW_KEY.exec(key);
    if (match) rows[match[1] as Entity].set(Number(match[2]), value(key) as Row);
  }
  const ascending: Record<Entity, number[]> = {
    Quest: [...rows.Quest.keys()].sort((a, b) => a - b),
    Npc: [...rows.Npc.keys()].sort((a, b) => a - b),
    Item: [...rows.Item.keys()].sort((a, b) => a - b),
    Object: [...rows.Object.keys()].sort((a, b) => a - b),
  };
  const zones = parseZones(zonesSource);

  const row = (entity: Entity, id: number) => rows[entity].get(id);
  const name = (entity: Entity, id: number) => {
    const n = row(entity, id)?.[NAME_FIELD];
    return typeof n === "string" ? n : undefined;
  };

  return {
    row,
    name,
    field(entity, id, index) {
      const r = row(entity, id);
      if (!r) return undefined;
      if (index in r) return r[index];
      const mask = typeof r.p === "number" ? r.p : 0;
      if (Math.floor(mask / 2 ** (index - 1)) % 2 !== 1) return undefined;
      return value(`X-${entity}-${id}-${index}`);
    },
    search(entity, query, limit) {
      const q = query.trim().toLowerCase();
      if (/^\d+$/.test(q)) return rows[entity].has(Number(q)) ? [Number(q)] : [];
      const exact = ascending[entity].filter((id) => name(entity, id)?.toLowerCase() === q);
      const partial = ascending[entity].filter((id) => {
        const n = name(entity, id)?.toLowerCase();
        return n !== undefined && n !== q && n.includes(q);
      });
      return [...exact, ...partial].slice(0, limit);
    },
    zoneName(id) {
      return zones.get(id) ?? `zone ${id}`;
    },
  };
}

let loading: Promise<Questie> | undefined;

export function questie(): Promise<Questie> {
  loading ??= (async () => {
    const dir = join(await gameDir(), QUESTIE_DIR);
    const tocPath = join(dir, "QuestieDB_Forever.toc");
    const toc = await readFile(tocPath, "utf8").catch(() => {
      throw new Error(`QuestieDB not found: ${tocPath}.`);
    });
    const config = await readFile(join(dir, "src/config.lua"), "utf8").catch(() => "");
    return openQuestie(toc, await readFile(join(dir, "src/corrections/enum/zones.lua"), "utf8"), config);
  })().catch((e) => {
    loading = undefined;
    throw e;
  });
  return loading;
}
