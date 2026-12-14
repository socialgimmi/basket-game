import { useMemo, useState } from 'react';
import { NBA } from '../../engine/config';
import { isNbaTeamId, nbaPayCut, nbaProgress, nbaStandings, nbaStrength, nbaTeams } from '../../engine/nba/nba';
import { ageOf, playerOvr } from '../../engine/ratings';
import type { NbaStandingRow } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { Ovr, PosBadge } from '../components/Badges';
import { Flag } from '../components/Flag';
import { PlayerCell, TeamLink } from '../components/Links';
import { Card, PageHead, Tabs } from '../components/Page';
import { dec, money, seasonLabel } from '../format';

type View = 'classifica' | 'europei' | 'movimenti' | 'albo';

function Conference({ title, rows }: { title: string; rows: NbaStandingRow[] }) {
  const game = useGame();
  return (
    <Card title={title} flush>
      <div className="table-wrap">
        <table className="compact" data-testid={`nba-${title}`}>
          <thead>
            <tr>
              <th>#</th>
              <th>Squadra</th>
              <th className="num">V</th>
              <th className="num">P</th>
              <th className="num">%</th>
              <th className="num" title="Forza della rotazione (OVR medio pesato dei primi 8)">Forza</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.teamId} className={i < NBA.playoffTeamsPerConference ? '' : 'muted'}>
                <td className="num">{i + 1}</td>
                <td>
                  <TeamLink team={game.teams[r.teamId]} />
                </td>
                <td className="num">
                  <b>{r.won}</b>
                </td>
                <td className="num">{r.lost}</td>
                <td className="num">{r.won + r.lost ? (r.won / (r.won + r.lost)).toFixed(3).replace('0.', '.') : '–'}</td>
                <td className="num">{dec(nbaStrength(game, r.teamId))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** The NBA: CPU-only league, simulated alongside the European season. */
export function NbaPage() {
  const game = useGame();
  const season = game.meta.season;
  const [view, setView] = useState<View>('classifica');
  const progress = nbaProgress(game);
  const standings = useMemo(() => nbaStandings(game, progress), [game, progress]);
  const teams = nbaTeams(game);
  if (!teams.length) {
    return (
      <>
        <PageHead eyebrow="Stati Uniti" title="NBA" />
        <p className="muted">Questa partita è stata creata senza la NBA.</p>
      </>
    );
  }
  const internationals = Object.values(game.players)
    .filter((p) => !p.retired && isNbaTeamId(game, p.teamId) && p.regionId !== 'us')
    .sort((a, b) => playerOvr(b) - playerOvr(a));
  const nbaIds = new Set(teams.map((t) => t.id));
  const moves = [...game.transfers]
    .filter((t) => t.season >= season - 1 && ((t.toTeamId !== null && nbaIds.has(t.toTeamId)) !== (t.fromTeamId !== null && nbaIds.has(t.fromTeamId))))
    .reverse();
  const toEurope = Object.values(game.players)
    .filter((p) => !p.retired && p.exNba && p.teamId !== null && !nbaIds.has(p.teamId))
    .sort((a, b) => (b.exNba!.season - a.exNba!.season) || playerOvr(b) - playerOvr(a));
  return (
    <>
      <PageHead eyebrow="Stati Uniti · solo CPU" title="NBA">
        <span className="muted small">
          {game.meta.phase === 'regular' ? `Stagione regolare: ${Math.round(progress * NBA.games)} partite su ${NBA.games}` : `Stagione ${seasonLabel(season)}`}
        </span>
      </PageHead>
      <p className="muted small" style={{ maxWidth: 760 }}>
        La NBA non è giocabile: le sue 30 squadre hanno rose vere, molto più forti e ricche di quelle europee. Ogni estate le squadre NBA pagano il buyout per i migliori
        giocatori europei, e i giocatori NBA in uscita firmano in Europa accettando ingaggi ridotti. Puoi fare offerte per i giocatori NBA fuori dalla rotazione (dal{' '}
        {NBA.sellableFromRank}° in rosa in giù): il club chiede solo il buyout.
      </p>
      <Tabs
        value={view}
        onChange={setView}
        options={[
          { id: 'classifica', label: 'Classifica' },
          { id: 'europei', label: `Internazionali in NBA (${internationals.length})` },
          { id: 'movimenti', label: 'NBA ↔ Europa' },
          { id: 'albo', label: 'Albo d’oro' },
        ]}
      />
      {view === 'classifica' && (
        <div className="grid grid-2">
          <Conference title="Est" rows={standings.filter((r) => r.conference === 'Est')} />
          <Conference title="Ovest" rows={standings.filter((r) => r.conference === 'Ovest')} />
        </div>
      )}
      {view === 'europei' && (
        <Card flush>
          <div className="table-wrap">
            <table className="compact" data-testid="nba-internationals">
              <thead>
                <tr>
                  <th>Giocatore</th>
                  <th>Ruolo</th>
                  <th className="num">OVR</th>
                  <th>Nazione</th>
                  <th>Squadra</th>
                  <th className="num">Stipendio</th>
                </tr>
              </thead>
              <tbody>
                {internationals.slice(0, 80).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <PlayerCell game={game} player={p} sub={<span>{ageOf(p, season)} anni</span>} />
                    </td>
                    <td>
                      <PosBadge pos={p.position} />
                    </td>
                    <td className="num">
                      <Ovr value={playerOvr(p)} />
                    </td>
                    <td>
                      <Flag regionId={p.regionId} />
                    </td>
                    <td>
                      <TeamLink team={game.teams[p.teamId!]} short />
                    </td>
                    <td className="num">{money(p.contract.salary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {view === 'movimenti' && (
        <div className="grid grid-2">
          <Card title="Trasferimenti delle ultime due stagioni" flush>
            <div className="table-wrap">
              <table className="compact" data-testid="nba-moves">
                <tbody>
                  {moves.slice(0, 60).map((t, i) => {
                    const p = game.players[t.playerId];
                    if (!p) return null;
                    return (
                      <tr key={i}>
                        <td className="small muted">{seasonLabel(t.season)}</td>
                        <td>
                          <PlayerCell game={game} player={p} size={28} />
                        </td>
                        <td className="small">
                          {t.fromTeamId !== null ? game.teams[t.fromTeamId].name : 'svincolato'} → {t.toTeamId !== null ? game.teams[t.toTeamId].name : 'svincolato'}
                        </td>
                        <td className="num small">{t.fee > 0 ? money(t.fee) : '–'}</td>
                      </tr>
                    );
                  })}
                  {!moves.length && (
                    <tr>
                      <td className="muted">Nessun movimento ancora: le squadre NBA si muovono in estate.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Ex NBA in Europa" flush>
            <div className="table-wrap">
              <table className="compact" data-testid="ex-nba">
                <thead>
                  <tr>
                    <th>Giocatore</th>
                    <th className="num">OVR</th>
                    <th>Squadra</th>
                    <th className="num" title="Ultimo stipendio in NBA">In NBA</th>
                    <th className="num">Ora</th>
                    <th className="num">Riduzione</th>
                  </tr>
                </thead>
                <tbody>
                  {toEurope.slice(0, 60).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <PlayerCell game={game} player={p} size={28} />
                      </td>
                      <td className="num">
                        <Ovr value={playerOvr(p)} />
                      </td>
                      <td>
                        <TeamLink team={game.teams[p.teamId!]} short />
                      </td>
                      <td className="num small">{money(p.exNba!.salary)}</td>
                      <td className="num small">{money(p.contract.salary)}</td>
                      <td className="num small">{Math.round((nbaPayCut(p) ?? 0) * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
      {view === 'albo' && (
        <Card flush>
          <div className="table-wrap">
            <table className="compact" data-testid="nba-history">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Campione</th>
                  <th>Finale</th>
                  <th>Finalista</th>
                  <th>Miglior giocatore</th>
                </tr>
              </thead>
              <tbody>
                {[...game.nba.history].reverse().map((h) => {
                  const f = h.series.at(-1);
                  const mvp = h.mvpId !== null ? game.players[h.mvpId] : undefined;
                  return (
                    <tr key={h.season}>
                      <td>{seasonLabel(h.season)}</td>
                      <td>
                        <TeamLink team={game.teams[h.championId]} />
                      </td>
                      <td className="num">{f ? `${Math.max(f.winsA, f.winsB)}-${Math.min(f.winsA, f.winsB)}` : ''}</td>
                      <td>
                        <TeamLink team={game.teams[h.runnerUpId]} short />
                      </td>
                      <td>{mvp ? <PlayerCell game={game} player={mvp} size={28} /> : '–'}</td>
                    </tr>
                  );
                })}
                {!game.nba.history.length && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Il primo titolo NBA si assegna a fine stagione.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
