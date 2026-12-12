local dir = arg[0]:match("^(.*)/[^/]*$") or "."
local ADDON_DIR = dir .. "/../WowMcp/"

local EXPECTED_TOC = "## Interface: 16001\n## Title: WowMcp\n## Version: 1.0.0\n"
  .. "## SavedVariablesPerCharacter: WowMcpCharDB\nWowMcp.lua\n"
local CHARACTER_SECTIONS = { "basics", "professions", "gear", "bags", "quests" }
local BACKPACK, REAGENT_BAG, FIRST_BANK_TAB = 0, 5, 6
local SECRET = {}

local failures, passed = 0, 0

local function serialize(value)
  if type(value) ~= "table" then
    return type(value) == "string" and string.format("%q", value) or tostring(value)
  end
  local keys = {}
  for key in pairs(value) do
    keys[#keys + 1] = key
  end
  table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
  local parts = {}
  for _, key in ipairs(keys) do
    parts[#parts + 1] = "[" .. serialize(key) .. "]=" .. serialize(value[key])
  end
  return "{" .. table.concat(parts, ",") .. "}"
end

local function check(name, actual, expected)
  if serialize(actual) ~= serialize(expected) then
    error(name .. "\n  expected: " .. serialize(expected) .. "\n  actual:   " .. serialize(actual), 2)
  end
end

local function copy(value)
  return loadstring("return " .. serialize(value))()
end

local game

local function itemInfo(id, count, bound)
  return { itemID = id, hyperlink = "|cffffffff|Hitem:" .. id .. "::::::::30:::::|h[Item " .. id .. "]|h|r",
    stackCount = count, isBound = bound }
end

local function load()
  game = {
    now = 1797079049,
    combat = false,
    gen = 1,
    timers = {},
    events = {},
    uncached = {},
    failing = {},
    regional = true,
    rules = {},
    slots = {
      [BACKPACK] = { size = 16, items = { [1] = itemInfo(3371, 5, false), [2] = itemInfo(12360, 1, true) } },
      [REAGENT_BAG] = { size = 0, items = {} },
    },
  }
  local function api(name, fn)
    return function(...)
      if game.failing[name] then
        error(name .. " failed")
      end
      return fn(...)
    end
  end

  Enum = {
    BagIndex = { Backpack = 0, Bag_1 = 1, Bag_2 = 2, Bag_3 = 3, Bag_4 = 4, ReagentBag = REAGENT_BAG },
    GameRule = { PvPRuleset = 1, RPRuleset = 2, HardcoreRuleset = 3 },
  }
  for tab = 1, 9 do
    Enum.BagIndex["CharacterBankTab_" .. tab] = FIRST_BANK_TAB + tab - 1
  end
  WowMcpCharDB = nil
  time = function() return game.now end
  issecretvalue = function(value) return value == SECRET end
  InCombatLockdown = function() return game.combat end
  C_Timer = { After = function(_, fn) game.timers[#game.timers + 1] = fn end }
  CreateFrame = function()
    local frame = {}
    function frame:RegisterEvent(event) game.events[event] = true end
    function frame:SetScript(_, fn) game.onEvent = function(...) fn(frame, ...) end end
    return frame
  end
  UnitName = api("UnitName", function() return "Ana Example", nil end)
  GetRealmName = api("GetRealmName", function() return "" end)
  RegionalUniqueNamesEnabled = function() return game.regional end
  C_GameRules = { IsGameRuleActive = api("IsGameRuleActive", function(rule) return game.rules[rule] == true end) }
  UnitLevel = api("UnitLevel", function() return 30 + game.gen end)
  UnitClass = api("UnitClass", function() return "Warrior", "WARRIOR", 1 end)
  UnitRace = api("UnitRace", function() return "Human", "Human", 1 end)
  UnitFactionGroup = api("UnitFactionGroup", function() return "Alliance", "Alliance" end)
  UnitXP = api("UnitXP", function() return 1200 end)
  UnitXPMax = api("UnitXPMax", function() return 37800 end)
  GetXPExhaustion = api("GetXPExhaustion", function() return nil end)
  GetMoney = api("GetMoney", function() return game.money or 270293 end)
  GetInventoryItemID = api("GetInventoryItemID", function(_, slot)
    if slot == 16 then return 2489 end
  end)
  GetInventoryItemLink = api("GetInventoryItemLink", function(_, slot)
    if slot == 16 then return "|Hitem:2489::::::::30:::::|h[Two-Handed Sword]|h" end
  end)
  C_Item = {
    GetDetailedItemLevelInfo = api("GetDetailedItemLevelInfo", function() return 10 + game.gen end),
    GetItemInfo = api("GetItemInfo", function(id)
      if game.uncached[id] then
        return nil
      end
      return "Item " .. id, nil, 1, 10, 1, "Misc", "Misc", 20, "", 0, id == 3371 and 30 or 2500
    end),
  }
  C_SkillInfo = {
    GetSkillLineInfoByID = api("GetSkillLineInfoByID", function(id)
      if id == 171 then return { name = "Alchemy", rank = 100 + game.gen, maxRank = 150, skillID = 171 } end
    end),
  }
  C_Container = {
    GetContainerNumSlots = api("GetContainerNumSlots", function(bag)
      if game.failingBag == bag then
        error("GetContainerNumSlots failed for bag " .. bag)
      end
      return game.slots[bag] and game.slots[bag].size or 0
    end),
    GetContainerItemInfo = api("GetContainerItemInfo", function(bag, slot)
      local item = game.slots[bag] and game.slots[bag].items[slot]
      if item then
        local copied = copy(item)
        copied.stackCount = copied.stackCount + game.gen - 1
        return copied
      end
    end),
  }
  C_QuestLog = {
    GetNumQuestLogEntries = api("GetNumQuestLogEntries", function() return 2, 1 end),
    GetInfo = api("GetInfo", function(index)
      if index == 1 then return { title = "Ashenvale", isHeader = true } end
      if index == 2 then return { title = "Sharptalon's Claw", level = 29 + game.gen, questID = 2, isHeader = false } end
    end),
    IsComplete = api("IsComplete", function() return false end),
    GetQuestObjectives = api("GetQuestObjectives", function()
      return { { text = "Sharptalon's Claw: 0/1", numFulfilled = 0, numRequired = 1, finished = false } }
    end),
  }

  assert(loadfile(ADDON_DIR .. "WowMcp.lua"))("WowMcp", {})
  game.onEvent("ADDON_LOADED", "WowMcp")
end

local function fire(event, ...)
  if game.events[event] then
    game.onEvent(event, ...)
  end
end

local function runTimers()
  local timers = game.timers
  game.timers = {}
  for _, fn in ipairs(timers) do
    fn()
  end
end

local function changedSections(before, after)
  local out = {}
  for _, section in ipairs({ "basics", "professions", "gear", "bags", "quests", "bank" }) do
    if serialize(before[section]) ~= serialize(after[section]) then
      out[#out + 1] = section
    end
  end
  return out
end

local function login()
  load()
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
end

local tests = {}

tests["toc matches spec 4.1"] = function()
  local file = assert(io.open(ADDON_DIR .. "WowMcp.toc", "rb"))
  local text = file:read("*a")
  file:close()
  check("toc", text, EXPECTED_TOC)
end

tests["registers exactly the events from spec 4.1"] = function()
  load()
  check("events", game.events, {
    ADDON_LOADED = true, PLAYER_ENTERING_WORLD = true, PLAYER_MONEY = true, PLAYER_XP_UPDATE = true,
    PLAYER_LEVEL_UP = true, SKILL_LINES_CHANGED = true, PLAYER_EQUIPMENT_CHANGED = true,
    BAG_UPDATE_DELAYED = true, QUEST_LOG_UPDATE = true, BANKFRAME_OPENED = true, BANKFRAME_CLOSED = true,
    PLAYERBANKSLOTS_CHANGED = true, BAG_UPDATE = true, PLAYER_REGEN_ENABLED = true,
    GET_ITEM_INFO_RECEIVED = true,
  })
end

tests["login snapshot has the schema of spec 4.1"] = function()
  login()
  local itemLink = function(id) return "|cffffffff|Hitem:" .. id .. "::::::::30:::::|h[Item " .. id .. "]|h|r" end
  check("WowMcpCharDB", WowMcpCharDB, {
    version = 1,
    taken_at = 1797079049,
    basics = { name = "Ana Example", realm = "PvE", level = 31, class = "Warrior", race = "Human",
      faction = "Alliance", xp = 1200, xp_max = 37800, money = 270293 },
    professions = { { name = "Alchemy", rank = 101, max_rank = 150 } },
    gear = { { slot = 16, id = 2489, link = "|Hitem:2489::::::::30:::::|h[Two-Handed Sword]|h", ilvl = 11 } },
    bags = {
      { bag = 0, slot = 1, id = 3371, link = itemLink(3371), count = 5, bound = false, sell = 30 },
      { bag = 0, slot = 2, id = 12360, link = itemLink(12360), count = 1, bound = true, sell = 2500 },
    },
    quests = { { id = 2, title = "Sharptalon's Claw", level = 30, complete = false,
      objectives = { { text = "Sharptalon's Claw: 0/1", have = 0, need = 1, done = false } } } },
  })
end

tests["each event refreshes exactly its sections"] = function()
  local routes = {
    PLAYER_ENTERING_WORLD = CHARACTER_SECTIONS,
    PLAYER_MONEY = { "basics" },
    PLAYER_XP_UPDATE = { "basics" },
    PLAYER_LEVEL_UP = { "basics" },
    SKILL_LINES_CHANGED = { "professions" },
    PLAYER_EQUIPMENT_CHANGED = { "gear" },
    BAG_UPDATE_DELAYED = { "bags" },
    QUEST_LOG_UPDATE = { "quests" },
    PLAYER_REGEN_ENABLED = CHARACTER_SECTIONS,
    PLAYERBANKSLOTS_CHANGED = {},
    BAG_UPDATE = {},
  }
  for event, sections in pairs(routes) do
    login()
    game.slots[FIRST_BANK_TAB] = { size = 4, items = { [1] = itemInfo(2589, 20, false) } }
    local before = copy(WowMcpCharDB)
    game.gen = game.gen + 1
    game.now = game.now + 60
    fire(event, FIRST_BANK_TAB)
    runTimers()
    check(event .. " sections", changedSections(before, WowMcpCharDB), sections)
    check(event .. " taken_at", WowMcpCharDB.taken_at, #sections > 0 and before.taken_at + 60 or before.taken_at)
  end
end

tests["logout does not overwrite the snapshot with the empty values the API returns then"] = function()
  login()
  local before = copy(WowMcpCharDB)
  game.money = 0
  game.now = game.now + 60
  fire("PLAYER_LOGOUT")
  runTimers()
  check("after logout", WowMcpCharDB, before)
end

tests["bank: collected only while open, nil until a tab is scanned"] = function()
  login()
  fire("BANKFRAME_OPENED")
  runTimers()
  check("no tab scanned", WowMcpCharDB.bank, nil)

  game.slots[FIRST_BANK_TAB] = { size = 4, items = { [2] = itemInfo(2589, 20, false) } }
  game.now = game.now + 30
  fire("PLAYERBANKSLOTS_CHANGED", 1)
  runTimers()
  check("bank", WowMcpCharDB.bank, { taken_at = game.now, items = {
    { bag = FIRST_BANK_TAB, slot = 2, id = 2589, link = itemInfo(2589).hyperlink, count = 20, bound = false, sell = 2500 },
  } })

  game.gen = 3
  game.now = game.now + 30
  fire("BAG_UPDATE", FIRST_BANK_TAB + 8)
  runTimers()
  check("BAG_UPDATE on a bank tab", WowMcpCharDB.bank.items[1].count, 22)
  check("bank taken_at", WowMcpCharDB.bank.taken_at, game.now)

  fire("BANKFRAME_CLOSED")
  local closed = copy(WowMcpCharDB.bank)
  game.gen = 4
  game.slots[FIRST_BANK_TAB].items = {}
  game.uncached[3371] = true
  fire("BAG_UPDATE_DELAYED")
  runTimers()
  game.uncached[3371] = nil
  fire("GET_ITEM_INFO_RECEIVED", 3371, true)
  fire("PLAYERBANKSLOTS_CHANGED", 1)
  fire("BAG_UPDATE", FIRST_BANK_TAB)
  fire("PLAYER_REGEN_ENABLED")
  fire("PLAYER_LOGOUT")
  runTimers()
  check("bank after close", WowMcpCharDB.bank, closed)
end

tests["bank change pending at close is saved before the bank reads empty"] = function()
  login()
  game.slots[FIRST_BANK_TAB] = { size = 4, items = { [1] = itemInfo(2589, 20, false) } }
  fire("BANKFRAME_OPENED")
  fire("BANKFRAME_CLOSED")
  runTimers()
  check("bank items", #WowMcpCharDB.bank.items, 1)
end

tests["sell is collected again after GET_ITEM_INFO_RECEIVED"] = function()
  load()
  game.uncached[12360] = true
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
  check("sell before item info", WowMcpCharDB.bags[2].sell, nil)
  check("other item", WowMcpCharDB.bags[1].sell, 30)

  game.uncached[12360] = nil
  fire("GET_ITEM_INFO_RECEIVED", 99999, true)
  runTimers()
  check("unrelated item does not rescan", WowMcpCharDB.bags[2].sell, nil)
  fire("GET_ITEM_INFO_RECEIVED", 12360, true)
  runTimers()
  check("sell after item info", WowMcpCharDB.bags[2].sell, 2500)
end

tests["nothing changes in combat"] = function()
  login()
  local before = copy(WowMcpCharDB)
  game.combat = true
  game.gen = 2
  game.now = game.now + 60
  for _, event in ipairs({ "PLAYER_MONEY", "PLAYER_ENTERING_WORLD", "BAG_UPDATE_DELAYED", "QUEST_LOG_UPDATE",
      "SKILL_LINES_CHANGED", "PLAYER_EQUIPMENT_CHANGED", "BANKFRAME_OPENED", "PLAYER_LOGOUT" }) do
    fire(event)
  end
  runTimers()
  check("in combat", WowMcpCharDB, before)

  game.combat = false
  fire("PLAYER_REGEN_ENABLED")
  runTimers()
  check("after combat", changedSections(before, WowMcpCharDB), CHARACTER_SECTIONS)
end

tests["a failing API leaves its field nil and the section still collected"] = function()
  load()
  game.failing.UnitXP = true
  game.failing.GetDetailedItemLevelInfo = true
  game.money = SECRET
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
  check("xp", WowMcpCharDB.basics.xp, nil)
  check("secret money", WowMcpCharDB.basics.money, nil)
  check("level", WowMcpCharDB.basics.level, 31)
  check("ilvl", WowMcpCharDB.gear[1].ilvl, nil)
  check("gear id", WowMcpCharDB.gear[1].id, 2489)
end

tests["a section that cannot be read keeps its previous value"] = function()
  login()
  local before = copy(WowMcpCharDB)
  game.gen = 2
  game.failing.GetNumQuestLogEntries = true
  game.failing.GetContainerNumSlots = true
  C_SkillInfo = nil
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
  check("changed", changedSections(before, WowMcpCharDB), { "basics", "gear" })
end

tests["realm: Umbral Market house label from the ruleset when realm names are regional"] = function()
  local cases = {
    { rules = {}, realm = "PvE" },
    { rules = { [1] = true }, realm = "PvP" },
    { rules = { [2] = true }, realm = "Roleplay" },
    { rules = { [1] = true, [2] = true }, realm = "Roleplay PvP" },
    { rules = { [3] = true }, realm = "Hardcore" },
  }
  for _, case in ipairs(cases) do
    load()
    game.rules = case.rules
    fire("PLAYER_ENTERING_WORLD")
    runTimers()
    check("realm " .. case.realm, WowMcpCharDB.basics.realm, case.realm)
  end

  load()
  game.regional = false
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
  check("realm without regional names", WowMcpCharDB.basics.realm, "")

  load()
  game.failing.IsGameRuleActive = true
  fire("PLAYER_ENTERING_WORLD")
  runTimers()
  check("realm when the ruleset cannot be read", WowMcpCharDB.basics.realm, nil)
end

tests["a bag or bank tab that cannot be read keeps the previous section, not a partial one"] = function()
  login()
  game.slots[FIRST_BANK_TAB] = { size = 4, items = { [1] = itemInfo(2589, 20, false) } }
  game.slots[FIRST_BANK_TAB + 1] = { size = 4, items = { [1] = itemInfo(785, 3, false) } }
  fire("BANKFRAME_OPENED")
  runTimers()
  check("bank before", #WowMcpCharDB.bank.items, 2)
  local before = copy(WowMcpCharDB)
  game.gen = 2
  game.now = game.now + 60
  game.failingBag = FIRST_BANK_TAB + 1
  fire("PLAYERBANKSLOTS_CHANGED", 1)
  runTimers()
  game.failingBag = REAGENT_BAG
  fire("BAG_UPDATE_DELAYED")
  runTimers()
  check("bank and bags", { WowMcpCharDB.bank, WowMcpCharDB.bags }, { before.bank, before.bags })
end

tests["saved data of another version is replaced"] = function()
  load()
  WowMcpCharDB = { version = 0, basics = { name = "Old" } }
  game.onEvent("ADDON_LOADED", "WowMcp")
  check("db", WowMcpCharDB, { version = 1 })
  WowMcpCharDB = { version = 1, taken_at = 5 }
  game.onEvent("ADDON_LOADED", "WowMcp")
  check("db kept", WowMcpCharDB, { version = 1, taken_at = 5 })
end

local names = {}
for name in pairs(tests) do
  names[#names + 1] = name
end
table.sort(names)
for _, name in ipairs(names) do
  local ok, err = pcall(tests[name])
  if ok then
    passed = passed + 1
    print("ok   " .. name)
  else
    failures = failures + 1
    print("FAIL " .. name .. "\n  " .. tostring(err))
  end
end
print(string.format("%d passed, %d failed", passed, failures))
os.exit(failures == 0 and 0 or 1)
