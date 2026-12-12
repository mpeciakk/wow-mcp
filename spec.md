# wow-mcp – serwer MCP z danymi WoW: Forever

> v1 (2026-12-12): zatwierdzony przez Macieja i zaimplementowany.
> „(wnioskowane)” oznacza wniosek z danych na `pc`; decyzje mają numer D.

## 1. Cel i zakres

Lokalny serwer MCP, przez który asystent AI (Claude Code) czyta dane z WoW: Forever
Macieja: postać, ekwipunek, torby, bank i questy z własnego addona, ceny z domu
aukcyjnego z Umbral Market oraz bazę questów, NPC i przedmiotów z QuestieDB
i warcraft.wiki.gg (D3). Serwer łączy te źródła: wycenia zawartość toreb cenami
z AH (D2), dopisuje do questów z dziennika NPC, u którego się je oddaje, liczy
opłacalność craftu.

Jeden użytkownik (Maciej), jedna maszyna: `pc`, na której jest zainstalowana gra
(D6). TypeScript i oficjalny SDK MCP (D4).

## 2. Poza zakresem

- Dane live: HP, mana, pozycja, walka. Dane postaci są tak świeże jak ostatni
  `/reload` albo wylogowanie (D5). Combat log nie jest czytany.
- Własny klient Blizzard API (D1) i zdalny serwer MCP Umbral Market (D2).
- Zapis czegokolwiek w katalogu gry przez serwer (§6).
- Talenty, reputacje, spelle, poczta, aukcje gracza, pozycja na mapie, lista
  ukończonych questów.
- Docker, transport HTTP, publikacja w rejestrze MCP (D6).
- Rekomendacje (który quest wziąć, gdzie farmić) – serwer daje dane, wnioski
  wyciąga asystent.

## 3. Zachowanie

Wszystkie narzędzia są tylko do odczytu. Odpowiedź to jeden blok tekstu (markdown)
po angielsku (D14). Kwoty: miedziaki formatowane jako `27g 2s 93c`, zerowe człony
pominięte (`2s 5c`, `60s`, `1g 5c`, `0c`), kwota ujemna z `-` (`formatMoney` w
`src/format.ts`).

### 3.1 Postać

Parametr `character` (opcjonalny) wybiera postać: dopasowanie bez rozróżniania
wielkości liter do pełnego imienia albo jego pierwszego członu („ana” →
„Ana Example”). Bez parametru: postać z najnowszym `taken_at`. Dwa trafienia
dla jednego członu → błąd z listą imion (§3.4).

Każda odpowiedź z danymi postaci zaczyna się linią:
`Snapshot: 2026-12-12 14:03 (12 min ago), from the last /reload or logout.`
(czas lokalny maszyny; wiek `N min ago` poniżej 120 minut, `N h ago` poniżej 48
godzin, potem `N days ago` (D23)). `list_characters` podaje czas i wiek snapshotu
w linii każdej postaci zamiast tej linii.

| Narzędzie | Parametry | Wynik |
|---|---|---|
| `list_characters` | – | imię, poziom, klasa, rasa, frakcja, realm, wiek snapshotu każdej postaci; plik pominięty przez błąd jako linia `Warning: Skipped <ścieżka>: <błąd>` |
| `get_character` | `character?` | poziom, XP / XP do poziomu, rested XP, złoto, profesje (`name rank/max`), ekwipunek (slot, nazwa, item level) |
| `get_inventory` | `character?`, `where?`: `bags` \| `bank` \| `all` (domyślnie `all`) | przedmioty zsumowane po `id`, `bkey` i `bound` (D25): nazwa (z linku, `[…]`), id, liczba, `(bound)`; bank z własną linią wieku |
| `get_quest_log` | `character?` | questy z dziennika: id, tytuł, poziom, status (`complete`/`in progress`), cele `have/need`, NPC kończący i jego strefa z QuestieDB |

