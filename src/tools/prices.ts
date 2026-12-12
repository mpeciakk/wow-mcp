import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { formatMoney, formatTime } from "../format.ts";
import { loadCharacters, selectCharacter } from "../game/characters.ts";
import { bankItems, groupItems, NO_BANK, snapshotLine, type Position } from "./character.ts";
import { region } from "../game/files.ts";
import { ATTRIBUTION, craftProfits, describePrice, findHouse, itemLink, itemName, noItemText, positionValue, priceRows, resolveItem, rowFor, type PriceRow } from "../pricing.ts";
import { questie, type Questie } from "../questie/db.ts";
import { umbral } from "../umbral/client.ts";

const MAX_ITEMS = 50;
const DEFAULT_CRAFT_LIMIT = 20;
const DEFAULT_VALUE_LIMIT = 20;
const character = z.string().optional().describe("Character whose realm and faction pick the auction house; default: the latest snapshot");

export async function market(characterQuery?: string) {
  const { dir, characters } = await loadCharacters();
  const selected = selectCharacter(characters, characterQuery);
  const basics = selected.db.basics ?? {};
  const reg = await region(dir);
  const houses = await umbral.houses(reg);
  const house = findHouse(houses.body, String(basics.realm ?? ""), String(basics.faction));
  const items = await umbral.items(reg, house.set, house.faction);
  return {
    character: selected,
    region: reg,
    house,
    byId: priceRows(items.body),
    header: `Auction house: ${house.label} ${house.faction} (house ${house.house}), scan ${formatTime(items.body.ts)}.`,
    notes: [houses.note, items.note].filter((note): note is string => note !== undefined),
  };
}

export function inventoryValueLines(positions: Position[], byId: Map<number, PriceRow[]>, limit: number, bankMissing: boolean): string[] {
  const valued = positions.map((p) => ({ p, ...positionValue(p.count, p.bound, p.sell, rowFor(byId, p.id, p.link)?.mkt) }));
  const sum = (key: "ah" | "vendor") => valued.reduce((total, v) => total + (v[key] ?? 0), 0);
  const noAuction = valued.filter((v) => v.ah === undefined && !v.p.bound).length;
  const noVendor = valued.filter((v) => v.vendor === undefined).length;
  const top = valued
    .filter((v) => v.ah !== undefined || v.vendor !== undefined)
    .sort((a, b) => (b.ah ?? 0) - (a.ah ?? 0) || (b.vendor ?? 0) - (a.vendor ?? 0))
    .slice(0, limit)
    .map(({ p, ah, vendor }) => `- ${itemLink(p.name, p.id)} x${p.count}: AH ${ah === undefined ? (p.bound ? "bound" : "no price") : formatMoney(ah)}, vendor ${vendor === undefined ? "no price" : formatMoney(vendor)}`);
  return [
    `Auction house value: ${formatMoney(sum("ah"))}`,
    `Vendor value: ${formatMoney(sum("vendor"))}`,
    `Positions without an auction price: ${noAuction}; without a vendor price: ${noVendor}.`,
    ...(bankMissing ? [NO_BANK] : []),
    `Most valuable ${top.length}:`,
    ...top,
  ];
}

export const priceFooter = (notes: string[]) => [...notes, ATTRIBUTION].join("\n");

export function exactItemIds(db: Questie, query: string): number[] {
  const q = query.trim().toLowerCase();
  return db.search("Item", q, Infinity).filter((id) => db.name("Item", id)?.toLowerCase() === q);
}

async function questieNames() {
  const db = await questie().catch(() => undefined);
  return {
    exact: (q: string) => (db ? exactItemIds(db, q) : []),
    name: (id: number) => db?.name("Item", id),
  };
}

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

