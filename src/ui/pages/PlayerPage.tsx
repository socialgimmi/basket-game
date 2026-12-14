import type { GameState } from '../../engine/types';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { EURO_BY_ID, isEuroComp } from '../../engine/europe/europe';
import { LEAGUE_BY_ID, leagueOfCompetition } from '../../engine/leagues/leagues';
import { pct, perGame, sumStats, type StatTotals } from '../../engine/league/stats';
import { isPlayoffComp } from '../../engine/league/playoffs';
import { isCupComp } from '../../engine/cup/cup';
import { loanOut, quickSale, toggleShortlist, toggleTransferList } from '../../engine/market/negotiation';
import { releasePlayer } from '../../engine/market/transfers';
import { windowStatus } from '../../engine/market/window';
import { ageOf, formatWeight, physicalBonus, playerOvr, typicalWeight } from '../../engine/ratings';
import { ATTRIBUTE_GROUPS, POSITIONS, type PlayerSeasonStats } from '../../engine/types';
import { positionRating } from '../../engine/ai/lineup';
import { POSITION_LABEL, POSITION_NAME, positionFit } from '../../engine/positions';
import { promoteToFirstTeam } from '../../engine/youth/academy';
import { useGame, useGameStore } from '../../store/gameStore';
import { FitnessBar, Ovr, PosBadge, StatusBadges } from '../components/Badges';
import { BidModal } from '../components/BidModal';
import { LineChart } from '../components/Charts';
import { Face } from '../components/Face';
import { Flag } from '../components/Flag';
import { TeamLink } from '../components/Links';
import { Card } from '../components/Page';
import { PotentialCell } from '../components/RosterTable';
import { ATTRIBUTE_LABEL, dec, heightLabel, money, ratingClass, regionName, seasonLabel } from '../format';
import { href } from '../router';

