import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { EUROPE } from '../../engine/config';
import { EURO_BY_ID, EURO_COMPS, EURO_FORMATS, euroFixtures, euroTies, groupTables, leaguePhaseTable, STAGE_LABEL, teamEuroComp } from '../../engine/europe/europe';
import type { Zone } from '../../engine/leagues/leagues';
import { perGame, topScorers } from '../../engine/league/stats';
import type { Fixture, PlayoffRecord } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { Bracket } from '../components/Bracket';
import { FixtureRow } from '../components/FixtureRow';
import { PlayerLink, TeamLink } from '../components/Links';
import { Card, PageHead, Tabs } from '../components/Page';
import { StandingsTable } from '../components/StandingsTable';
import { dec, money, ppgLabel, seasonLabel } from '../format';

/** Label of a day of games: regular-season round or knockout game. */
function dayLabel(fs: Fixture[], groups: boolean): string {
  const f = fs[0];
  if (!f.stage || f.stage === 'lp') return `${groups ? 'Fase a gironi' : 'Stagione regolare'} · giornata ${f.round}`;
  const stages = [...new Set(fs.map((x) => (x.stage === 'f' && x.tie === 1 ? 'Finale 3º posto' : STAGE_LABEL[x.stage!])))].join(' e ');
  const legs = [...new Set(fs.map((x) => x.leg ?? 1))];
  return `${stages}${legs.length === 1 && EURO_FORMATS[f.competitionId].ko.find((k) => k.stage === f.stage)?.bestOf !== 1 ? ` · gara ${legs[0]}` : ''}`;
}

/** Table zones: places to the knockout rounds, play-in, eliminated. */
function zonesFor(comp: string) {
  const fmt = EURO_FORMATS[comp];
  return (pos: number): Zone => (pos <= fmt.qualifiers ? 'promotion' : fmt.playIn && pos <= fmt.qualifiers + 4 ? 'playin' : 'relegation');
}
const FORMAT_TEXT: Record<string, string> = {
  el: '18 squadre in un girone unico all’italiana, andata e ritorno (34 giornate). 1ª-6ª ai playoff, 7ª-10ª al play-in, poi quarti al meglio delle 5 gare e Final Four in campo neutro.',
  ec: '20 squadre in due gironi da 10, andata e ritorno. Le prime 8 di ogni girone agli ottavi (gara secca), poi quarti e semifinali in gara secca e finale al meglio delle 3.',
  bcl: '32 squadre in 8 gironi da 4, andata e ritorno. Le prime 2 agli ottavi (al meglio delle 3), quarti al meglio delle 3 e Final Four in campo neutro.',
};
const zoneLabels = { promotion: 'Qualificata ai playoff', playin: 'Al play-in', relegation: 'Eliminata' };
const GROUP_NAME = (g: number) => `Girone ${String.fromCharCode(65 + g)}`;