Przykład: quest 2 w dzienniku → `[2] Sharptalon's Claw (30) in progress — turn in:
Senani Thunderheart (Ashenvale)` (`test/character.test.ts`). Pod questem stoją cele:
`text`, gdy zawiera już `have/need`, inaczej `have/need text`. Bez pliku QuestieDB
questy nie mają NPC kończącego, a na końcu odpowiedzi stoi zdanie błędu QuestieDB.

Bank, profesje i cena u vendora (`sell`) należą do v1 (D12). Bank jest
w snapshocie tylko wtedy, gdy postać otworzyła bank przed `/reload`
(§4.1); bez niego `get_inventory` z `where: bank` odpowiada
`No bank snapshot yet: open the bank in game, then /reload.`

### 3.2 Ceny

Dom aukcyjny postaci wynika z jej realmu i frakcji: `basics.realm` porównany bez
rozróżniania wielkości liter z `sets[].label` z `/houses`, frakcja `Alliance` →
`alliance`, `Horde` → `horde`. Forever ma imiona unikalne w całym regionie,
więc `GetRealmName()` zwraca pusty napis, a addon zapisuje w `realm` etykietę
zestawu reguł zgodną z `/houses` (D26). Przykład z `pc`: realm `PvE`,
`Alliance` → set `B`, dom `111` (snapshot z gry, 2026-12-12). Narzędzia cenowe
biorą parametr `character?` tylko po to, żeby wybrać dom (D22); bez żadnego
snapshotu zwracają błąd `No WowMcp data found…`. Odpowiedź narzędzia cenowego
zaczyna się linią `Auction house: <label> <frakcja> (house <id>), scan <czas>.`;
`inventory_value` ma przed nią linię `Snapshot:` z §3.1, pozostałe nie.

Cena przedmiotu to wiersz z `/items` domu postaci o tym samym `id`
(`test/pricing.test.ts`):
1. przedmiot z torby: wiersz z `bkey` równym bonus ID z linku połączonym `:`
   (zero bonusów → `""`; link `…:1:12753:…` → wiersz `sfx` „of the Champion”);
   brak takiego wiersza → brak ceny (D19);
2. przedmiot podany nazwą albo id: wiersz z `bkey == ""`; bez niego linia
   `no unsuffixed listing`, a pod nią warianty (`sfx`, `mkt`) malejąco po `mkt`,
   najwyżej 10, i `+N more` (D24). 1605 przedmiotów w domu 111 ma tylko wiersze
   z sufiksem (sprawdzone 2026-12-12).

| Narzędzie | Parametry | Wynik |
|---|---|---|
| `price_check` | `items`: lista nazw albo id (1–50), `character?` | per przedmiot: `minp`, `mkt`, `med`, `qty`, `chg24` (%), `sold_per_day`, link do strony przedmiotu; nieznana nazwa → linia `No item named …` przy tym przedmiocie |
| `price_history` | `item`, `period?`: `24h` \| `7d` \| `30d` \| `all` (domyślnie `7d`), `character?` | punkty `ts, minp, mkt, qty` z `/history/{id}` oraz min, max i średnia `mkt` w okresie; nieznana nazwa → błąd `No item named …` |
| `inventory_value` | `character?`, `include_bank?` (domyślnie `true`), `limit?` (domyślnie 20) | suma wartości AH, suma wartości u vendora, liczba pozycji bez ceny AH (niezwiązanych) i bez ceny u vendora, `limit` najdroższych pozycji (malejąco po AH, potem po vendorze); bez banku przy `include_bank` zdanie z §3.1 |
| `craft_profit` | `profession` (klucz z `/recipes`, np. `alchemy`), `limit?` (domyślnie 20), `character?` | receptury posortowane malejąco po zysku: produkt, `qty`, koszt reagentów, wartość produktu, zysk, `skill/yellow/grey`; nieznana profesja → `No recipes for profession "<p>".` |

Reguły wyceny (`test/pricing.test.ts`):
- Wartość AH przedmiotu = `mkt` × liczba sztuk, bez prowizji AH (D8). Przedmiot
  z `bound = true` nie ma wartości AH, liczy się tylko u vendora.
