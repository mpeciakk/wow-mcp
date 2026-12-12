# Decyzje — wow-mcp

## D1 — Ceny z AH z Umbral Market, bez własnego klienta Blizzard API (2026-12-12) · przyjęta
Kontekst: Blizzard API dla Forever działa, ale jest nieudokumentowane (wiedza z forum, wątek 60334); dom to ~9 MB JSON.
Decyzja: ceny AH z darmowego JSON API Umbral Market.
Odrzucone: własny klient Blizzard API (`dynamic-forever-eu`, `/data/wow/ruleset/{id}/auctions/{houseId}`) — na razie.
Konsekwencje: zależność od zewnętrznego serwisu i jego warunków (atrybucja, limit 200/min).
Źródło: Maciej, „na razie b”.

## D2 — Własne MCP łączy ceny z resztą danych (2026-12-12) · przyjęta
Decyzja: wow-mcp sam woła JSON API Umbral Market i łączy ceny z danymi postaci (np. wartość toreb).
Odrzucone: podłączenie zdalnego MCP Umbral Market (`https://umbralmarket.com/forever/mcp`) obok — model musiałby sam łączyć dwa źródła.
Źródło: Maciej, „b”.

## D3 — Zakres v1 (2026-12-12) · przyjęta
Decyzja: (a) ceny z AH z Umbral Market: cena, historia, opłacalność craftu; (b) postać, eq, torby, questy z własnego addona przez SavedVariables, świeże po `/reload`; (d) QuestieDB i warcraft.wiki.gg.
Odrzucone: (c) live HP/mana/pozycja z combat logu; (e) Sylvanai zamiast własnego MCP.
Źródło: Maciej, „a, b, d”.

## D4 — TypeScript i `@modelcontextprotocol/sdk` (2026-12-12) · przyjęta
Decyzja: TypeScript i oficjalny SDK MCP, jak w `~/projects/warframe-mcp`.
Źródło: Maciej, „a” na propozycję sesji vaulta.

## D5 — Dane postaci po `/reload`, nie live (2026-12-12) · przyjęta
Kontekst: Maciej: „wolałbym żeby dane były live a nie po reloadzie, tak samo z AH (ale jeśli się nie da lub to skomplikowane to akceptuje)”.
Decyzja: dane postaci z SavedVariables, które gra zapisuje tylko przy `/reload` i wylogowaniu; ceny z AH tak świeże jak publikacja Blizzarda (co ~1 h).
Dlaczego: addony w Forever nie piszą na dysk w trakcie gry i nie widzą combat logu; odczyt pamięci procesu łamie regulamin.
Odrzucone: combat log (D3, opcja c), kod QR lub piksele z ekranu (szara strefa regulaminu, wątek 60275 bez odpowiedzi Blizzarda).
Źródło: Maciej (akceptacja), ograniczenia z notatki vaulta `wow-mcp`.

## D6 — Transport stdio, lokalnie na `pc` (2026-12-12) · przyjęta
Kontekst: serwer czyta pliki gry z dysku maszyny, na której gra jest zainstalowana.
Decyzja: jeden proces uruchamiany przez klienta MCP po stdio, na `pc`; inna maszyna przez `WOW_FOREVER_DIR`.
Odrzucone: stdio i HTTP (Express, port; dostęp z innej maszyny nie jest potrzebny), Docker i obraz w GHCR jak w warframe-mcp.
Źródło: Maciej, „a” na propozycję sesji vaulta.

## D7 — Własny addon zbiera wszystkie dane postaci (2026-12-12) · przyjęta
Kontekst: `Syndicator.lua` (Baganator) już zapisuje torby, bank, ekwipunek, złoto i pocztę każdej postaci; nie ma questów, poziomu, XP, profesji ani ceny u vendora.
Decyzja: addon `WowMcp` zbiera wszystkie sekcje sam; serwer nie czyta `Syndicator.lua`.
Dlaczego: jeden format pod kontrolą repo; własny addon i tak jest potrzebny.
Odrzucone: torby, bank, ekwipunek i złoto z `Syndicator.lua` (dwa parsery, cudzy format zmieniany z aktualizacjami Baganatora).
Źródło: Maciej, „a”.

