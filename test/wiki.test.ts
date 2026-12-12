import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { pageText, searchText } from "../src/tools/wiki.ts";

let urls: URL[];
let reply: () => Response;

beforeEach(() => {
  urls = [];
  mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(new URL(url));
    return reply();
  });
});

afterEach(() => mock.restoreAll());

const SNIPPET = '&quot;<span class="searchmatch">Arcanite</span>&quot; redirects here. Transmute: Philosopher&#039;s Stone';
const PAGE = "An Arcanite Bar is a rare metal used in many level 60 recipes.";

test("search_wiki queries list=search and returns titles with plain-text snippets", async () => {
  reply = () => Response.json({ query: { search: [{ title: "Arcanite Bar", snippet: SNIPPET }] } });
  const text = await searchText("arcanite bar", 5);
  const params = Object.fromEntries(urls[0].searchParams);
  assert.equal(urls[0].origin + urls[0].pathname, "https://warcraft.wiki.gg/api.php");
  assert.deepEqual(params, { action: "query", format: "json", formatversion: "2", list: "search", srsearch: "arcanite bar", srlimit: "5" });
  assert.equal(text, `- **Arcanite Bar**: "Arcanite" redirects here. Transmute: Philosopher's Stone`);
});

test("get_wiki_page returns max_chars from offset and says how much is left", async () => {
  reply = () => Response.json({ query: { pages: [{ title: "Arcanite Bar", extract: PAGE }] } });
  const first = await pageText("arcanite bar", 20, 0);
  assert.equal(urls[0].searchParams.get("prop"), "extracts");
  assert.equal(urls[0].searchParams.get("explaintext"), "1");
  assert.equal(first, `## Arcanite Bar\n\n${PAGE.slice(0, 20)}\n\n(${PAGE.length - 20} more characters; continue with offset 20.)`);
  assert.equal(await pageText("arcanite bar", 4000, 20), `## Arcanite Bar\n\n${PAGE.slice(20)}\n\n(End of page.)`);
});

test("get_wiki_page for a missing page is one sentence", async () => {
  reply = () => Response.json({ query: { pages: [{ title: "Nope", missing: true }] } });
  assert.equal(await pageText("Nope", 4000, 0), 'No warcraft.wiki.gg page titled "Nope".');
});

test("wiki not answering is the error from spec 3.4", async () => {
  reply = () => new Response("", { status: 503 });
  await assert.rejects(searchText("x", 5), { message: "warcraft.wiki.gg unavailable (HTTP 503)." });
  reply = () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(pageText("x", 4000, 0), { message: "warcraft.wiki.gg unavailable (network error)." });
});