- Wartość u vendora = `sell` × liczba sztuk (`sell` z addona, §4.1). `sell` nil →
  pozycja poza sumą u vendora, liczona jako bez ceny u vendora; `bound` nil to
  `false` (D20).
- Przykład: 5 × Lesser Mana Potion bez bindu, `mkt` 1 200, `sell` 30 → AH
  `60s`, vendor `1s 50c`.
- Zysk z receptury = `mkt(product) × qty − Σ mkt(reagent) × n` (wiersze z
  `bkey == ""`). Receptura, w której produkt albo choćby jeden reagent nie ma ceny,
  trafia na koniec listy z dopiskiem `missing price: <nazwy>` i nie dostaje zysku
  (§7 F5). Receptury z `product == null` (enchanty) są pomijane.
- `craft_profit` liczy po wszystkich recepturach profesji z `/recipes`, także
  nieznanych postaci (D9).

Nazwa przedmiotu → id (`test/items.test.ts`): liczba to id; tekst szukany bez
rozróżniania wielkości liter najpierw jako pełna nazwa w QuestieDB, potem
w nazwach z `/items` domu postaci. Kilka przedmiotów o tej samej nazwie → wszystkie
id w wyniku. Brak trafienia → `No item named "<q>".` z maksymalnie 5 nazwami
zawierającymi tekst.

Każda odpowiedź z ceną kończy się linią
`Data by Umbral Market: https://umbralmarket.com/forever`, a każdy wyceniony
przedmiot ma link `https://umbralmarket.com/forever/item/{id}` (§6). `lookup_item` przy
błędzie ceny pokazuje część z QuestieDB i zdanie błędu zamiast ceny.

### 3.3 Baza wiedzy

| Narzędzie | Parametry | Wynik |
|---|---|---|
| `lookup_item` | `query`: nazwa albo id, `limit?` (domyślnie 3) | item level, wymagany poziom, kto dropi (NPC, obiekty), sprzedawcy, quest rozpoczynany przedmiotem (`startQuest`) i questy powiązane (`relatedQuests`), cena AH z §3.2 |
| `lookup_quest` | `query`, `limit?` (domyślnie 3) | poziom i wymagany poziom, strefa, NPC/obiekt/przedmiot rozpoczynający, NPC kończący, tekst celów, poprzednie questy (`preQuestGroup`, `preQuestSingle`), następny w łańcuchu |
| `lookup_npc` | `query`, `limit?` (domyślnie 3) | poziom, podtytuł (`subName`), strefa, do 3 punktów spawnu (x, y w %), questy rozpoczynane i kończone |
| `search_wiki` | `query`, `limit?` (domyślnie 5, max 20) | tytuły i fragmenty bez znaczników HTML z warcraft.wiki.gg; brak wyników → `No warcraft.wiki.gg pages matching "<q>".` |
| `get_wiki_page` | `title`, `max_chars?` (domyślnie 4000), `offset?` (domyślnie 0) | tekst strony bez znaczników (po przekierowaniu: strony docelowej), od `offset`, z linią `(<N> more characters; continue with offset <M>.)` albo `(End of page.)`; brak strony → `No warcraft.wiki.gg page titled "<title>".` |

Wyszukiwanie po nazwie w QuestieDB: najpierw dokładna nazwa (bez rozróżniania
wielkości liter), potem nazwy zawierające tekst, w kolejności rosnącego id, do
`limit`. Przykład: `lookup_quest("sharptalon")` → quest 2, poziom 30,
wymagany 20, kończy NPC 12696, strefa Ashenvale (`test/questie.test.ts`).
`limit` narzędzi `lookup_*` wynosi najwyżej 20. Listy encji w odpowiedzi mają
najwyżej 10 pozycji i `+N more`; encja spoza bazy to samo `[id]`.

### 3.4 Błędy

Narzędzie z błędem zwraca `isError: true` i jedno zdanie:

