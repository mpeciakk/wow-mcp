import { fetchJson } from "../http.ts";

const API_URL = "https://warcraft.wiki.gg/api.php";

type QueryResult = {
  error?: { code: string };
  query?: {
    search?: { title: string; snippet: string }[];
    pages?: { title: string; missing?: boolean; extract?: string }[];
  };
};

async function query(params: Record<string, string>): Promise<NonNullable<QueryResult["query"]>> {
  const url = `${API_URL}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`;
  const result = await fetchJson(url);
  if ("status" in result) throw new Error(`warcraft.wiki.gg unavailable (${result.status}).`);
  const body = result.body as QueryResult;
  if (body.error) throw new Error(`warcraft.wiki.gg unavailable (API error ${body.error.code}).`);
  return body.query ?? {};
}

export async function searchWiki(text: string, limit: number) {
  return (await query({ list: "search", srsearch: text, srlimit: String(limit) })).search ?? [];
}

export async function wikiPage(title: string): Promise<{ title: string; text: string } | undefined> {
  const page = (await query({ prop: "extracts", explaintext: "1", redirects: "1", titles: title })).pages?.[0];
  if (!page || page.missing) return undefined;
  return { title: page.title, text: page.extract ?? "" };
}
