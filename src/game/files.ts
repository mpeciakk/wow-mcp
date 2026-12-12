import { glob, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseSavedVariables, SavedVariablesError, type LuaValue } from "./savedvariables.ts";

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
const SNAPSHOT_GLOB = "WTF/Account/*/*/*/SavedVariables/WowMcp.lua";
const DEFAULT_GAME_DIR = join(homedir(), "games/battlenet/drive_c/Program Files (x86)/World of Warcraft/_forever_");

export type Snapshot = { path: string; data: Record<string, LuaValue> } | { path: string; error: string };

const parsed = new Map<string, { mtimeMs: number; snapshot: Snapshot }>();

export async function gameDir(): Promise<string> {
  const dir = process.env.WOW_FOREVER_DIR || DEFAULT_GAME_DIR;
  const info = await stat(dir).catch(() => null);
  if (!info?.isDirectory()) throw new Error(`WoW Forever directory not found: ${dir}. Set WOW_FOREVER_DIR.`);
  return dir;
}

export async function region(dir: string): Promise<string> {
  const path = join(dir, "WTF", "Config.wtf");
  const config = await readFile(path, "utf8").catch(() => "");
  const portal = /^SET portal "([^"]+)"/m.exec(config);
  if (!portal) throw new Error(`No SET portal line in ${path}.`);
  return portal[1].toLowerCase();
}

async function readSnapshot(path: string, size: number): Promise<Snapshot> {
  if (size > MAX_FILE_BYTES) return { path, error: `file is larger than ${MAX_FILE_BYTES} bytes` };
  try {
    return { path, data: parseSavedVariables(await readFile(path)) };
  } catch (e) {
    if (e instanceof SavedVariablesError) return { path, error: e.message };
    throw e;
  }
}

export async function readSnapshots(dir: string): Promise<Snapshot[]> {
  const paths: string[] = [];
  for await (const relative of glob(SNAPSHOT_GLOB, { cwd: dir })) paths.push(relative);
  return Promise.all(
    paths.sort().map(async (relative) => {
      const path = join(dir, relative);
      try {
        const { mtimeMs, size } = await stat(path);
        const cached = parsed.get(path);
        if (cached?.mtimeMs === mtimeMs) return cached.snapshot;
        const snapshot = await readSnapshot(path, size);
        parsed.set(path, { mtimeMs, snapshot });
        return snapshot;
      } catch (e) {
        return { path, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}
