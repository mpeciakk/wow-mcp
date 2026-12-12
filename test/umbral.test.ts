import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cacheDir, umbral } from "../src/umbral/client.ts";
import { formatTime } from "../src/format.ts";

const items = JSON.parse(readFileSync(new URL("fixtures/umbral/items.json", import.meta.url), "utf8"));
const TS = items.ts;
let calls: { url: string; headers: Record<string, string> }[];
let reply: () => Response;
const now = (s: number) => mock.timers.setTime(s * 1000);
const itemsFile = () => join(cacheDir(), "items_region_eu_set_B_faction_alliance.json");

beforeEach(() => {
  process.env.XDG_CACHE_HOME = mkdtempSync(join(tmpdir(), "wow-mcp-cache-"));
  calls = [];
  reply = () => Response.json(items);
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> });
    return reply();
  });
  mock.timers.enable({ apis: ["Date"], now: (TS + 60) * 1000 });
});

afterEach(() => {
  mock.restoreAll();
  mock.timers.reset();
});

test("/items is not fetched again within 3600 s of the house ts", async () => {
  await umbral.items("eu", "B", "alliance");
  now(TS + 3599);
  const second = await umbral.items("eu", "B", "alliance");
  assert.equal(calls.length, 1);
  assert.equal(second.body.house, 111);
  assert.equal(calls[0].url, "https://umbralmarket.com/api/forever/v1/items?region=eu&set=B&faction=alliance");
  assert.equal(calls[0].headers["User-Agent"], "wow-mcp/1.0.0");
  const entry = JSON.parse(readFileSync(itemsFile(), "utf8"));
  assert.equal(entry.fetchedAt, TS + 60);
  assert.deepEqual(readdirSync(cacheDir()), ["items_region_eu_set_B_faction_alliance.json"]);
});

test("concurrent calls for one URL share one request", async () => {
  const [a, b] = await Promise.all([umbral.items("eu", "B", "alliance"), umbral.items("eu", "B", "alliance")]);
  assert.equal(calls.length, 1);
  assert.deepEqual(a, b);
});

test("unchanged ts: next attempt not before 600 s after the last fetch", async () => {
  now(TS + 3700);
  await umbral.items("eu", "B", "alliance");
  now(TS + 3700 + 599);
  await umbral.items("eu", "B", "alliance");
  assert.equal(calls.length, 1);
  now(TS + 3700 + 600);
  await umbral.items("eu", "B", "alliance");
  assert.equal(calls.length, 2);
});

test("HTTP error with a cache: cached result plus the line from spec 3.4, no retry", async () => {
  await umbral.items("eu", "B", "alliance");
  now(TS + 7200);
  reply = () => new Response("slow down", { status: 429 });
  const result = await umbral.items("eu", "B", "alliance");
  assert.equal(calls.length, 2);
  assert.equal(result.body.house, 111);
  assert.equal(result.note, `Prices from cache, fetched ${formatTime(TS + 60)}; Umbral Market returned HTTP 429.`);
});

test("HTTP error or network failure without a cache is the error from spec 3.4", async () => {
  reply = () => new Response("", { status: 503 });
  await assert.rejects(umbral.items("eu", "B", "alliance"), { message: "Umbral Market unavailable (HTTP 503) and no cached prices." });
  reply = () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(umbral.houses("eu"), { message: "Umbral Market unavailable (network error) and no cached prices." });
});

test("a 200 response without the endpoint's fields keeps the cached prices", async () => {
  await umbral.items("eu", "B", "alliance");
  now(TS + 7200);
  reply = () => Response.json({ error: "maintenance" });
  const result = await umbral.items("eu", "B", "alliance");
  assert.equal(result.body.rows.length, items.rows.length);
  assert.equal(result.note, `Prices from cache, fetched ${formatTime(TS + 60)}; Umbral Market returned invalid response.`);
  assert.equal(JSON.parse(readFileSync(itemsFile(), "utf8")).body.rows.length, items.rows.length);
});

test("an unknown profession (HTTP 400) is no recipes, not an outage", async () => {
  reply = () => Response.json({ error: "unknown profession: one of alchemy" }, { status: 400 });
  assert.deepEqual((await umbral.recipes("foo")).body, { recipes: [] });
});

test("a cache file that does not parse counts as no cache", async () => {
  await umbral.items("eu", "B", "alliance");
  writeFileSync(itemsFile(), "{ broken");
  await umbral.items("eu", "B", "alliance");
  assert.equal(calls.length, 2);
  assert.ok(existsSync(itemsFile()));
});

test("history lives 3600 s and recipes 24 h from the fetch", async () => {
  reply = () => Response.json({ fields: [], points: [], res: "1h" });
  await umbral.history(12360, "eu", 111, "7d");
  now(TS + 60 + 3599);
  await umbral.history(12360, "eu", 111, "7d");
  assert.equal(calls.length, 1);
  now(TS + 60 + 3600);
  await umbral.history(12360, "eu", 111, "7d");
  assert.equal(calls.length, 2);
  reply = () => Response.json({ recipes: [] });
  await umbral.recipes("alchemy");
  now(TS + 60 + 3600 + 86_399);
  await umbral.recipes("alchemy");
  assert.equal(calls.length, 3);
});
