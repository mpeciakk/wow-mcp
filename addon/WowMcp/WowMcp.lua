local ADDON = ...

local DB_VERSION = 1
local SELL_PRICE = 11
local FLUSH_DELAY_S = 1
local FIRST_EQUIPPED_SLOT, LAST_EQUIPPED_SLOT = 1, 19
local BANK_TAB_COUNT = 9
local PROFESSION_SKILL_IDS = { 129, 164, 165, 171, 182, 185, 186, 197, 202, 333, 356, 393 }
local CHARACTER_SECTIONS = { "basics", "professions", "gear", "bags", "quests" }

local BAG_IDS = {
  Enum.BagIndex.Backpack,
  Enum.BagIndex.Bag_1,
  Enum.BagIndex.Bag_2,
  Enum.BagIndex.Bag_3,
  Enum.BagIndex.Bag_4,
  Enum.BagIndex.ReagentBag,
}
local BANK_IDS, IS_BANK_ID = {}, {}
for tab = 1, BANK_TAB_COUNT do
  BANK_IDS[tab] = Enum.BagIndex["CharacterBankTab_" .. tab]
end
for _, bag in ipairs(BANK_IDS) do
  IS_BANK_ID[bag] = true
end

local db
local dirty = {}
local flushScheduled = false
local bankOpen = false
local awaitingItemInfo = {}

local function returnsIfOk(ok, ...)
  if ok then
    return ...
  end
end

local function call(fn, ...)
  return returnsIfOk(pcall(fn, ...))
end

local function withoutSecrets(value)
  if call(issecretvalue, value) then
    return nil
  end
  if type(value) == "table" then
    for key, field in pairs(value) do
      value[key] = withoutSecrets(field)
    end
  end
  return value
end

local function sellPrice(id)
  if id == nil then
    return nil
  end
  local info = { call(C_Item.GetItemInfo, id) }
  if info[1] == nil then
    awaitingItemInfo[id] = true
  end
  return info[SELL_PRICE]
end

local function containerItem(bag, slot)
  local info = call(C_Container.GetContainerItemInfo, bag, slot)
  if type(info) ~= "table" then
    return nil
  end
  return {
    bag = bag,
    slot = slot,
    id = info.itemID,
    link = info.hyperlink,
    count = info.stackCount,
    bound = info.isBound,
    sell = sellPrice(info.itemID),
  }
end