| Sytuacja | Tekst |
|---|---|
| brak katalogu gry | `WoW Forever directory not found: <path>. Set WOW_FOREVER_DIR.` |
| brak plików addona | `No WowMcp data found. Install the WowMcp addon and type /reload in game.` |
| postać nieznana albo niejednoznaczna | `No character matching "<q>". Known: <imiona>.` |
| `version` w SavedVariables inna niż 1 | `WowMcp data version <n> is not supported (expected 1). Update wow-mcp.` |
| brak pliku QuestieDB | `QuestieDB not found: <path>.` |
| QuestieDB z kontraktem starszym niż 5 albo bez nagłówka | `QuestieDB contract <n> is not supported (expected 5 or newer).` |
| QuestieDB z nowszym kontraktem, który nie obsługuje już 5 (§4.3) | `QuestieDB contract <n> no longer supports contract 5 (oldest supported: <m>).` |
| brak linii `SET portal` w `Config.wtf` | `No SET portal line in <path>.` |
| realm albo frakcja bez domu w `/houses` | `No auction house for realm "<realm>" (<faction>). Houses: <labels>.` |
| Umbral Market nie odpowiada albo HTTP ≥ 400, jest cache | wynik z cache plus linia `Prices from cache, fetched <czas>; Umbral Market returned <status>.` |
| to samo, cache brak | `Umbral Market unavailable (<status>) and no cached prices.` |
| wiki nie odpowiada | `warcraft.wiki.gg unavailable (<status>).` |

`<status>` to `HTTP <kod>`, `timeout` albo `network error`; dla wiki także
`API error <kod>`, gdy MediaWiki zwraca `error` przy HTTP 200.

## 4. Kontrakty zewnętrzne

### 4.1 Addon `WowMcp` (SavedVariables)

Addon zbiera wszystkie dane postaci; serwer nie czyta SavedVariables innych
addonów (D7). Katalog `addon/WowMcp/` w repo: `WowMcp.toc` i `WowMcp.lua`.
Plik `.toc`:

```
## Interface: 16001
## Title: WowMcp
## Version: 1.0.0
## SavedVariablesPerCharacter: WowMcpCharDB
WowMcp.lua
```

Addon zbiera sekcje przy zdarzeniach, poza walką, jak Sylvanai (§7 F1):

| Sekcja | Zdarzenia |
|---|---|
| `basics` | `PLAYER_ENTERING_WORLD`, `PLAYER_MONEY`, `PLAYER_XP_UPDATE`, `PLAYER_LEVEL_UP` |
| `professions` | `PLAYER_ENTERING_WORLD`, `SKILL_LINES_CHANGED` |
| `gear` | `PLAYER_ENTERING_WORLD`, `PLAYER_EQUIPMENT_CHANGED` |
| `bags` | `PLAYER_ENTERING_WORLD`, `BAG_UPDATE_DELAYED`, `GET_ITEM_INFO_RECEIVED` dla przedmiotu bez `sell` |
| `quests` | `PLAYER_ENTERING_WORLD`, `QUEST_LOG_UPDATE` |
| `bank` | `BANKFRAME_OPENED`; przy otwartym banku `PLAYERBANKSLOTS_CHANGED`, `BAG_UPDATE` dla zakładek banku i `GET_ITEM_INFO_RECEIVED`; `BANKFRAME_CLOSED` zapisuje oczekującą zmianę od razu |
| wszystkie poza `bank` | `PLAYER_REGEN_ENABLED` (koniec walki) |

Zdarzenie oznacza sekcje, a addon zbiera je 1 s później (`C_Timer.After`), bo
`QUEST_LOG_UPDATE` i `BAG_UPDATE` przychodzą seriami. `PLAYER_LOGOUT` nie jest
rejestrowany: przy wyjściu z gry API zwraca zera i puste listy (D27). Torby to
`Enum.BagIndex` 0–4 i `ReagentBag`, bank to zakładki
`Enum.BagIndex.CharacterBankTab_1`…`_9`; profesje to
`C_SkillInfo.GetSkillLineInfoByID` dla 12 id profesji.

