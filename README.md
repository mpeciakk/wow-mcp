# wow-mcp

A local MCP server that lets an AI assistant such as Claude Code read your
World of Warcraft: Forever data: your characters, gear, bags, bank and quest
log (from the bundled `WowMcp` addon), auction house prices from
[Umbral Market](https://umbralmarket.com/forever), and quest, NPC and item
data from QuestieDB and [warcraft.wiki.gg](https://warcraft.wiki.gg). It can
value your bags at auction house prices, show which NPC takes each quest in
your log, and rank recipes of a profession by profit.

All tools are read-only. Character data is as fresh as your last `/reload`
or logout, because the game writes addon data only then.

## Status

wow-mcp was built mostly for personal use: one player and one Linux machine
that runs the game under Wine. The default game path and the choice of tools
follow that setup, and no other setup has been tested.

The code is AI-assisted (written with Claude Code), supervised and reviewed
by a human engineer.

## Requirements

- Node.js 24 or newer
- WoW: Forever installed on the same machine
- The QuestieDB addon, for `lookup_item`, `lookup_quest`, `lookup_npc` and the
  NPC who takes each quest in `get_quest_log` (the server reads its
  `QuestieDB_Forever.toc`); the other tools work without it

## Install the server

```sh
git clone https://github.com/mpeciakk/wow-mcp.git
cd wow-mcp
npm install
npm run build
```

The server looks for the game in
`~/games/battlenet/drive_c/Program Files (x86)/World of Warcraft/_forever_`.
If your game is elsewhere, set `WOW_FOREVER_DIR` to its `_forever_`
directory.

## Install the addon

1. With the game closed, link `addon/WowMcp` into the game's addon
   directory:

   ```sh
   ln -s "$PWD/addon/WowMcp" "$WOW_FOREVER_DIR/Interface/AddOns/WowMcp"
   ```

   If the game does not load the addon through a symbolic link (this can
   happen under Wine), copy the directory instead.
2. Start the game and log in.
3. To include bank contents, open your bank once.
4. Type `/reload`. The game writes the snapshot, and `list_characters`
   shows the character.

## Add it to Claude Code

```sh
claude mcp add wow-mcp -- node /path/to/wow-mcp/dist/index.js
```

Add `-e WOW_FOREVER_DIR=...` before `--` if your game is not in the default
location.

## Tools

| Tool | What it returns |
|---|---|
| `list_characters` | every character with a snapshot: level, class, race, faction, realm, snapshot age |
| `get_character` | level, XP, rested XP, gold, professions, equipped gear |
| `get_inventory` | bags and bank contents |
| `get_quest_log` | quests in the log with objectives and the NPC who takes them |
| `price_check` | auction house prices of up to 50 items |
| `price_history` | price history of one item |
| `inventory_value` | value of your bags and bank at the auction house and at a vendor |
| `craft_profit` | recipes of a profession sorted by profit |
| `lookup_item`, `lookup_quest`, `lookup_npc` | QuestieDB entries by name or id |
| `search_wiki`, `get_wiki_page` | warcraft.wiki.gg search and page text |

warcraft.wiki.gg describes retail and Classic, so its numbers may differ from
Forever.

To call one tool from the command line after `npm run build`:

```sh
npm run smoke -- lookup_quest '{"query":"sharptalon"}'
```

## Development

`npm test` runs the test suite with `node --test`; it needs neither a
build nor the network.

## Data and licenses

[Data by Umbral Market](https://umbralmarket.com/forever). Prices are cached
in `$XDG_CACHE_HOME/wow-mcp/umbral/` (by default `~/.cache/wow-mcp/umbral/`),
and each house's price list is downloaded at most once every 10 minutes.

The code is MIT-licensed (`LICENSE`). The QuestieDB samples in
`test/fixtures/questie/` are used under GPL-3.0; see the `LICENSE`,
`QUESTIEDB-LICENSE.md` and `SOURCE.md` files in that directory.
