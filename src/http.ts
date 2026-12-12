import { USER_AGENT } from "./version.ts";

const TIMEOUT_MS = 15_000;

export async function fetchJson(url: string): Promise<{ body: unknown } | { status: string }> {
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
