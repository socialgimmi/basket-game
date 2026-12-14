# Basket GM

Gioco manageriale di pallacanestro europea nel browser, interamente lato client
(TypeScript + Vite + React + Zustand, salvataggi in IndexedDB). Nato dal motore di
Calcio GM, del quale mantiene impostazione grafica e struttura, è stato riscritto per il
basket: ruoli, attributi, partite, calendari, playoff e coppe seguono la realtà del
basket europeo. Si gestisce un club europeo; la NBA esiste come lega simulata dal
computer, con cui i club europei si scambiano giocatori.

## Avvio

```bash
npm install
npm run dev      # server di sviluppo
npm test         # test del motore (Vitest)
npm run lint     # ESLint
npm run build    # type-check + build di produzione
```

## Il mondo

**Campionati.** 17 campionati europei in 8 paesi (268 club) più la NBA (30 franchigie),
circa 5.000 giocatori tra rose e vivai, tutti simulati insieme. L'Italia ha tre livelli, gli altri paesi due:

| Paese | Campionato | Squadre | Formula |
| --- | --- | --- | --- |
| Italia | Serie A | 16 | 30 giornate, playoff scudetto a 8 (quarti e semifinali al meglio delle 5, finale al meglio delle 7) |
| Italia | Serie A2 | 20 | 1ª promossa direttamente, playoff promozione dalla 2ª alla 9ª |
| Italia | Serie B Nazionale | 18 | 1ª promossa direttamente, playoff promozione 3-3-5 dalla 2ª alla 9ª |
| Spagna | Liga ACB / Primera FEB | 18 / 18 | playoff ACB 3-5-5; playoff de ascenso |
| Francia | Élite / Élite 2 | 16 / 18 | playoff 3-5-5; playoff Élite 2 |
| Germania | Bundesliga / ProA | 18 / 18 | play-in per i posti 7-10, playoff al meglio delle 5 |
| Turchia | Super Lig / TBL | 16 / 16 | playoff 3-5-7; playoff TBL |
| Grecia | Basket League / Elite League | 12 / 12 | playoff 3-5-5; playoff Elite League |
| Lituania | LKL / NKL | 10 / 12 | quattro giri (36 giornate), playoff 3-5-5; playoff NKL |
| Balcani | Lega Adriatica / Lega Adriatica 2 | 16 / 14 | club di Serbia, Croazia, Slovenia, Montenegro, Bosnia e Macedonia del Nord |
| Stati Uniti | NBA | 30 | solo CPU: 82 partite, due conference, playoff a 16 al meglio delle 7 |

Italia, Spagna, Francia, Germania e Turchia: due retrocessioni e una promozione diretta,
più la vincitrice dei playoff di seconda divisione (lo stesso tra Serie A2 e Serie B
Nazionale). Grecia, Lituania e Lega Adriatica: una retrocessione, sale la vincitrice dei
playoff. Il titolo si assegna solo ai playoff: la prima della stagione regolare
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

**Nazionalità.** Paesi europei, Stati Uniti e alcune nazioni con tradizione nel basket
europeo (Canada, Australia, Argentina, Brasile, Repubblica Dominicana, Nigeria, Senegal,
Mali, Camerun). Gli americani sono la maggioranza in NBA e una presenza abituale nei
club europei.

## NBA

La NBA non si gestisce: le 30 franchigie (nomi di città generici, conference Est e
Ovest) giocano la loro stagione da 82 partite e i playoff in automatico. La pagina NBA
mostra classifiche, internazionali in NBA, movimenti NBA ↔ Europa e albo d'oro.

Gli scambi con l'Europa avvengono in estate (`src/engine/nba/`):

- **Europa → NBA.** Le franchigie hanno molto più denaro dei club europei: ogni estate
  firmano 3-8 stelle (OVR ≥ 79) o prospetti giovani di grande potenziale, pagando la
  clausola di uscita. Se il giocatore è del club dell'utente, arriva un'offerta in
  Trattative invece del trasferimento automatico.
