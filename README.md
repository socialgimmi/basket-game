# Basket GM

Gioco manageriale di pallacanestro europea nel browser, interamente lato client
(TypeScript + Vite + React + Zustand, salvataggi in IndexedDB). Nato dal motore di
Calcio GM, del quale mantiene impostazione grafica e struttura, è stato riscritto per il
basket: ruoli, attributi, partite, calendari, playoff e coppe seguono la realtà del
basket europeo. Non ci sono NBA né campionati o club statunitensi.

## Avvio

```bash
npm install
npm run dev      # server di sviluppo
npm test         # test del motore (Vitest)
npm run lint     # ESLint
npm run build    # type-check + build di produzione
```

## Il mondo

**Campionati.** 12 campionati in 8 paesi, 192 club e circa 2.600 giocatori, tutti
simulati insieme:

| Paese | Campionato | Squadre | Formula |
| --- | --- | --- | --- |
| Italia | Serie A | 16 | 30 giornate, playoff scudetto a 8 (quarti e semifinali al meglio delle 5, finale al meglio delle 7) |
| Italia | Serie A2 | 16 | 1ª promossa direttamente, playoff promozione dalla 2ª alla 9ª |
| Spagna | Liga ACB / Primera FEB | 18 / 18 | playoff ACB 3-5-5; playoff de ascenso |
| Francia | Élite / Élite 2 | 16 / 18 | playoff 3-5-5; playoff Élite 2 |
| Germania | Bundesliga / ProA | 18 / 18 | play-in per i posti 7-10, playoff al meglio delle 5 |
| Turchia | Super Lig | 16 | playoff 3-5-7 |
| Grecia | Basket League | 12 | playoff 3-5-5 |
| Lituania | LKL | 10 | quattro giri (36 giornate), playoff 3-5-5 |
| Balcani | Lega Adriatica | 16 | club di Serbia, Croazia, Slovenia, Montenegro, Bosnia e Macedonia del Nord |

Due retrocessioni e una promozione diretta per paese, più la vincitrice dei playoff di
seconda divisione. Il titolo si assegna solo ai playoff: la prima della stagione regolare
ha il vantaggio del campo.

**Coppe nazionali.** Final Eight a sede unica tra le prime otto del girone d'andata della
massima serie (Final Four a quattro squadre nei paesi che usano quella formula): quarti,
semifinali e finale in tre giorni consecutivi a metà stagione, partite secche in campo
neutro.

**Coppe europee.** Tre competizioni, con formule ricalcate su quelle reali e nomi
generici:

- **Eurolega**: 18 club in un girone unico (34 giornate), play-in per i posti 7-10, quarti
  al meglio delle 5 e Final Four in campo neutro con finale per il terzo posto.
- **Eurocoppa**: 20 club in due gironi da 10, ottavi, quarti e semifinali secche, finale
  al meglio delle 3.
- **Champions di basket**: 32 club in 8 gironi da 4, ottavi e quarti al meglio delle 3,
  Final Four.

I posti sono assegnati per paese (Eurolega ai club con la licenza, cioè la reputazione
più alta). Le partite europee si giocano in settimana (giornate x.5) e pagano premi di
partecipazione, per vittoria e per turno raggiunto.

**Nazionali.** Finestre FIBA durante la stagione (qualificazioni e amichevoli, 12
convocati), EuroBasket, Coppa del Mondo e torneo olimpico in estate secondo il ciclo
quadriennale, ranking Elo.

**Nomi e diritti.** Club con nomi geografici e suffissi generici, colori e stemmi
generati; giocatori con nomi inventati e volti disegnati da un generatore SVG originale.
Le competizioni europee usano nomi generici. È una scelta prudente, non un parere legale.

**Nazionalità.** Paesi europei più alcune nazioni con tradizione nel basket europeo
(Canada, Australia, Argentina, Brasile, Repubblica Dominicana, Nigeria, Senegal, Mali, Camerun). Gli Stati Uniti sono esclusi per scelta;
per aggiungerli basta una riga in `REGIONS` (`src/engine/generator/regions.ts`), per
esempio `{ id: 'us', name: 'Stati Uniti', code: 'USA', style: 'english', weight: 6, flag: ... }`.

## Giocatori

- **Ruoli e posizioni**: esterni (playmaker PM, guardia G), ali (ala piccola AP, ala grande
  AG), centri (C). Ogni giocatore ha una posizione naturale e può averne imparate altre;
  fuori ruolo rende meno (matrice `POSITION_FIT`).
- **Attributi** (18): velocità, atletismo, resistenza, forza, finalizzazione, gioco in
  post, tiro dalla media, da tre, tiri liberi, palleggio, passaggio, difesa sul
  perimetro, difesa interna, palle rubate, stoppate, rimbalzi, intelligenza cestistica,
  freddezza. OVR pesato per posizione. Altezza realistica per ruolo.
- **Rose** da 12-15 giocatori, vivaio, prestiti dei giovani, crescita e declino con l'età.
- **Economia** sulla scala del basket europeo: un giocatore da 70 guadagna circa 270 mila
  euro lordi l'anno in Serie A, le stelle dell'Eurolega 2-5 milioni; stipendi e valori
  scalano con l'economia di ogni campionato. Ricavi da biglietti, sponsor, TV, premi
  europei e contributo della proprietà.

## Partite

Simulazione per possessi (circa 72 per squadra, 4 quarti da 10 minuti, supplementari da 5
fino al vincitore): tiri da due, da tre e liberi, assist, rimbalzi offensivi e difensivi,
palle perse e rubate, stoppate, falli (5 = uscita), espulsioni, rotazioni in base a
minuti e fatica, infortuni. Ne escono un tabellino completo (minuti, punti, tiri,
rimbalzi, assist, recuperi, perse, stoppate, falli, +/-, valutazione) e la cronaca.

Valori medi verificati dai test (`src/tests/match.test.ts`): circa 80 punti per squadra,
35-37% da tre, 75% ai liberi, vittorie in casa intorno al 58%, supplementari in circa il
5% delle partite.

**Tattiche.** Sei quintetti (classico, tre guardie, doppio play, small ball, jumbo, due
centri), stile dell'allenatore (equilibrato, perimetro, gioco interno, difensivo,
transizione, pressing), rotazione dalla panchina. L'allenamento cura intensità e focus
(attacco, difesa, rimbalzi, fisico, tattica).

## Struttura

```
src/
  engine/              logica pura (niente React/DOM), deterministica dato un seed
    config.ts          TUTTI i parametri di bilanciamento, commentati
    types.ts           modello dati (GameState serializzabile in JSON)
    positions.ts       le 5 posizioni, ruoli, compatibilità
    formations.ts      i quintetti
    generator/         nazioni e nomi, club, giocatori, mondo
    leagues/           i 12 campionati, promozioni e retrocessioni
    ai/lineup.ts       quintetto e panchina automatici
    match/             simulazione per possessi e tabellino
    league/            calendario, classifica (2 punti a vittoria, scontri diretti), giornate, playoff
    cup/               Final Eight nazionali
    europe/            coppe europee: qualificazione, gironi, play-in, serie, Final Four
    intl/              nazionali: finestre FIBA, tornei estivi, ranking
    finance/ market/ coach/ training/ youth/ progression/ season/
  ui/                  interfaccia React (stessa grafica di Calcio GM)
  tests/               test Vitest del motore
```

## Salvataggi

Formato versione 100. I salvataggi della versione calcio non sono compatibili e vengono
rifiutati con un messaggio.