Przy `InCombatLockdown() == true` addon nic nie zbiera; sekcja zachowuje
poprzednią wartość. Sekcja, której API nie da się odczytać w ogóle, też zachowuje
poprzednią wartość; `bank` zostaje `nil`, dopóki żadna zakładka nie została
zeskanowana. `taken_at` to czas ostatniego zbierania dowolnej sekcji.
Każde wywołanie API jest owinięte w `pcall`; pole, którego nie udało się
odczytać, zostaje `nil`. Gra zapisuje stan tylko przy `/reload` i wylogowaniu,
do pliku `WTF/Account/<konto>/<realm>/<postać>/SavedVariables/WowMcp.lua`.

Schemat `WowMcpCharDB`, wersja 1 (`test/fixtures/WowMcp.lua` to wzorcowy plik):

```lua
WowMcpCharDB = {
  version = 1,
  taken_at = 1797079049,            -- unix s, time()
  basics = { name, realm, level, class, race, faction, xp, xp_max, rested_xp, money },
  professions = { { name, rank, max_rank } },
  gear = { { slot, id, link, ilvl } },
  bags = { { bag, slot, id, link, count, bound, sell } },
  bank = { taken_at, items = { { bag, slot, id, link, count, bound, sell } } },
  quests = { { id, title, level, complete, objectives = { { text, have, need, done } } } },
}
```

`money` i `sell` w miedziakach; `sell` to cena u vendora za sztukę
(`C_Item.GetItemInfo`, 11. wartość, D21). `realm` to etykieta domu z `/houses`
(D26); `rested_xp` jest `nil`, gdy postać nie ma rested XP. Wzorzec funkcji API do zbierania pól:
addon Sylvanai (MIT, `addon/Sylvanai/{Character,Gear,Items,Quests}.lua`).

### 4.2 Pliki gry

- Katalog gry: zmienna `WOW_FOREVER_DIR`, domyślnie
  `~/games/battlenet/drive_c/Program Files (x86)/World of Warcraft/_forever_`
  (`pc`).
- Region: `SET portal "EU"` z `WTF/Config.wtf`, zamieniony na małe litery (`eu`).
- Snapshoty postaci: każdy plik pasujący do
  `WTF/Account/*/*/*/SavedVariables/WowMcp.lua`; nazwy konta i katalogów nie są
  zapisane w kodzie.
- Parser SavedVariables czyta podzbiór Lua, który pisze gra: przypisania
  globalne, tabele z kluczami `["tekst"]` i `[liczba]`, listy, napisy z escape'ami
  Lua (w tym `\r` i `\ddd`), liczby, `true`/`false`/`nil`, komentarze `--`
  i `--[[ … ]]`. Nie wykonuje Lua.
  Limit 8 MiB na plik i 64 poziomy zagnieżdżenia; przekroczenie albo błąd składni
  → plik pominięty z ostrzeżeniem w `list_characters`
  (`test/savedvariables.test.ts`).
- Plik jest czytany ponownie, gdy zmieni się jego `mtime`.

### 4.3 QuestieDB

Źródło: `Interface/AddOns/QuestieDB/QuestieDB_Forever.toc` (18 MB, sprawdzone
2026-12-12 na `pc`). Dane to linie `## X-<Encja>-<id>-<pole>: <base64>` dla encji
`Quest`, `Npc`, `Item`, `Object`:

- `X-<Encja>-IDS` – lista id: base64 → zlib (inflate) → CBOR; serwer jej nie
  czyta, listę id daje zbiór kluczy `-S` (D18). Wartość `~N~` oznacza, że treść
  jest podzielona na klucze `-1` … `-N` do sklejenia przed dekodowaniem
  (dotyczy każdego klucza).
- `X-<Encja>-<id>-S` – pola skalarne: base64 → CBOR (bez kompresji), mapa
  indeks pola → wartość; napisy są ciągami bajtów UTF-8; klucz `p` to maska bitowa
  obecności pól tabelowych.