- **NBA → Europa.** I giocatori tagliati (OVR ≥ 68) firmano con club europei dove
  avrebbero minuti. Chi lascia la NBA accetta quasi sempre un taglio di stipendio
  (tra il 20% e il 60%, ma mai sotto ciò che chiederebbe in Europa); la scheda del
  giocatore mostra la voce «Ex NBA» con il taglio.
- **Dal mercato.** Si possono cercare giocatori NBA (filtro «NBA» in Cerca giocatori):
  i comprimari costano poco (buyout), i titolari moltissimo.

## Fisico

Ogni giocatore ha altezza e peso, generati in modo realistico per ruolo (i giovani sono
più leggeri, dopo i 29 anni si mette su peso). Il fisico modifica gli attributi effettivi
in partita e quindi l'OVR, in modo diverso per ruolo (`PHYSICAL` in `config.ts`, al
massimo ±8 punti per attributo):

- **Altezza**: rispetto alla media del ruolo aiuta rimbalzi, stoppate e difesa, ma
  rallenta. Pesa poco per gli esterni, molto per i centri.
- **Peso**: rispetto al peso tipico per l'altezza e il ruolo dà forza e gioco in post,
  ma toglie velocità, atletismo e resistenza. Un play pesante perde più di quanto guadagna,
  un centro robusto ne trae vantaggio.

La scheda del giocatore mostra accanto a ogni attributo il bonus o malus fisico.

## Giocatori

- **Ruoli e posizioni**: esterni (playmaker PM, guardia G), ali (ala piccola AP, ala grande
  AG), centri (C). Ogni giocatore ha una posizione naturale e può averne imparate altre;
  fuori ruolo rende meno (matrice `POSITION_FIT`).
- **Attributi** (18): velocità, atletismo, resistenza, forza, finalizzazione, gioco in
  post, tiro dalla media, da tre, tiri liberi, palleggio, passaggio, difesa sul
  perimetro, difesa interna, palle rubate, stoppate, rimbalzi, intelligenza cestistica,
  freddezza. OVR pesato per posizione, comprensivo del fisico.
- **Rose** da 12-15 giocatori, vivaio, prestiti dei giovani, crescita e declino con l'età.
- **Economia** sulla scala del basket europeo: un giocatore da 70 guadagna circa 270 mila
  euro lordi l'anno in Serie A, le stelle dell'Eurolega 2-5 milioni; stipendi e valori
  scalano con l'economia di ogni campionato. Ricavi da biglietti, sponsor, TV, premi
  europei e contributo della proprietà.

## Svincolati

I giocatori senza contratto si possono ingaggiare in qualsiasi momento, anche a mercato
chiuso (`src/engine/market/freeAgents.ts`, parametri in `FREE_AGENCY`):

- **Club CPU.** Ogni giorno di mercato estivo e ogni giornata di campionato i club
  valutano gli svincolati che entrerebbero nella loro rotazione (tra i primi 8 della
  rosa; per i giovani conta anche il potenziale). Se la rosa è piena o manca spazio nel
  monte ingaggi, il club libera il suo giocatore più debole. Il giocatore sceglie il
  club più prestigioso tra quelli interessati.
- **Richieste.** Uno svincolato chiede ciò che vale nel campionato del club, non il suo
  vecchio stipendio. Le pretese scendono durante l'estate e poi di giornata in giornata
  nella stagione. Se nessuno può pagarlo per intero accetta un ingaggio ridotto, e ancora
  di più per un ruolo da protagonista.
- **Conti.** I club firmano svincolati restando sotto il 92% del budget ingaggi. Un club
  in rosso può solo sostituire un giocatore con uno che non costa di più.
- **NBA.** In estate le franchigie sostituiscono il loro giocatore più debole con uno
  svincolato migliore.
- **Ritiro.** Chi resta senza squadra per un'intera stagione lascia il basket
  professionistico (sempre se ha OVR sotto 50).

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
    leagues/           i 17 campionati europei e la NBA, promozioni e retrocessioni
    nba/               stagione NBA, playoff, mercato estivo NBA ↔ Europa, stipendi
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

Formato versione 101. I salvataggi della prima versione di Basket GM (100) e quelli della
versione calcio non sono compatibili e vengono rifiutati con un messaggio.
