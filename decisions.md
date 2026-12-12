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