export function PlayerPage({ playerId }: { playerId: number }) {
  const game = useGame();
  const { mutate, notify } = useGameStore.getState();
  const [bid, setBid] = useState(false);
  const p = game.players[playerId];
  if (!p) return <p>Giocatore non trovato.</p>;
  const positionRows = POSITIONS
    .map((pos) => ({ pos, fit: positionFit(p, pos), rating: Math.round(positionRating(p, pos)) }))
    .sort((a, b) => b.rating - a.rating);
  const season = game.meta.season;
  const userId = game.meta.userTeamId;
  const ovr = playerOvr(p);
  // Height and weight compared with the average body of his position.
  const body = physicalBonus(p.height, p.weight, p.position);
  const typical = typicalWeight(p.height, p.position);
  const bodyType = p.weight > typical + 6 ? 'fisico pesante' : p.weight < typical - 6 ? 'fisico leggero' : 'fisico nella media del ruolo';
  const team = p.teamId !== null ? game.teams[p.teamId] : null;
  const mine = p.teamId === userId && !p.loan;
  const window = windowStatus(game);
  const attrGroups = ATTRIBUTE_GROUPS;
  const shortlisted = game.shortlist.includes(p.id);

  const groups = new Map<string, PlayerSeasonStats[]>();
  for (const s of p.stats) {
    const key = `${s.season}:${s.teamId}:${s.competitionId}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const seasons = [...groups.values()]
    .map((lines) => ({ season: lines[0].season, teamId: lines[0].teamId, comp: lines[0].competitionId, t: sumStats(lines) }))
    .sort((a, b) => b.season - a.season || Number(isEuroComp(a.comp)) - Number(isEuroComp(b.comp)));
  const dayOf = new Map(game.fixtures.map((f) => [f.id, f.day]));
  const moves = [...(p.moves ?? [])].reverse();
  const moveKind = (m: NonNullable<typeof p.moves>[number]) =>
    m.loan === 'start' ? 'Prestito' : m.loan === 'end' ? 'Rientro dal prestito' : m.toTeamId === null ? 'Svincolato' : m.fromTeamId === null ? 'Da svincolato' : 'Trasferimento';
  const nationSquad = game.intl.nations[p.regionId]?.squad.includes(p.id) ?? false;
  const career = sumStats(p.stats);
  const evolution = [...p.history.map((h) => ({ label: String(h.season).slice(2), value: h.ovr })), { label: 'Ora', value: ovr }];
  const matches = Object.values(game.results)
    .filter((m) => m.players.some((l) => l.playerId === p.id))
    .sort((a, b) => (dayOf.get(b.fixtureId) ?? b.round) - (dayOf.get(a.fixtureId) ?? a.round))
    .slice(0, 8);

  const run = async (fn: (g: GameState) => { ok: boolean; message?: string; reason?: string }, okText?: string) => {
    const r = await mutate((g) => fn(g));
    notify(r.ok ? (okText ?? r.message ?? 'Fatto.') : (r.message ?? r.reason ?? 'Operazione non riuscita.'), r.ok ? 'ok' : 'err');
  };

  return (
    <>
      <div className="hero" style={{ ['--h1' as string]: team ? team.colors[0] : '#334155', ['--h2' as string]: '#0b1220' }}>
        <Face player={p} season={season} colors={team?.colors} size={120} />
        <div>
          <div className="row tiny" style={{ letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 700, opacity: 0.85 }}>
            <PosBadge pos={p.position} /> {POSITION_NAME[p.position]}
            {p.altPositions && p.altPositions.length > 0 && ` · anche ${p.altPositions.map((a) => POSITION_LABEL[a]).join(', ')}`}{' '}
            {p.squad === 'youth' && '· Vivaio'}
          </div>
          <h1>
            {p.firstName} {p.lastName}
          </h1>
          <div className="hero-sub">
            <Flag regionId={p.regionId} size={20} /> {regionName(p.regionId)} · {ageOf(p, season)} anni · {heightLabel(p.height)} · {formatWeight(p.weight)} ·{' '}
            {team ? <a href={href(`/squadra/${team.id}`)} style={{ color: '#fff', fontWeight: 700 }}>{team.name}</a> : 'Svincolato'}
            {p.loan && ` (in prestito da ${game.teams[p.loan.fromTeamId].name})`}
            {p.retired && ` · Ritirato nel ${p.retiredSeason}`}
          </div>
        </div>
        <div className="hero-stats">
          <div className="stat">
            <span className="label">OVR</span>
            <Ovr value={ovr} size="lg" />
          </div>
          <div className="stat">
            <span className="label">Potenziale</span>
            <span className="value" style={{ fontSize: 22 }}>
              <PotentialCell game={game} p={p} />
            </span>
          </div>
          <div className="stat">
            <span className="label">Valore</span>
            <span className="value">{money(p.value)}</span>
          </div>
        </div>
      </div>

      {!p.retired && (
        <div className="toolbar">
          {!mine && p.teamId !== userId && (
            <>
              <button className="btn-primary" disabled={p.teamId !== null && (!window.open || !!p.loan)} onClick={() => setBid(true)}>
                {p.teamId === null ? 'Ingaggia' : 'Fai un’offerta'}
              </button>
              <button onClick={() => void mutate((g) => toggleShortlist(g, p.id))}>
                <Star size={15} fill={shortlisted ? 'var(--gold)' : 'none'} color={shortlisted ? 'var(--gold)' : 'currentColor'} /> {shortlisted ? 'Osservato' : 'Osserva'}
              </button>
            </>
          )}
          {mine && p.squad === 'senior' && (
            <>
              <button className={p.transferListed ? 'btn-gold' : ''} onClick={() => void mutate((g) => toggleTransferList(g, p.id))}>
                {p.transferListed ? 'Togli dalla lista trasferimenti' : 'Metti in vendita'}
              </button>
              <button disabled={!window.open} onClick={() => confirm('Cedere subito all’85% del valore?') && void run((g) => quickSale(g, p.id))}>
                Vendi subito
              </button>
              <button disabled={!window.open} onClick={() => void run((g) => loanOut(g, p.id))}>
                Presta
              </button>
              <button className="btn-danger" onClick={() => confirm('Svincolare il giocatore?') && void run((g) => releasePlayer(g, p.id), 'Giocatore svincolato.')}>
                Svincola
              </button>
            </>
          )}
          {mine && p.squad === 'youth' && (
            <button className="btn-primary" onClick={() => void run((g) => promoteToFirstTeam(g, p.id), 'Promosso in prima squadra.')}>
              Promuovi in prima squadra
            </button>
          )}
          <span className="row" style={{ marginLeft: 'auto' }}>
            <StatusBadges p={p} season={season} />
          </span>
        </div>
      )}

      <div className="grid grid-3">
        <Card title="Attributi" data-testid="attributes">
          <table className="compact">
            {attrGroups.map((g) => (
              <tbody key={g.id}>
                <tr>
                  <td colSpan={3} className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 700, paddingTop: 10 }}>
                    {g.id}
                  </td>
                </tr>
                {g.keys.map((k) => (
                  <tr key={k}>
                    <td className="muted">{ATTRIBUTE_LABEL[k]}</td>
                    <td className="num" style={{ width: 64, whiteSpace: 'nowrap' }}>
                      <b>{p.attrs[k]}</b>
                      {Math.round(body[k] ?? 0) !== 0 && (
                        <span className="tiny" title="Effetto di altezza e peso nel suo ruolo" style={{ marginLeft: 4, color: (body[k] ?? 0) > 0 ? 'var(--green, #179a55)' : 'var(--red, #c0392b)' }}>
                          {(body[k] ?? 0) > 0 ? '+' : ''}
                          {Math.round(body[k] ?? 0)}
                        </span>
                      )}
                    </td>
                    <td style={{ width: '55%' }}>
                      <span className="bar">
                        <span className={ratingClass(p.attrs[k])} style={{ width: `${p.attrs[k]}%` }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </Card>
        <Card title="Contratto e condizione">
          <dl className="kv">
            <dt>Squadra</dt>
            <dd>{team ? <TeamLink team={team} plain /> : 'Svincolato'}</dd>
            <dt>Stipendio</dt>
            <dd>{money(p.contract.salary)} / anno</dd>
            {p.exNba && (
              <>
                <dt>Ex NBA</dt>
                <dd>
                  {game.teams[p.exNba.teamId]?.name}: {money(p.exNba.salary)} / anno
                  {p.exNba.salary > p.contract.salary && <span className="small muted"> (ha accettato −{Math.round((1 - p.contract.salary / p.exNba.salary) * 100)}%)</span>}
                </dd>
              </>
            )}
            <dt>Scadenza</dt>
            <dd>{p.teamId === null ? '–' : seasonLabel(p.contract.expiresSeason)}</dd>
            <dt>Condizione</dt>
            <dd>
              <FitnessBar value={p.fitness} /> {Math.round(p.fitness)}%
            </dd>
            {p.injury && (
              <>
                <dt>Infortunio</dt>
                <dd>
                  {p.injury.type} ({p.injury.matchesRemaining}g)
                </dd>
              </>
            )}
            <dt>Altezza</dt>
            <dd>{heightLabel(p.height)}</dd>
            <dt>Peso</dt>
            <dd>
              {formatWeight(p.weight)} <span className="small muted">({bodyType})</span>
            </dd>
            <dt>Espulsioni stagionali</dt>
            <dd>{p.yellowAccum}</dd>
          </dl>
        </Card>
        <div className="stack">
          <Card title="Andamento OVR">
            <LineChart points={evolution} format={(v) => `OVR ${v}`} height={170} />
          </Card>
          <Card title="Rendimento per posizione" flush>
            <div className="table-wrap">
              <table className="compact" data-testid="position-ratings">
                <tbody>
                  {positionRows.map((r) => (
                    <tr key={r.pos}>
                      <td>
                        <PosBadge pos={r.pos} /> <span className="small">{POSITION_NAME[r.pos]}</span>
                      </td>
                      <td className="small muted">{r.pos === p.position ? 'Naturale' : p.altPositions?.includes(r.pos) ? 'Alternativa' : r.fit < 0.9 ? 'Fuori ruolo' : 'Adattabile'}</td>
                      <td className="num">
                        <Ovr value={r.rating} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ padding: '8px 16px 0' }}>
              Gli attributi pesano in modo diverso in ogni posizione; fuori dalle sue posizioni il giocatore rende meno.
            </p>
          </Card>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <Card title="Statistiche per stagione" flush>
          <div className="table-wrap">
            <table data-testid="player-seasons" className="compact">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Squadra</th>
                  <th>Comp.</th>
                  <th className="num" title="Partite giocate">PG</th>
                  <th className="num" title="Minuti a partita">Min</th>
                  <th className="num" title="Punti a partita">Pt</th>
                  <th className="num" title="Rimbalzi a partita">Rim</th>
                  <th className="num" title="Assist a partita">Ass</th>
                  <th className="num" title="Tiri dal campo %">TC%</th>
                  <th className="num" title="Tiri da 3 %">3P%</th>
                  <th className="num" title="Valutazione media">Val</th>
                </tr>
              </thead>
              <tbody>
                {seasons.map((s) => (
                  <tr key={`${s.season}-${s.teamId}-${s.comp}`}>
                    <td>{seasonLabel(s.season)}</td>
                    <td>
                      <TeamLink team={game.teams[s.teamId]} short size={16} />
                    </td>
                    <td className="small muted">{compShort(s.comp)}</td>
                    <SeasonCells t={s.t} />
                  </tr>
                ))}
                {seasons.length > 1 && (
                  <tr className="total-row">
                    <td>Carriera</td>
                    <td />
                    <td />
                    <SeasonCells t={career} />
                  </tr>
                )}
                {seasons.length === 0 && (
                  <tr>
                    <td colSpan={11} className="muted">
                      Nessuna presenza.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Ultime partite" flush>
          {matches.length === 0 ? (
            <div className="empty">Nessuna partita in questa stagione.</div>
          ) : (
            <table className="compact">
              <tbody>
                {matches.map((m) => {
                  const l = m.players.find((x) => x.playerId === p.id)!;
                  const opp = game.teams[l.teamId === m.homeId ? m.awayId : m.homeId];
                  return (
                    <tr key={m.fixtureId}>
                      <td className="muted">{isEuroComp(m.competitionId) ? EURO_BY_ID[m.competitionId].short : isPlayoffComp(m.competitionId) ? 'PO' : isCupComp(m.competitionId) ? 'Coppa' : `G${m.round}`}</td>
                      <td>
                        {l.teamId === m.homeId ? 'vs' : '@'} <TeamLink team={opp} short size={16} />
                      </td>
                      <td>
                        <a href={href(`/partita/${m.fixtureId}`)}>
                          {m.homeScore}-{m.awayScore}
                        </a>
                      </td>
                      <td className="num">{l.minutes}'</td>
                      <td className="num" title="Punti, rimbalzi, assist">
                        {l.points} pt · {l.oreb + l.dreb} rim · {l.assists} ass
                      </td>
                      <td className="num" title="Valutazione">
                        <b>{l.rating}</b>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <Card title="Storico trasferimenti" flush>
          <div className="table-wrap">
            <table data-testid="player-transfers" className="compact">
              <thead>
                <tr>
                  <th>Stagione</th>
                  <th>Operazione</th>
                  <th>Da</th>
                  <th>A</th>
                  <th className="num">Cifra</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((m, i) => (
                  <tr key={i}>
                    <td>{seasonLabel(m.season)}</td>
                    <td>{moveKind(m)}</td>
                    <td>{m.fromTeamId !== null ? <TeamLink team={game.teams[m.fromTeamId]} short size={16} /> : <span className="muted">Svincolato</span>}</td>
                    <td>{m.toTeamId !== null ? <TeamLink team={game.teams[m.toTeamId]} short size={16} /> : <span className="muted">Svincolato</span>}</td>
                    <td className="num">{m.fee > 0 ? money(m.fee) : m.loan ? '–' : m.fromTeamId !== null && m.toTeamId !== null ? 'Gratis' : '–'}</td>
                  </tr>
                ))}
                <tr>
                  <td>{seasonLabel(p.joinedSeason)}</td>
                  <td colSpan={4} className="muted">
                    {p.moves && p.moves.length > 0 ? 'Inizio carriera' : 'Nessun trasferimento: '}
                    {p.squad === 'youth' || (p.history[0]?.age ?? 99) <= 19 ? ' cresciuto nel vivaio' : ''}
                    {p.moves && p.moves.length > 0 && p.moves[0].fromTeamId !== null ? ` al ${game.teams[p.moves[0].fromTeamId].name}` : ''}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Nazionale">
          <dl className="kv">
            <dt>Nazionalità</dt>
            <dd>
              <a href={href('/nazionali')}>
                <Flag regionId={p.regionId} size={16} /> {regionName(p.regionId)}
              </a>
            </dd>
            <dt>Presenze</dt>
            <dd>{p.caps ?? 0}</dd>
            <dt>Punti in nazionale</dt>
            <dd>{p.intlGoals ?? 0}</dd>
            <dt>Ultima convocazione</dt>
            <dd>{nationSquad ? 'Convocato' : 'Non convocato'}</dd>
            {p.intlAway && (
              <>
                <dt>Ora</dt>
                <dd>Impegnato in Coppa d'Africa</dd>
              </>
            )}
          </dl>
        </Card>
      </div>
      {bid && <BidModal player={p} onClose={() => setBid(false)} />}
    </>
  );
}

/** Short name of the competition of a stat line. */
function compShort(comp: string): string {
  if (isEuroComp(comp)) return EURO_BY_ID[comp].short;
  if (isCupComp(comp)) return 'Coppa';
  if (isPlayoffComp(comp)) return `${LEAGUE_BY_ID[comp.slice(0, -3)]?.short ?? comp} PO`;
  return LEAGUE_BY_ID[leagueOfCompetition(comp)]?.short ?? comp;
}

function SeasonCells({ t }: { t: StatTotals }) {
  const g = t.appearances;
  return (
    <>
      <td className="num">{g}</td>
      <td className="num">{g ? dec(perGame(t.minutes, g)) : '–'}</td>
      <td className="num"><b>{g ? dec(perGame(t.points, g)) : '–'}</b></td>
      <td className="num">{g ? dec(perGame(t.oreb + t.dreb, g)) : '–'}</td>
      <td className="num">{g ? dec(perGame(t.assists, g)) : '–'}</td>
      <td className="num">{t.fga ? dec(pct(t.fgm, t.fga)) : '–'}</td>
      <td className="num">{t.tpa ? dec(pct(t.tpm, t.tpa)) : '–'}</td>
      <td className="num">{g ? dec(t.avgRating) : '–'}</td>
    </>
  );
}