- `X-<Encja>-<id>-<indeks>` – jedno pole tabelowe: base64 → CBOR.
- Indeksy pól: `src/meta/{quest,npc,item,object}Meta.lua` (`keys`), np. Quest:
  1 `name`, 2 `startedBy`, 3 `finishedBy`, 4 `requiredLevel`, 5 `questLevel`,
  8 `objectivesText`, 12 `preQuestGroup`, 13 `preQuestSingle`,
  17 `zoneOrSort`, 22 `nextQuestInChain`; Npc: 1 `name`, 4–5 poziom,
  7 `spawns`, 9 `zoneID`, 10–11 questy, 14 `subName`; Item: 1 `name`,
  2 `npcDrops`, 3 `objectDrops`, 5 `startQuest`, 9 `itemLevel`,
  10 `requiredLevel`, 14 `vendors`, 15 `relatedQuests`.
- Nazwy stref: symbole `NAZWA = id` z `src/corrections/enum/zones.lua`,
  `ASHENVALE` → „Ashenvale” (podkreślenia na spacje, wielka litera na początku
  słowa); id ujemne i nieznane → `zone <id>` (§7 F6).
- Kontrakt: `## X-Contract-Version` 5 albo nowszy, jeśli
  `config.minSupportedContract` z `src/config.lua` QuestieDB jest ≤ 5 (D28);
  QuestieDB 1.1.13 (kontrakt 6, minimum 1) sprawdzony 2026-12-12.

Dekoder CBOR obsługuje typy główne 0–5 i 7 (bez tagów); `test/questie.test.ts`
dekoduje próbkę wyciętą z prawdziwego pliku.

### 4.4 Umbral Market

Baza `https://umbralmarket.com/api/forever/v1`; opis: `openapi.json` pod
`https://umbralmarket.com/forever/openapi.json` i
`https://umbralmarket.com/forever/developers.txt`. Ceny w miedziakach za sztukę;
`minp` najniższy buyout, `mkt` średnia z najtańszych 15% sztuk, `med` mediana.

| Endpoint | Do czego | Cache (D11) |
|---|---|---|
| `/houses?region=` | realm i frakcja → id domu | do `updated` + 3600 s |
| `/items?region=&set=&faction=` | ceny i nazwy całego domu (~30 000 wierszy, `fields` + `rows`) | do `ts` + 3600 s |
| `/history/{id}?region=&house=&period=` | historia jednego przedmiotu | 3600 s od pobrania |
| `/recipes?profession=` | receptury, reagenty, `skill/yellow/grey` | 24 h od pobrania |

Po wygaśnięciu wpisu, którego `ts` się nie zmienił (Blizzard jeszcze nie
opublikował domu), kolejna próba najwcześniej po 600 s. Cache na dysku:
`$XDG_CACHE_HOME/wow-mcp/umbral/` (domyślnie `~/.cache/wow-mcp/umbral/`), jeden
plik JSON na URL, z czasem pobrania, nazwany ścieżką i zapytaniem URL z `_`
zamiast innych znaków (`items_region_eu_set_B_faction_alliance.json`). Zapis
przez plik tymczasowy i `rename`; plik, którego nie da się sparsować, liczy się
jak brak cache. Równoległe zapytania o ten sam URL w jednym procesie dzielą
jedno pobranie. Zapytania: `User-Agent: wow-mcp/<wersja>`,
`Accept-Encoding: gzip`, timeout 15 s. HTTP 429 → bez ponawiania w tym wywołaniu,
cache albo błąd z §3.4.

### 4.5 warcraft.wiki.gg

`https://warcraft.wiki.gg/api.php` z `format=json&formatversion=2`:
- wyszukiwanie: `action=query&list=search&srsearch=<q>&srlimit=<limit>`,
- tekst: `action=query&prop=extracts&explaintext=1&redirects=1&titles=<tytuł>`.

Ten sam `User-Agent`, timeout 15 s, bez cache.

### 4.6 Uruchomienie

