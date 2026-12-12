import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { formatTime } from "../format.ts";
import { fetchJson } from "../http.ts";

const BASE_URL = "https://umbralmarket.com/api/forever/v1";
const HOUR_S = 3600;
const DAY_S = 86_400;
const MIN_REFETCH_S = 600;

export type Cached<T> = { body: T; note?: string };
type Entry = { url: string; fetchedAt: number; body: unknown };
type Expiry = (body: any, fetchedAt: number) => number;
type Valid = (body: any) => boolean;
const INVALID = "invalid response";
const UNKNOWN_PROFESSION = "HTTP 400";

export type Houses = { sets: { set: string; label: string; houses: Record<string, number> }[]; updated: number };
export type Items = { house: number; ts: number; fields: string[]; rows: unknown[][] };
export type History = { fields: string[]; points: number[][]; res: string };
export type Recipes = {
  recipes: { name: string; product: number | null; qty: number | null; reagents: [number, number][]; skill: number | null; yellow: number; grey: number }[];
};

const nowS = () => Math.floor(Date.now() / 1000);
const publishedExpiry = (published: number, fetchedAt: number) => Math.max(published + HOUR_S, fetchedAt + MIN_REFETCH_S);

export function cacheDir(): string {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "wow-mcp", "umbral");
}

function cachePath(url: string): string {
  return join(cacheDir(), url.slice(BASE_URL.length + 1).replace(/[^A-Za-z0-9]+/g, "_") + ".json");
}

async function readEntry(path: string): Promise<Entry | undefined> {
  try {
    const entry = JSON.parse(await readFile(path, "utf8"));
    return typeof entry?.fetchedAt === "number" && entry.body !== undefined ? entry : undefined;
  } catch {
    return undefined;
  }
}

async function writeEntry(path: string, entry: Entry) {
  await mkdir(cacheDir(), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(entry));
  await rename(temporary, path);
}

const inFlight = new Map<string, Promise<Cached<unknown>>>();

function get<T>(path: string, expiry: Expiry, valid: Valid): Promise<Cached<T>> {
  const url = `${BASE_URL}/${path}`;
  let request = inFlight.get(url);
  if (!request) {
    request = load(url, expiry, valid).finally(() => inFlight.delete(url));
    inFlight.set(url, request);
  }
  return request as Promise<Cached<T>>;
}

async function load(url: string, expiry: Expiry, valid: Valid): Promise<Cached<unknown>> {
  const file = cachePath(url);
  const cached = await readEntry(file);
  if (cached && nowS() < expiry(cached.body, cached.fetchedAt)) return { body: cached.body };
  const result = await fetchJson(url);
  if ("body" in result && valid(result.body)) {
    await writeEntry(file, { url, fetchedAt: nowS(), body: result.body });
    return { body: result.body };
  }
  const status = "status" in result ? result.status : INVALID;
  if (!cached) throw Object.assign(new Error(`Umbral Market unavailable (${status}) and no cached prices.`), { status });
  return {
    body: cached.body,
    note: `Prices from cache, fetched ${formatTime(cached.fetchedAt)}; Umbral Market returned ${status}.`,
  };
}

const isArray = Array.isArray;

export const umbral = {
  houses: (region: string) =>
    get<Houses>(`houses?region=${region}`, (body, at) => publishedExpiry(body.updated, at), (body) => isArray(body?.sets) && typeof body.updated === "number"),
  items: (region: string, set: string, faction: string) =>
    get<Items>(
      `items?region=${region}&set=${set}&faction=${faction}`,
      (body, at) => publishedExpiry(body.ts, at),
      (body) => isArray(body?.fields) && isArray(body.rows) && typeof body.ts === "number",
    ),
  history: (id: number, region: string, house: number, period: string) =>
    get<History>(`history/${id}?region=${region}&house=${house}&period=${period}`, (_, at) => at + HOUR_S, (body) => isArray(body?.fields) && isArray(body.points)),
  recipes: (profession: string) =>
    get<Recipes>(`recipes?profession=${encodeURIComponent(profession)}`, (_, at) => at + DAY_S, (body) => isArray(body?.recipes)).catch(
      (e): Cached<Recipes> => {
        if (e.status === UNKNOWN_PROFESSION) return { body: { recipes: [] } };
        throw e;
      },
    ),
};