local function scanContainers(bags)
  local items, scanned = {}, false
  for _, bag in ipairs(bags) do
    local ok, slots = pcall(C_Container.GetContainerNumSlots, bag)
    if not ok then
      return items, false
    end
    if type(slots) == "number" and slots > 0 then
      scanned = true
      for slot = 1, slots do
        items[#items + 1] = containerItem(bag, slot)
      end
    end
  end
  return items, scanned
end

local function questObjectives(questID)
  local list = call(C_QuestLog.GetQuestObjectives, questID)
  local out = {}
  for _, objective in ipairs(type(list) == "table" and list or {}) do
    out[#out + 1] = {
      text = objective.text,
      have = objective.numFulfilled,
      need = objective.numRequired,
      done = objective.finished,
    }
  end
  return out
end

local function rulesetRealm()
  local function active(rule)
    return C_GameRules.IsGameRuleActive(Enum.GameRule[rule])
  end
  local pvp, rp = active("PvPRuleset"), active("RPRuleset")
  if pvp and rp then
    return "Roleplay PvP"
  elseif pvp then
    return "PvP"
  elseif rp then
    return "Roleplay"
  elseif active("HardcoreRuleset") then
    return "Hardcore"
  end
  return "PvE"
end

local function realmName()
  if RegionalUniqueNamesEnabled and RegionalUniqueNamesEnabled() then
    return rulesetRealm()
  end
  return GetRealmName()
end

local collect = {}

function collect.basics()
  return {
    name = call(UnitName, "player"),
    realm = call(realmName),
    level = call(UnitLevel, "player"),
    class = call(UnitClass, "player"),
    race = call(UnitRace, "player"),
    faction = call(UnitFactionGroup, "player"),
    xp = call(UnitXP, "player"),
    xp_max = call(UnitXPMax, "player"),
    rested_xp = call(GetXPExhaustion),
    money = call(GetMoney),
  }
end

function collect.professions()
  local out = {}
  for _, skillID in ipairs(PROFESSION_SKILL_IDS) do
    local skill = call(C_SkillInfo.GetSkillLineInfoByID, skillID)
    if type(skill) == "table" then
      out[#out + 1] = { name = skill.name, rank = skill.rank, max_rank = skill.maxRank }
    end
  end
  return out
end

function collect.gear()
  local out = {}
  for slot = FIRST_EQUIPPED_SLOT, LAST_EQUIPPED_SLOT do
    local id = call(GetInventoryItemID, "player", slot)
    if id then
      local link = call(GetInventoryItemLink, "player", slot)
      out[#out + 1] = {
        slot = slot,
        id = id,
        link = link,
        ilvl = link and call(C_Item.GetDetailedItemLevelInfo, link) or nil,
      }
    end
  end
  return out
end

function collect.bags()
  local items, scanned = scanContainers(BAG_IDS)
  if scanned then
    return items
  end
end

function collect.bank()
  local items, scanned = scanContainers(BANK_IDS)
  if scanned then
    return { taken_at = time(), items = items }
  end
end

function collect.quests()
  local entries = call(C_QuestLog.GetNumQuestLogEntries)
  if type(entries) ~= "number" then
    return nil
  end
  local out = {}
  for index = 1, entries do
    local quest = call(C_QuestLog.GetInfo, index)
    if type(quest) == "table" and not quest.isHeader and not quest.isHidden and quest.questID then
      out[#out + 1] = {
        id = quest.questID,
        title = quest.title,
        level = quest.level,
        complete = call(C_QuestLog.IsComplete, quest.questID),
        objectives = questObjectives(quest.questID),
      }
    end
  end
  return out
end

local function flush()
  flushScheduled = false
  if db == nil or call(InCombatLockdown) == true then
    return
  end
  if not bankOpen then
    dirty.bank = nil
  end
  local collected = false
  for section in pairs(dirty) do
    local ok, value = pcall(collect[section])
    if ok and value ~= nil then
      db[section] = withoutSecrets(value)
      collected = true
    end
  end
  dirty = {}
  if collected then
    db.taken_at = time()
  end
end

local function mark(sections)
  for _, section in ipairs(sections) do
    dirty[section] = true
  end
  if not flushScheduled then
    flushScheduled = pcall(C_Timer.After, FLUSH_DELAY_S, flush)
  end
end

local ROUTES = {
  PLAYER_ENTERING_WORLD = CHARACTER_SECTIONS,
  PLAYER_MONEY = { "basics" },
  PLAYER_XP_UPDATE = { "basics" },
  PLAYER_LEVEL_UP = { "basics" },
  SKILL_LINES_CHANGED = { "professions" },
  PLAYER_EQUIPMENT_CHANGED = { "gear" },
  BAG_UPDATE_DELAYED = { "bags" },
  QUEST_LOG_UPDATE = { "quests" },
  PLAYER_REGEN_ENABLED = CHARACTER_SECTIONS,
}

local HANDLERS = {}

function HANDLERS.ADDON_LOADED(name)
  if name ~= ADDON then
    return
  end
  if type(WowMcpCharDB) ~= "table" or WowMcpCharDB.version ~= DB_VERSION then
    WowMcpCharDB = { version = DB_VERSION }
  end
  db = WowMcpCharDB
end

function HANDLERS.BANKFRAME_OPENED()
  bankOpen = true
  mark({ "bank" })
end

function HANDLERS.BANKFRAME_CLOSED()
  if dirty.bank then
    flush()
  end
  bankOpen = false
end

function HANDLERS.PLAYERBANKSLOTS_CHANGED()
  if bankOpen then
    mark({ "bank" })
  end
end

function HANDLERS.BAG_UPDATE(bag)
  if bankOpen and IS_BANK_ID[bag] then
    mark({ "bank" })
  end
end

function HANDLERS.GET_ITEM_INFO_RECEIVED(id)
  if awaitingItemInfo[id] then
    awaitingItemInfo[id] = nil
    mark({ "bags", "bank" })
  end
end

local frame = CreateFrame("Frame")
for event in pairs(ROUTES) do
  pcall(frame.RegisterEvent, frame, event)
end
for event in pairs(HANDLERS) do
  pcall(frame.RegisterEvent, frame, event)
end
frame:SetScript("OnEvent", function(_, event, ...)
  if HANDLERS[event] then
    HANDLERS[event](...)
  else
    mark(ROUTES[event])
  end
end)
