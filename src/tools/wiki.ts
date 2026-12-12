import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { searchWiki, wikiPage } from "../wiki/client.ts";

const DEFAULT_SEARCH_LIMIT = 5;
const MAX_SEARCH_LIMIT = 20;
const DEFAULT_MAX_CHARS = 4000;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#039;": "'" };

function plainSnippet(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#039);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim();
}

export async function searchText(text: string, limit: number): Promise<string> {
  const results = await searchWiki(text, limit);
  if (results.length === 0) return `No warcraft.wiki.gg pages matching "${text}".`;
  return results.map((r) => `- **${r.title}**: ${plainSnippet(r.snippet)}`).join("\n");
}

export async function pageText(title: string, maxChars: number, offset: number): Promise<string> {
  const page = await wikiPage(title);
  if (!page) return `No warcraft.wiki.gg page titled "${title}".`;
  const length = page.text.length;
  if (offset >= length) return `## ${page.title}\n\nOffset ${offset} is past the end of the page (${length} characters).`;
  const end = Math.min(offset + maxChars, length);
  const rest = length - end;
  const footer = rest > 0 ? `(${rest} more characters; continue with offset ${end}.)` : "(End of page.)";
  return `## ${page.title}\n\n${page.text.slice(offset, end)}\n\n${footer}`;
}

export function registerWikiTools(server: McpServer) {
  server.registerTool(
    "search_wiki",
    {
      description: "Search warcraft.wiki.gg: page titles and snippets. The wiki describes retail and Classic, not Forever.",
      inputSchema: {
        query: z.string().min(1),
        limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).default(DEFAULT_SEARCH_LIMIT),
      },
    },
    async ({ query, limit }) => ({ content: [{ type: "text", text: await searchText(query, limit) }] }),
  );
  server.registerTool(
    "get_wiki_page",
    {
      description: "Plain text of a warcraft.wiki.gg page (no infoboxes or tables), from offset, with the remaining length.",
      inputSchema: {
        title: z.string().min(1),
        max_chars: z.number().int().min(1).default(DEFAULT_MAX_CHARS),
        offset: z.number().int().min(0).default(0),
      },
    },
    async ({ title, max_chars, offset }) => ({ content: [{ type: "text", text: await pageText(title, max_chars, offset) }] }),
  );
}
