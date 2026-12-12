import { formatMoney } from "./format.ts";
import type { Houses, Items, Recipes } from "./umbral/client.ts";

export const ATTRIBUTION = "Data by Umbral Market: https://umbralmarket.com/forever";
const MAX_VARIANTS = 10;
const MAX_SUGGESTIONS = 5;
const BONUS_COUNT_FIELD = 12;

export type PriceRow = { id: number; bkey: string; sfx: string; name: string; minp: number; mkt: number; med: number; qty: number; chg24: number | null; sold_per_day: number | null };
export type House = { set: string; label: string; faction: string; house: number };

export const itemUrl = (id: number) => `https://umbralmarket.com/forever/item/${id}`;
export const itemLink = (name: string, id: number) => `[${name}](${itemUrl(id)}) [${id}]`;

export function findHouse(houses: Houses, realm: string, faction: string): House {
  const key = faction.toLowerCase();
  const set = houses.sets.find((s) => s.label.toLowerCase() === realm.toLowerCase());
  const house = set?.houses[key];
  if (!set || house === undefined) {
    throw new Error(`No auction house for realm "${realm}" (${faction}). Houses: ${houses.sets.map((s) => s.label).join(", ")}.`);
  }
  return { set: set.set, label: set.label, faction: key, house };
}

export function priceRows(items: Items): Map<number, PriceRow[]> {
  const byId = new Map<number, PriceRow[]>();
  for (const values of items.rows) {
    const row = Object.fromEntries(items.fields.map((field, i) => [field, values[i]])) as PriceRow;
    byId.set(row.id, [...(byId.get(row.id) ?? []), row]);
  }
  return byId;
}

export function bonusKey(link: string): string {
  const fields = /item:([^|]*)/.exec(link)?.[1].split(":") ?? [];
  const count = Number(fields[BONUS_COUNT_FIELD]) || 0;
  return fields.slice(BONUS_COUNT_FIELD + 1, BONUS_COUNT_FIELD + 1 + count).join(":");
}

export function rowFor(byId: Map<number, PriceRow[]>, id: number, link?: string): PriceRow | undefined {
  const bkey = link === undefined ? "" : bonusKey(link);
  return byId.get(id)?.find((row) => row.bkey === bkey);
}

function priceDetails(row: PriceRow): string {
  const parts = [`minp ${formatMoney(row.minp)}`, `mkt ${formatMoney(row.mkt)}`, `med ${formatMoney(row.med)}`, `qty ${row.qty}`];
  if (row.chg24 !== null) parts.push(`chg24 ${row.chg24 > 0 ? "+" : ""}${row.chg24}%`);
  if (row.sold_per_day !== null) parts.push(`sold/day ${row.sold_per_day}`);
  return parts.join(", ");
}

export function describePrice(byId: Map<number, PriceRow[]>, id: number, name: string): string {
  const link = itemLink(name, id);
  const plain = rowFor(byId, id);
  if (plain) return `- ${link}: ${priceDetails(plain)}`;
  const variants = [...(byId.get(id) ?? [])].sort((a, b) => b.mkt - a.mkt);
  if (variants.length === 0) return `- ${link}: no listings`;
  const shown = variants.slice(0, MAX_VARIANTS).map((row) => `  - ${row.sfx}: mkt ${formatMoney(row.mkt)}`);
  const more = variants.length - shown.length;
  return [`- ${link}: no unsuffixed listing`, ...shown, ...(more > 0 ? [`  - +${more} more`] : [])].join("\n");
}

export function itemName(byId: Map<number, PriceRow[]>, id: number, fallback?: string): string {
  return byId.get(id)?.[0]?.name ?? fallback ?? `item ${id}`;
}

export function resolveItem(query: string, byId: Map<number, PriceRow[]>, questieExact: (q: string) => number[]): number[] {
  const q = query.trim();
  if (/^\d+$/.test(q)) return [Number(q)];
  const fromQuestie = questieExact(q);
  if (fromQuestie.length) return fromQuestie;
  const lower = q.toLowerCase();
  return [...byId.keys()].filter((id) => byId.get(id)![0].name.toLowerCase() === lower).sort((a, b) => a - b);
}

export function noItemText(query: string, byId: Map<number, PriceRow[]>): string {
  const lower = query.trim().toLowerCase();
  const similar = [...new Set([...byId.values()].map((rows) => rows[0].name))].filter((n) => n.toLowerCase().includes(lower)).sort().slice(0, MAX_SUGGESTIONS);
  return `No item named "${query}".` + (similar.length ? ` Similar: ${similar.join(", ")}.` : "");
}

export function positionValue(count: number, bound: boolean | undefined, sell: number | undefined, mkt: number | undefined): { ah?: number; vendor?: number } {
  return {
    ah: bound === true || mkt === undefined ? undefined : mkt * count,
    vendor: sell === undefined ? undefined : sell * count,
  };
}

export type CraftResult = { name: string; product: number; qty: number; cost?: number; value?: number; profit?: number; missing: string[]; skill: string };

export function craftProfits(recipes: Recipes["recipes"], byId: Map<number, PriceRow[]>, nameOf: (id: number) => string): CraftResult[] {
  const results: CraftResult[] = [];
  for (const recipe of recipes) {
    if (recipe.product === null) continue;
    const qty = recipe.qty ?? 1;
    const mkt = (id: number) => rowFor(byId, id)?.mkt;
    const missing = [recipe.product, ...recipe.reagents.map(([id]) => id)].filter((id) => mkt(id) === undefined).map(nameOf);
    const skill = `${recipe.skill ?? "-"}/${recipe.yellow}/${recipe.grey}`;
    const base = { name: nameOf(recipe.product), product: recipe.product, qty, missing, skill };
    if (missing.length) {
      results.push(base);
      continue;
    }
    const cost = recipe.reagents.reduce((sum, [id, n]) => sum + mkt(id)! * n, 0);
    const value = mkt(recipe.product)! * qty;
    results.push({ ...base, cost, value, profit: value - cost });
  }
  const priced = results.filter((r) => r.profit !== undefined).sort((a, b) => b.profit! - a.profit!);
  return [...priced, ...results.filter((r) => r.profit === undefined)];
}
