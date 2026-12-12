import type { LuaValue } from "./savedvariables.ts";
import { gameDir, readSnapshots } from "./files.ts";

const SUPPORTED_VERSION = 1;
export const NO_DATA = "No WowMcp data found. Install the WowMcp addon and type /reload in game.";

export type CharDB = { version?: number; taken_at?: number; basics?: Record<string, LuaValue>; [section: string]: LuaValue | undefined };
export type Character = { path: string; name: string; db: CharDB };

export async function loadCharacters(): Promise<{ dir: string; characters: Character[]; warnings: string[] }> {
  const dir = await gameDir();
  const characters: Character[] = [];
  const warnings: string[] = [];
  for (const snapshot of await readSnapshots(dir)) {
    if ("error" in snapshot) {
      warnings.push(`Skipped ${snapshot.path}: ${snapshot.error}`);
      continue;
    }
    const db = snapshot.data.WowMcpCharDB as CharDB | undefined;
    const name = db?.basics?.name;
    if (typeof name === "string") characters.push({ path: snapshot.path, name, db: db! });
  }
  return { dir, characters, warnings };
}

export function selectCharacter(characters: Character[], query?: string): Character {
  if (characters.length === 0) throw new Error(NO_DATA);
  let selected: Character | undefined;
  if (query === undefined) {
    selected = characters.reduce((a, b) => ((b.db.taken_at ?? 0) > (a.db.taken_at ?? 0) ? b : a));
  } else {
    const q = query.trim().toLowerCase();
    const full = characters.filter((c) => c.name.toLowerCase() === q);
    const matches = full.length ? full : characters.filter((c) => c.name.split(" ")[0].toLowerCase() === q);
    if (matches.length !== 1) throw new Error(`No character matching "${query}". Known: ${characters.map((c) => c.name).join(", ")}.`);
    selected = matches[0];
  }
  if (selected.db.version !== SUPPORTED_VERSION) {
    throw new Error(`WowMcp data version ${selected.db.version} is not supported (expected ${SUPPORTED_VERSION}). Update wow-mcp.`);
  }
  return selected;
}
