import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { formatTime } from "../format.ts";
import { USER_AGENT } from "../version.ts";

const BASE_URL = "https://umbralmarket.com/api/forever/v1";
const TIMEOUT_MS = 15_000;
const HOUR_S = 3600;
const DAY_S = 86_400;
const MIN_REFETCH_S = 600;

export type Cached<T> = { body: T; note?: string };
type Entry = { url: string; fetchedAt: number; body: unknown };
type Expiry = (body: any, fetchedAt: number) => number;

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

async function download(url: string): Promise<{ body: unknown } | { status: string }> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "gzip" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { status: `HTTP ${response.status}` };
    return { body: await response.json() };
  } catch (e) {
    return { status: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error" };
  }
}

const inFlight = new Map<string, Promise<Cached<unknown>>>();

function get<T>(path: string, expiry: Expiry): Promise<Cached<T>> {
  const url = `${BASE_URL}/${path}`;
  let request = inFlight.get(url);
  if (!request) {
    request = load(url, expiry).finally(() => inFlight.delete(url));
    inFlight.set(url, request);
  }
  return request as Promise<Cached<T>>;
}

async function load(url: string, expiry: Expiry): Promise<Cached<unknown>> {
  const file = cachePath(url);
  const cached = await readEntry(file);
  if (cached && nowS() < expiry(cached.body, cached.fetchedAt)) return { body: cached.body };
  const result = await download(url);
  if ("body" in result) {
    await writeEntry(file, { url, fetchedAt: nowS(), body: result.body });
    return { body: result.body };
  }
  if (!cached) throw new Error(`Umbral Market unavailable (${result.status}) and no cached prices.`);
  return {
    body: cached.body,
    note: `Prices from cache, fetched ${formatTime(cached.fetchedAt)}; Umbral Market returned ${result.status}.`,
  };
}

export const umbral = {
  houses: (region: string) => get<Houses>(`houses?region=${region}`, (body, at) => publishedExpiry(body.updated, at)),
  items: (region: string, set: string, faction: string) =>
    get<Items>(`items?region=${region}&set=${set}&faction=${faction}`, (body, at) => publishedExpiry(body.ts, at)),
  history: (id: number, region: string, house: number, period: string) =>
    get<History>(`history/${id}?region=${region}&house=${house}&period=${period}`, (_, at) => at + HOUR_S),
  recipes: (profession: string) => get<Recipes>(`recipes?profession=${encodeURIComponent(profession)}`, (_, at) => at + DAY_S),
};