## D8 — Wycena przedmiotów po `mkt` brutto (2026-12-12) · przyjęta
Decyzja: `inventory_value` liczy wartość AH jako `mkt` (średnia z najtańszych 15% sztuk) × liczba sztuk, bez prowizji i depozytu AH.
Dlaczego: `mkt` odpowiada na „ile to jest warte na rynku” i nie skacze przez jedną tanią aukcję.
Odrzucone: `minp` (zmienny przy małej liczbie aukcji), `mkt` minus prowizja AH (stawka Forever niesprawdzona).
Konsekwencje: suma zawyża to, co faktycznie wpadnie ze sprzedaży.
Źródło: Maciej, „a”.

## D9 — `craft_profit` po wszystkich recepturach profesji (2026-12-12) · przyjęta
Decyzja: ranking zysku obejmuje każdą recepturę profesji z `/recipes` Umbral Market, bez filtra po recepturach znanych postaci ani po jej poziomie umiejętności.
Dlaczego: zero kodu w addonie; lista pomaga też wybrać recepturę do kupienia.
Odrzucone: tylko znane receptury (sekcja addona zbierana przy otwartym oknie profesji, API niesprawdzone na Forever), oznaczanie receptur powyżej poziomu umiejętności postaci.
Konsekwencje: część wyników jest dla postaci nie do zrobienia.
Źródło: Maciej, „a”.

## D10 — Repo publiczne (2026-12-12) · przyjęta
Decyzja: repo wow-mcp jest publiczne na GitHubie; remote i push dopiero na polecenie Macieja.
Konsekwencje: fixture'y bez imion postaci, gildii i id konta; próbki QuestieDB z licencją GPL-3.0; odpowiedzi Umbral Market w fixture'ach skrócone, z atrybucją; README z linkiem „Data by Umbral Market”.
Odrzucone: tylko lokalnie bez remote (kopia wyłącznie w synchronizacji pc↔laptop), prywatne na GitHubie.
Źródło: Maciej, „c”.

## D11 — Cache cen Umbral Market na dysku (2026-12-12) · przyjęta
Kontekst: warunki Umbral Market: „one request per house per hour is enough”; klient MCP uruchamia osobny proces serwera na sesję.
Decyzja: odpowiedzi `/houses`, `/items`, `/history`, `/recipes` w plikach JSON w `$XDG_CACHE_HOME/wow-mcp/umbral/`, ważne według `ts` domu, z ponowną próbą najwcześniej po 600 s (§4.4 speca).
Odrzucone: cache tylko w pamięci (każda sesja pobierałaby dom od nowa).
Źródło: Maciej, „a”.

## D12 — Bank, profesje i cena u vendora w v1 (2026-12-12) · przyjęta
Kontekst: zakres D3 (b) wymienia postać, eq, torby i questy.
Decyzja: v1 zbiera też bank (przy otwartym banku), profesje (`name rank/max`) i cenę u vendora za sztukę (`sell`); `inventory_value` liczy bank i wartość u vendora.
Dlaczego: pełna odpowiedź na „ile warte są moje rzeczy”; przedmioty z bindem mają wartość u vendora.
Odrzucone: tylko profesje; dokładnie zakres D3.
Konsekwencje: więcej kodu w addonie przed próbą API w grze (F1 w specu).
Źródło: Maciej, „a”.

## D13 — Licencja MIT, fixture'y QuestieDB na GPL-3.0 (2026-12-12) · przyjęta
Kontekst: repo publiczne (D10); serwer czyta plik QuestieDB z dysku gracza i go nie rozpowszechnia, a próbki w fixture'ach pochodzą z QuestieDB (GPL-3.0).
Decyzja: kod na MIT; `test/fixtures/questie/` na GPL-3.0 z własnym plikiem `LICENSE`.
Odrzucone: GPL-3.0 na całe repo (pochodne muszą być otwarte), brak licencji (nikt nie może legalnie użyć kodu).
Źródło: Maciej, „a”.

## D14 — Odpowiedzi narzędzi po angielsku (2026-12-12) · przyjęta
Decyzja: tekst odpowiedzi narzędzi i komunikaty błędów są po angielsku.
Dlaczego: odpowiedź czyta model, a nazwy przedmiotów, questów i NPC w danych są angielskie.
Odrzucone: polski.
Źródło: Maciej, „po angielsku”.