export function EuropePage() {
  const game = useGame();
  const season = game.meta.season;
  const userComp = teamEuroComp(game, game.meta.userTeamId);
  const [comp, setComp] = useState<string>(() => userComp ?? 'el');
  const pastSeasons = [...new Set(game.europe.filter((e) => e.compId === comp).map((e) => e.season))].sort((a, b) => b - a);
  const running = game.competitions.some((c) => c.season === season && c.id === comp);
  const [viewSeason, setViewSeason] = useState<number | null>(null);
  const shownSeason = viewSeason ?? (running ? season : (pastSeasons[0] ?? season));
  const live = shownSeason === season && running;
  const archive = game.europe.find((e) => e.compId === comp && e.season === shownSeason);
  const groups = live ? groupTables(game, comp) : (archive?.groups ?? []);
  const table = groups.length ? [] : live ? leaguePhaseTable(game, comp) : (archive?.table ?? []);
  const ties = live ? euroTies(game, comp) : (archive?.ties ?? []);
  const fixtures = live ? euroFixtures(game, comp) : [];
  const rounds = [...new Set(fixtures.map((f) => f.day))].sort((a, b) => a - b);
  const nextR = fixtures.filter((f) => !f.result).reduce((m, f) => Math.min(m, f.day), 999);
  const [round, setRound] = useState<number | null>(null);
  const shownRound = round ?? (rounds.includes(nextR) ? nextR : (rounds.at(-1) ?? 1));
  const def = EURO_BY_ID[comp];
  const prizes = EUROPE.prizes[comp];
  const scorers = live ? topScorers(game, season, comp, 10) : [];
  const record: PlayoffRecord = { name: def.name, leagueId: '', ties, winnerId: archive?.winnerId ?? -1, outcome: '' };
  const honours = game.europe.filter((e) => e.compId === comp).sort((a, b) => b.season - a.season);

  const pickComp = (id: string) => {
    setComp(id);
    setViewSeason(null);
    setRound(null);
  };

  return (
    <>
      <PageHead eyebrow={`Coppe europee · ${seasonLabel(shownSeason)}`} title={def.name}>
        <div className="toolbar" style={{ margin: 0 }}>
          {(pastSeasons.length > 0 || running) && (
            <select value={shownSeason} onChange={(e) => setViewSeason(Number(e.target.value))} aria-label="Stagione">
              {running && <option value={season}>{seasonLabel(season)} (in corso)</option>}
              {pastSeasons
                .filter((s) => s !== season || !running)
                .map((s) => (
                  <option key={s} value={s}>
                    {seasonLabel(s)}
                  </option>
                ))}
            </select>
          )}
        </div>
      </PageHead>
      <Tabs value={comp} options={EURO_COMPS.map((c) => ({ id: c.id, label: c.short + (c.id === userComp ? ' ★' : '') }))} onChange={pickComp} />

      {userComp === null && game.meta.phase !== 'offseason' && (
        <div className="card empty small">La tua squadra non partecipa a coppe europee in questa stagione: si qualificano i primi club di ogni campionato maggiore.</div>
      )}

      {!live && !archive ? (
        <div className="card empty">
          {game.meta.phase === 'offseason'
            ? 'Le coppe europee inizieranno con la nuova stagione: partecipano i club meglio piazzati nei campionati maggiori.'
            : 'Questa coppa non si gioca in questa stagione.'}
        </div>
      ) : (
        <div className="grid grid-2">
          <div className="stack">
            <Card title={groups.length ? 'Fase a gironi' : 'Stagione regolare'} flush>
              <p className="small muted" style={{ padding: '0 16px' }}>
                {FORMAT_TEXT[comp]}
              </p>
              {table.length > 0 && <StandingsTable game={game} table={table} zones={zonesFor(comp)} zoneLabels={zoneLabels} />}
            </Card>
            {groups.map((g, i) => (
              <Card key={i} title={GROUP_NAME(i)} flush>
                <StandingsTable game={game} table={g} zones={zonesFor(comp)} zoneLabels={zoneLabels} compact={groups.length > 2} />
              </Card>
            ))}
          </div>
          <div className="stack">
            {archive && (
              <Card title="Vincitrice">
                <div className="row" style={{ gap: 12 }}>
                  <TeamLink team={game.teams[archive.winnerId]} size={36} />
                  <span className="muted small">in finale contro</span>
                  <TeamLink team={game.teams[archive.runnerUpId]} size={22} />
                </div>
                {archive.topScorer && game.players[archive.topScorer.playerId] && (
                  <p className="small" style={{ marginTop: 8 }}>
                    Miglior marcatore: <PlayerLink player={game.players[archive.topScorer.playerId]} /> ({ppgLabel(archive.topScorer.goals, archive.topScorer.games)})
                  </p>
                )}
              </Card>
            )}
            <Card title="Playoff e Final Four">
              {ties.length === 0 ? <p className="muted small">La fase a eliminazione diretta inizierà al termine della {groups.length ? 'fase a gironi' : 'stagione regolare'}.</p> : <Bracket game={game} record={record} />}
            </Card>
            {live && fixtures.length > 0 && (
              <Card
                title="Partite"
                flush
                action={
                  <div className="row" style={{ gap: 4 }}>
                    <button className="icon-btn" disabled={shownRound <= rounds[0]} onClick={() => setRound(rounds[Math.max(0, rounds.indexOf(shownRound) - 1)])} aria-label="Turno precedente">
                      <ChevronLeft size={16} />
                    </button>
                    <select value={shownRound} onChange={(e) => setRound(Number(e.target.value))} aria-label="Turno">
                      {rounds.map((r) => (
                        <option key={r} value={r}>
                          {dayLabel(fixtures.filter((f) => f.day === r), groups.length > 0)}
                        </option>
                      ))}
                    </select>
                    <button className="icon-btn" disabled={shownRound >= (rounds.at(-1) ?? 1)} onClick={() => setRound(rounds[Math.min(rounds.length - 1, rounds.indexOf(shownRound) + 1)])} aria-label="Turno successivo">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                }
              >
                <div className="table-wrap">
                  <table data-testid="euro-fixtures">
                    <tbody>
                      {fixtures
                        .filter((f) => f.day === shownRound)
                        .map((f) => (
                          <FixtureRow key={f.id} game={game} fixture={f} />
                        ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {scorers.length > 0 && (
              <Card title="Marcatori (punti a partita)" flush>
                <div className="table-wrap">
                  <table className="compact">
                    <tbody>
                      {scorers.map((r) => (
                        <tr key={r.player.id}>
                          <td>
                            <PlayerLink player={r.player} />
                          </td>
                          <td>
                            <TeamLink team={game.teams[r.teamId]} size={16} />
                          </td>
                          <td className="num">
                            <b>{dec(perGame(r.totals.points, r.totals.appearances))}</b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            <Card title="Premi (per club)">
              <dl className="kv">
                <dt>Partecipazione</dt>
                <dd>{money(prizes.start)}</dd>
                <dt>Vittoria (stagione regolare / gironi)</dt>
                <dd>{money(prizes.win)}</dd>
                <dt>{EURO_FORMATS[comp].playIn ? 'Play-in · Quarti' : 'Ottavi · Quarti'}</dt>
                <dd>
                  {EURO_FORMATS[comp].playIn ? money(prizes.pi) : money(prizes.r16)} · {money(prizes.qf)}
                </dd>
                <dt>Semifinale · Finale · Vittoria</dt>
                <dd>
                  {money(prizes.sf)} · {money(prizes.f)} · {money(prizes.champion)}
                </dd>
                <dt>Quota ranking (divisa per posizione)</dt>
                <dd>{money(prizes.rankPool)}</dd>
              </dl>
              <p className="small muted" style={{ marginTop: 8 }}>
                Le partite europee in casa portano incassi extra (biglietti a prezzo maggiorato, abbonamenti esclusi). Semifinali e finale della Final Four si giocano in campo neutro.
              </p>
            </Card>
          </div>
        </div>
      )}

      {honours.length > 0 && (
        <Card title="Albo d'oro" flush>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Vincitrice</th>
                  <th>Finalista</th>
                  <th>Miglior marcatore</th>
                </tr>
              </thead>
              <tbody>
                {honours.map((e) => (
                  <tr key={e.season} className={e.winnerId === game.meta.userTeamId ? 'user-row' : undefined}>
                    <td>{seasonLabel(e.season)}</td>
                    <td>
                      <TeamLink team={game.teams[e.winnerId]} size={18} />
                    </td>
                    <td>
                      <TeamLink team={game.teams[e.runnerUpId]} size={18} />
                    </td>
                    <td>
                      {e.topScorer && game.players[e.topScorer.playerId] ? (
                        <>
                          <PlayerLink player={game.players[e.topScorer.playerId]} /> ({ppgLabel(e.topScorer.goals, e.topScorer.games)})
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