- `npm run build` (`tsc` do `dist/`), start: `node dist/index.js`, transport
  stdio (D6).
- Rejestracja w Claude Code:
  `claude mcp add wow-mcp -- node <repo>/dist/index.js`.
- Licencja: MIT w `LICENSE`; `test/fixtures/questie/` na GPL-3.0 z własnym
  plikiem `LICENSE` (D13).
- Zależności: `@modelcontextprotocol/sdk` 1.x (D4), `zod`; Node ≥ 24. Importy:
  `McpServer` z
  `@modelcontextprotocol/sdk/server/mcp.js`, `StdioServerTransport` z
  `@modelcontextprotocol/sdk/server/stdio.js` (§7 F9).
- Instalacja addona (Maciej, przy wyłączonej grze): dowiązanie
  `Interface/AddOns/WowMcp` → `<repo>/addon/WowMcp` (§7 F2).

## 5. Architektura

Jeden proces Node uruchamiany przez klienta MCP. Moduły:

- `src/game/` – katalog gry, `Config.wtf`, parser SavedVariables, wybór postaci.
- `src/questie/` – czytnik `.toc`, dekoder CBOR, indeks nazw. Plik 18 MB jest
  czytany przy pierwszym wywołaniu narzędzia z QuestieDB, a indeks nazw
  (wszystkie wiersze `-S`) trzymany w pamięci do końca procesu.
- `src/umbral/` – klient HTTP z cache dyskowym (§4.4).
- `src/wiki/` – klient MediaWiki.
- `src/http.ts` – wspólne zapytanie HTTP (`fetchJson`: `User-Agent`, timeout
  15 s, status błędu) dla Umbral Market i wiki.
- `src/pricing.ts` – wybór domu, wiersza ceny, wycena pozycji i receptur.
- `src/tools/` – narzędzia z §3; tu dzieje się łączenie źródeł.

Przepływ: gra pisze SavedVariables przy `/reload` → serwer czyta plik przy
wywołaniu narzędzia → dokleja QuestieDB (lokalnie) i ceny (cache albo
Umbral Market).

## 6. Inwarianty i ograniczenia

- Serwer nie zapisuje niczego w `WOW_FOREVER_DIR`; otwiera pliki tylko do odczytu.
- Nie czyta pamięci procesu gry ani obrazu ekranu.
- Każda odpowiedź z ceną Umbral Market zawiera linię
  `Data by Umbral Market: https://umbralmarket.com/forever` i link do strony
  każdego przedmiotu; dane nie są udostępniane dalej jako własny feed cen.
- `/items` jednego domu pobierany najwyżej raz na 600 s, a w ciągu 3600 s od
  `ts` domu wcale (§4.4); ceny wielu przedmiotów zawsze z `/items`, nigdy pętlą
  po `/item/{id}`. Limit API: 200 zapytań na minutę na IP i endpoint.
- `User-Agent` zawiera nazwę narzędzia i wersję, bez danych kontaktowych.
- Każda odpowiedź z danymi postaci podaje czas i wiek snapshotu (§3.1).
- Repo jest publiczne (D10): fixture'y w `test/fixtures/` nie zawierają imion
  postaci, nazwy gildii ani id konta; próbki QuestieDB leżą w
  `test/fixtures/questie/` z plikiem `LICENSE` (GPL-3.0) i wskazaniem źródła;
  odpowiedzi Umbral Market w fixture'ach mają najwyżej 20 wierszy i zachowują
  pole `attribution`. `README.md` zawiera link „Data by Umbral Market” do
  `https://umbralmarket.com/forever`.

## 7. Punkty otwarte

### Flagi

1. **F1 Bank niesprawdzony w grze.** Snapshot z gry (2026-12-12, `pc`) potwierdził
   `basics`, profesje, ekwipunek, torby, questy i `sell` (D21); `realm` wymagał
   zestawu reguł (D26), a `PLAYER_LOGOUT` dawał zera (D27). Zbieranie banku
   z zakładek `CharacterBankTab_*` nie zostało jeszcze sprawdzone w grze.
