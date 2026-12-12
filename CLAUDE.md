## Dokumentacja projektu

`spec.md` opisuje, czym projekt jest teraz: cel, zachowanie, kontrakty,
inwarianty, punkty otwarte i jak to zweryfikować. Przeczytaj go w całości
przed zmianą i zanim zapytasz użytkownika o coś, co spec może rozstrzygać.
`decisions.md` obok niego to log decyzji: dlaczego tak, co odrzucono.

- Zmiana zachowania opisanego w specu aktualizuje spec razem z kodem (w runie:
  jednym commitem po ostatnim tasku); nieaktualny spec szkodzi bardziej niż brak.
- „(D7)” w specu odsyła do wpisu w `decisions.md` — przeczytaj go, zanim
  zmienisz to miejsce. Zmianę sprzeczną z decyzją najpierw uzgodnij
  z użytkownikiem, potem dopisz nowy wpis (następny numer po ostatnim
  `## D`) i zmień status starego; treści starego wpisu nie przepisuj.
- Spec opisuje stan, nie historię ani pracę: bez uzasadnień, changelogu, TODO, tasków.
- Numery sekcji (§N) i decyzji (DN) są stałe. Kod cytuj ścieżką i symbolem.