## D15 — Kolejność budowy v1 (2026-12-12) · przyjęta
Decyzja: najpierw addon, potem części serwera niezależne od addona (parser, QuestieDB, ceny, wiki), na końcu narzędzia postaci na zanonimizowanym snapshocie z gry (`test/fixtures/WowMcp.real.lua`); brak snapshotu blokuje narzędzia postaci.
Odrzucone: serwer w całości na ręcznie napisanym fixturze (addon mógłby nie zostać załadowany w grze przed merge'em).
Konsekwencje: snapshot z gry wykrył pusty `realm` (D26) i zerowe dane przy wylogowaniu (D27).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D16 — TypeScript 7 i `node:test` bez builda (2026-12-12) · przyjęta
Decyzja: TypeScript 7.0.2, `module`/`moduleResolution` `nodenext`, importy względne z rozszerzeniem `.ts` i `rewriteRelativeImportExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`; testy `node --test` na plikach `.ts` uruchamianych bezpośrednio przez Node 24, bez builda i sieci.
Odrzucone: vitest i jest (nowa zależność), importy `.js` jak w warframe-mcp (nie działają przy uruchamianiu `.ts` bezpośrednio).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D17 — Dekoder CBOR i parser SavedVariables w repo (2026-12-12) · przyjęta
Decyzja: oba pisane w repo jako podzbiory z §4.2 i §4.3 speca.
Odrzucone: `cbor-x` i parser Lua z npm (nowe zależności dla kilkudziesięciu linii).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D18 — Fixture QuestieDB jako wycięte linie (2026-12-12) · przyjęta
Decyzja: `test/fixtures/questie/` zawiera dosłownie wycięte linie `## X-…` dla questu 2, NPC 12696, przedmiotu 12360 i ich odwołań, z `scripts/extract-questie-fixture.ts`; listę id encji daje zbiór kluczy `X-<Encja>-<id>-S`, więc nagłówki `IDS` (zlib) nie są czytane.
Odrzucone: cały plik 18 MB (rozmiar, licencja całości), dekodowanie `IDS` (nikt z niego nie korzysta).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D19 — Wariant przedmiotu z torby po `bkey` z linku (2026-12-12) · przyjęta
Kontekst: link „Scaled Leather Belt of the Champion” ma `numBonusIDs` 1 i bonus 12753, a w domu 111 `bkey` 12753 ma `sfx` „of the Champion” dla wielu przedmiotów.
Decyzja: wiersz ceny przedmiotu z torby to wiersz `/items` z tym samym `id` i `bkey` równym bonus ID z linku połączonym `:` (zero bonusów → `""`); brak takiego wiersza → brak ceny.
Odrzucone: dopasowanie po `name + " " + sfx` (zależy od tekstu nazwy).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D20 — Brak `sell` i `bound` w snapshocie (2026-12-12) · przyjęta
Decyzja: `sell` nil → pozycja poza sumą u vendora, liczona jako pozycja bez ceny u vendora; `bound` nil → `false`, jak w Syndicatorze.
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D21 — `sell` z 11. wartości `C_Item.GetItemInfo` (2026-12-12) · przyjęta
Kontekst: Auctionator `Source/Constants/ItemInfo.lua` ma `SELL_PRICE = 11` i działa na kliencie 16001.
Decyzja: addon bierze cenę u vendora z 11. wartości; snapshot z gry ma `sell` 30 dla Lesser Mana Potion.
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D22 — Dom aukcyjny z postaci (2026-12-12) · przyjęta
Decyzja: `price_check`, `price_history`, `craft_profit`, `inventory_value` i cena w `lookup_item` biorą dom z realmu i frakcji postaci wybranej jak w §3.1; bez snapshotu narzędzia cenowe zwracają błąd `No WowMcp data found…`, a `lookup_item` pokazuje część z QuestieDB i to zdanie zamiast ceny.
Odrzucone: domyślny dom bez postaci (nowa konfiguracja, której nikt nie zamówił).
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D23 — Progi wieku snapshotu (2026-12-12) · przyjęta
Decyzja: `N min ago` poniżej 120 minut, `N h ago` poniżej 48 godzin, potem `N days ago`.
Źródło: plan `.flow/plans/2026-12-12-wow-mcp-v1.md`, zatwierdzony przez Macieja.

## D24 — Cena po nazwie albo id bez wiersza bez sufiksu (2026-12-12) · przyjęta
Kontekst: 1605 przedmiotów w domu 111 ma tylko wiersze z sufiksem.
Decyzja: `price_check` i `lookup_item` dla takiego przedmiotu piszą `no unsuffixed listing`, a pod spodem warianty (`sfx`, `mkt`) malejąco po `mkt`, najwyżej 10, i `+N more`; `inventory_value` wycenia egzemplarz z torby tylko `mkt` jego wariantu (D19).
Odrzucone: sam brak ceny.
Źródło: sesja vaulta `obsidian-f5` na polecenie Macieja.

## D25 — Pozycje toreb sumowane po `id` i `bkey` (2026-12-12) · przyjęta
Kontekst: link w Forever zawiera poziom postaci przy skanie, więc ten sam przedmiot z bonusem 12753 ma w `Syndicator.lua` linki z poziomem 32 i 34.
Decyzja: `get_inventory` i `inventory_value` sumują po `id`, `bkey` (D19) i `bound`; sufiks niesie bonus ID, więc warianty się nie zlewają, a egzemplarz związany i niezwiązany to dwie pozycje.
Odrzucone: sumowanie po linku (duplikaty jednego przedmiotu).
Źródło: sesja vaulta `obsidian-f5` na polecenie Macieja; `bound` w kluczu – ruling Task 6.

## D26 — `basics.realm` to etykieta domu z zestawu reguł (2026-12-12) · przyjęta
Kontekst: Forever ma imiona unikalne w całym regionie; snapshot z gry o 15:39 miał `realm = ""` z `GetRealmName()`. Syndicator (`Tracking/Initialize.lua`) w tym trybie bierze nazwę zestawu reguł z `C_GameRules` i zapisał `PvE`.
Decyzja: gdy `RegionalUniqueNamesEnabled()`, addon zapisuje etykietę z `/houses`: `Roleplay PvP`, `PvP`, `Roleplay`, `Hardcore` albo `PvE`, według aktywnych reguł; inaczej `GetRealmName()`.
Odrzucone: `GetNormalizedRealmName()` (pusty tak samo), dopasowanie po polu `ruleset` z `/houses` (zmiana kontraktu serwera bez zysku).
Konsekwencje: `Hardcore` nie ma domu w `/houses`, więc narzędzia cenowe zwracają błąd z §3.4.
Źródło: ruling Task 6, snapshot z gry o 15:58 ma `realm = "PvE"`.

## D27 — Addon nie zbiera przy `PLAYER_LOGOUT` (2026-12-12) · przyjęta
Kontekst: snapshot zapisany o 15:46 po wyjściu z gry miał `money`, `xp`, `xp_max` i poziomy questów równe 0 oraz puste `professions`, `gear` i cele questów; nadpisał dane z `/reload` o 15:39.
Decyzja: `PLAYER_LOGOUT` nie jest rejestrowany; sekcje zbiera się 1 s po zdarzeniu z §4.1, a gra zapisuje ostatni stan przy `/reload` i wylogowaniu.
Odrzucone: zbieranie przy `PLAYER_LOGOUT` tylko sekcji oczekujących (przy wyjściu z gry czytają te same puste wartości).
Konsekwencje: zmiana z ostatniej sekundy przed `/reload` albo wylogowaniem nie trafia do pliku.
Źródło: Maciej, „akceptuje brak logout”.

## D28 — Kontrakt QuestieDB jako zakres (2026-12-12) · przyjęta
Kontekst: QuestieDB zaktualizował się w grze do 1.1.13 z `X-Contract-Version: 6` i `config.minSupportedContract = 1`; czytnik dekoduje ten plik bez zmian. `src/api.lua` QuestieDB (ADR 0003 D12) definiuje kontrakt jako zakres: konsument starszego kontraktu działa przy wydaniach, które tylko dodają.
Decyzja: serwer przyjmuje kontrakt 5 albo nowszy, gdy `config.minSupportedContract` z `src/config.lua` QuestieDB jest ≤ 5.
Odrzucone: lista 5 i 6 (następne wydanie znów blokuje narzędzia), równość 5.
Konsekwencje: kontrakt opisuje API w Lua, nie format `.toc`; zmiana formatu bez podbicia kontraktu da błąd dekodowania albo puste wyniki (F7).
Źródło: Maciej, „1”.