2. **F2 Instalacja addona zapisuje w katalogu gry.** Robi ją Maciej przy
   wyłączonej grze. Nowy addon może wymagać pełnego restartu klienta; nie wiadomo
   też, czy Wine wczyta addon przez dowiązanie symboliczne (wtedy kopia).
3. **F3 Mapowanie realm → dom niepotwierdzone.** `/houses` zwraca
   `confirmed: false`; set `B` = PvE to założenie Umbral Market.
4. **F4 Warianty bez wystawionego sufiksu.** Przedmiot z torby z sufiksem, którego
   nikt nie wystawia, nie ma ceny AH, choć inne sufiksy tego przedmiotu ją mają.
5. **F5 Reagenty od vendora.** Reagent kupowany u vendora i rzadko wystawiany
   na AH nie ma ceny, więc receptura z nim nie dostaje zysku.
6. **F6 Nazwy stref.** Symbole z `zones.lua` nie zawsze dają nazwę z gry
   (apostrofy, nazwy instancji).
7. **F7 QuestieDB to wewnętrzny format addona.** Aktualizacja QuestieDB może
   zmienić kodowanie; kontrola `X-Contract-Version` zamienia to w czytelny błąd.
   Statyczne poprawki Forever są już wpisane w `.toc` (komentarz w
   `src/corrections/Forever/foreverQuestFixes.lua`); serwer nie czyta
   `support/Forever/DropTables/itemDropCorrections.lua` (16 KB), więc dropy mogą
   się różnić od tego, co pokazuje Questie. Kontrakt (D28) opisuje API QuestieDB
   w Lua, nie format `.toc`: zmiana formatu bez podbicia kontraktu da błąd
   dekodowania albo puste wyniki.
8. **F8 Wiki.** Strony opisują retail i Classic, nie Forever, więc wartości mogą
   pochodzić z innej wersji gry. `prop=extracts` gubi infoboksy i tabele (np. blok
   `Itemtip` na stronie Arcanite Bar).
9. **F9 SDK MCP.** Obok `@modelcontextprotocol/sdk` 1.32.2 (tag `latest`) jest
   `@modelcontextprotocol/server` 2.5.0 z innymi ścieżkami importu
   (`@modelcontextprotocol/server/stdio`); dokumentacja w context7 pokazuje już v2.
   Implementacja trzyma się D4 i importów z §4.6.

## 8. Weryfikacja

`scripts/smoke.ts` uruchamia serwer przez `StdioClientTransport` z SDK
i wywołuje jedno narzędzie: `npm run smoke -- <narzędzie> '<argumenty JSON>'`.

1. `npm run build` kończy się bez błędów.
2. `npm test` (`node --test`) przechodzi: parser SavedVariables, dekoder QuestieDB,
   wycena z wariantami i zysk z receptury, wybór postaci i domu, narzędzia postaci
   i zgodność snapshotu z gry ze schematem §4.1, na fixture'ach z `test/fixtures/`,
   bez sieci. Addon: `nix shell nixpkgs#lua5_1 -c luac -p addon/WowMcp/WowMcp.lua`
   i `nix shell nixpkgs#lua5_1 -c lua addon/test/run.lua` (atrapy API).
3. Po `/reload` w grze `npm run smoke -- get_character '{}'` pokazuje postać
   i wiek snapshotu poniżej 5 min.
4. `npm run smoke -- inventory_value '{}'` pokazuje sumę i linię
   `Data by Umbral Market`; drugie wywołanie w ciągu 10 min nie zmienia czasu
   pobrania w pliku cache `/items` w `~/.cache/wow-mcp/umbral/`.
5. `npm run smoke -- lookup_quest '{"query":"sharptalon"}'` zwraca quest 2 z §3.3.
6. W Claude Code po `claude mcp add`: pytanie „ile warte są moje torby?” kończy
   się wywołaniem `inventory_value` i odpowiedzią z kwotą.
