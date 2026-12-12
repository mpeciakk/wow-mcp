import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gameDir, MAX_FILE_BYTES, readSnapshots, region } from "../src/game/files.ts";

let dir: string;
const charDir = () => join(dir, "WTF/Account/123#1/PvE/Ana Example/SavedVariables");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "wow-mcp-"));
  mkdirSync(charDir(), { recursive: true });
  writeFileSync(join(dir, "WTF/Config.wtf"), 'SET locale "enUS"\nSET portal "EU"\n');
  process.env.WOW_FOREVER_DIR = dir;
});

test("a missing game directory is the error from spec 3.4", async () => {
  process.env.WOW_FOREVER_DIR = join(dir, "missing");
  await assert.rejects(gameDir(), { message: `WoW Forever directory not found: ${join(dir, "missing")}. Set WOW_FOREVER_DIR.` });
});

test("region comes from SET portal, lower case", async () => {
  assert.equal(await gameDir(), dir);
  assert.equal(await region(dir), "eu");
});

test("finds per-character WowMcp.lua only", async () => {
  writeFileSync(join(charDir(), "WowMcp.lua"), "WowMcpCharDB = { [\"version\"] = 1 }");
  mkdirSync(join(dir, "WTF/Account/123#1/SavedVariables"), { recursive: true });
  writeFileSync(join(dir, "WTF/Account/123#1/SavedVariables/WowMcp.lua"), "WowMcpCharDB = {}");
  writeFileSync(join(charDir(), "Other.lua"), "X = 1");
  const snapshots = await readSnapshots(dir);
  assert.deepEqual(snapshots, [{ path: join(charDir(), "WowMcp.lua"), data: { WowMcpCharDB: { version: 1 } } }]);
});

test("a file is read again only when its mtime changes", async () => {
  const path = join(charDir(), "WowMcp.lua");
  const at = new Date("2026-12-12T12:00:00Z");
  writeFileSync(path, "X = 1");
  utimesSync(path, at, at);
  assert.deepEqual((await readSnapshots(dir))[0], { path, data: { X: 1 } });
  writeFileSync(path, "X = 2");
  utimesSync(path, at, at);
  assert.deepEqual((await readSnapshots(dir))[0], { path, data: { X: 1 } });
  const later = new Date("2026-12-12T12:05:00Z");
  utimesSync(path, later, later);
  assert.deepEqual((await readSnapshots(dir))[0], { path, data: { X: 2 } });
});

test("an unreadable file is a warning for that file, not a failure of all of them", async () => {
  const other = join(dir, "WTF/Account/123#1/PvE/Ana Other/SavedVariables");
  mkdirSync(join(other, "WowMcp.lua"), { recursive: true });
  writeFileSync(join(charDir(), "WowMcp.lua"), "X = 1");
  const snapshots = await readSnapshots(dir);
  assert.deepEqual(snapshots[0], { path: join(charDir(), "WowMcp.lua"), data: { X: 1 } });
  assert.equal(snapshots[1].path, join(other, "WowMcp.lua"));
  assert.match((snapshots[1] as { error: string }).error, /EISDIR/);
});

test("oversized and broken files become errors, not exceptions", async () => {
  const other = join(dir, "WTF/Account/123#1/PvE/Ana Other/SavedVariables");
  mkdirSync(other, { recursive: true });
  writeFileSync(join(charDir(), "WowMcp.lua"), "X = " + " ".repeat(MAX_FILE_BYTES) + "1");
  writeFileSync(join(other, "WowMcp.lua"), "X = {");
  const snapshots = await readSnapshots(dir);
  assert.deepEqual(snapshots, [
    { path: join(charDir(), "WowMcp.lua"), error: "file is larger than 8388608 bytes" },
    { path: join(other, "WowMcp.lua"), error: "unexpected value at line 1, column 6" },
  ]);
});