export function registerPriceTools(server: McpServer) {
  server.registerTool(
    "price_check",
    {
      description: "Auction house prices (minp, mkt, med, qty, 24h change, sold per day) of items, by name or id, in the character's auction house.",
      inputSchema: { items: z.array(z.string().min(1)).min(1).max(MAX_ITEMS), character },
    },
    async ({ items, character }) => {
      const m = await market(character);
      const names = await questieNames();
      const lines = items.map((query) => {
        const ids = resolveItem(query, m.byId, names.exact);
        if (ids.length === 0) return `- ${noItemText(query, m.byId)}`;
        return ids.map((id) => describePrice(m.byId, id, itemName(m.byId, id, names.name(id)))).join("\n");
      });
      return text([m.header, ...lines, priceFooter(m.notes)].join("\n"));
    },
  );

  server.registerTool(
    "price_history",
    {
      description: "Price history of one item in the character's auction house: points (time, minp, mkt, qty) and min, max, average mkt.",
      inputSchema: { item: z.string().min(1), period: z.enum(["24h", "7d", "30d", "all"]).default("7d"), character },
    },
    async ({ item, period, character }) => {
      const m = await market(character);
      const names = await questieNames();
      const ids = resolveItem(item, m.byId, names.exact);
      if (ids.length === 0) throw new Error(noItemText(item, m.byId));
      const blocks: string[] = [];
      const notes = [...m.notes];
      for (const id of ids) {
        const history = await umbral.history(id, m.region, m.house.house, period);
        if (history.note) notes.push(history.note);
        const column = (name: string) => history.body.fields.indexOf(name);
        const points = history.body.points;
        const mkts = points.map((p) => p[column("mkt")]);
        const rows = points.map((p) => `${formatTime(p[column("ts")])} | ${formatMoney(p[column("minp")])} | ${formatMoney(p[column("mkt")])} | ${p[column("qty")]}`);
        const summary = mkts.length
          ? `mkt min ${formatMoney(Math.min(...mkts))}, max ${formatMoney(Math.max(...mkts))}, average ${formatMoney(mkts.reduce((a, b) => a + b, 0) / mkts.length)}`
          : "no points in this period";
        blocks.push([`${itemLink(itemName(m.byId, id, names.name(id)), id)}, ${period}, ${history.body.res} points (time | minp | mkt | qty):`, ...rows, summary].join("\n"));
      }
      return text([m.header, ...blocks, priceFooter(notes)].join("\n\n"));
    },
  );

  server.registerTool(
    "inventory_value",
    {
      description: "Value of the character's bags (and bank) at auction house prices (mkt, no AH cut; bound items excluded) and at a vendor, with the most valuable positions.",
      inputSchema: { character, include_bank: z.boolean().default(true), limit: z.number().int().min(1).default(DEFAULT_VALUE_LIMIT) },
    },
    async ({ character, include_bank, limit }) => {
      const m = await market(character);
      const db = m.character.db;
      const items = [...groupItems(db.bags), ...(include_bank ? groupItems(bankItems(m.character)) : [])];
      return text([snapshotLine(db.taken_at ?? 0), m.header, ...inventoryValueLines(items, m.byId, limit, include_bank && db.bank === undefined), priceFooter(m.notes)].join("\n"));
    },
  );

  server.registerTool(
    "craft_profit",
    {
      description: "Recipes of a profession (key from Umbral Market, e.g. alchemy) by profit at the character's auction house: product, qty, reagent cost, product value, profit, skill/yellow/grey. All recipes of the profession, known or not.",
      inputSchema: { profession: z.string().min(1), limit: z.number().int().min(1).default(DEFAULT_CRAFT_LIMIT), character },
    },
    async ({ profession, limit, character }) => {
      const m = await market(character);
      const names = await questieNames();
      const recipes = await umbral.recipes(profession.toLowerCase());
      const notes = [...m.notes, ...(recipes.note ? [recipes.note] : [])];
      if (recipes.body.recipes.length === 0) return text(`No recipes for profession "${profession}".`);
      const results = craftProfits(recipes.body.recipes, m.byId, (id) => itemName(m.byId, id, names.name(id))).slice(0, limit);
      const lines = results.map((r) =>
        r.profit === undefined
          ? `- ${itemLink(r.name, r.product)} x${r.qty}: missing price: ${r.missing.join(", ")}; skill ${r.skill}`
          : `- ${itemLink(r.name, r.product)} x${r.qty}: reagents ${formatMoney(r.cost!)}, value ${formatMoney(r.value!)}, profit ${formatMoney(r.profit)}; skill ${r.skill}`,
      );
      return text([m.header, ...lines, priceFooter(notes)].join("\n"));
    },
  );
}
