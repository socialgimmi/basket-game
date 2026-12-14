import { FastForward, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { GameState, MatchEvent, MatchResult, PlayerMatchLine, TeamMatchStats } from '../../engine/types';
import { useGame } from '../../store/gameStore';
import { PosBadge, RoleBadge } from '../components/Badges';
import { Crest } from '../components/Crest';
import { fixtureLabel } from '../components/FixtureRow';
import { PlayerCell, PlayerLink, TeamLink } from '../components/Links';
import { Card } from '../components/Page';
import { minuteLabel, otLabel, periodLabel } from '../format';

const ICON: Record<MatchEvent['type'], string> = {
  basket: '🏀',
  freeThrows: '◎',
  block: '✋',
  steal: '⚡',
  foulOut: '✖',
  ejection: '🟥',
  injury: '✚',
  period: '⏱',
};
const MINOR = new Set<MatchEvent['type']>(['block', 'steal', 'freeThrows']);
/** Game seconds advanced at every tick of the live replay. */
const TICK_SECONDS = 20;

function describe(game: GameState, e: MatchEvent) {
  const p = game.players[e.playerId];
  const o = e.otherPlayerId !== undefined ? game.players[e.otherPlayerId] : undefined;
  const name = p ? <PlayerLink player={p} short /> : '?';
  const other = o ? <PlayerLink player={o} short /> : null;
  switch (e.type) {
    case 'basket':
      return (
        <>
          <b>{e.points === 3 ? 'Tripla' : 'Canestro'}</b> di {name}
          {e.andOne && <b> + fallo!</b>}
          {other && <span className="muted"> · assist {other}</span>}
        </>
      );
    case 'freeThrows':
      return (
        <>
          {name} ai liberi: {e.points}/{e.attempts}
        </>
      );
    case 'block':
      return (
        <>
          Stoppata di {name}
          {other && <span className="muted"> su {other}</span>}
        </>
      );
    case 'steal':
      return (
        <>
          Palla rubata da {name}
          {other && <span className="muted"> a {other}</span>}
        </>
      );
    case 'foulOut':
      return <>{name} esce per 5 falli</>;
    case 'ejection':
      return <>Espulso {name} (fallo da espulsione)</>;
    case 'injury':
      return (
        <>
          Infortunio per {name}
          {e.injury && <span className="muted"> · {e.injury.type}, {e.injury.matchesRemaining} partite</span>}
        </>
      );
    case 'period':
      return <b>Fine {e.period <= 4 ? `${e.period}º quarto` : `${e.period - 4}º supplementare`}</b>;
  }
}

/** Competition and round of a match, for the scoreboard. */
function compLabel(game: GameState, r: MatchResult): string {
  const f = game.fixtures.find((x) => x.id === r.fixtureId);
  return f ? fixtureLabel(game, f) : `Giornata ${r.round}`;
}

export function MatchView({ fixtureId, live }: { fixtureId: number; live: boolean }) {
  const game = useGame();
  const fixture = game.fixtures.find((f) => f.id === fixtureId);
  const result = game.results[fixtureId];
  if (!fixture) return <p>Partita non trovata.</p>;
  if (!result) {
    return (
      <Card title={<span className="row"><TeamLink team={game.teams[fixture.homeId]} /> – <TeamLink team={game.teams[fixture.awayId]} /></span>}>
        <p>
          {fixture.result
            ? `Risultato finale ${fixture.result.homeScore} - ${fixture.result.awayScore}${fixture.result.ot ? ` ${otLabel(fixture.result.ot)}` : ''}. Il resoconto dettagliato è disponibile solo per la stagione in corso.`
            : 'Partita non ancora giocata.'}
        </p>
      </Card>
    );
  }
  return <Replay game={game} result={result} live={live} />;
}

function StatBar({ label, home, away, format = String, color }: { label: string; home: number; away: number; format?: (v: number) => string; color: [string, string] }) {
  const total = home + away || 1;
  return (
    <div className="stat-bar">
      <div className="sb-head">
        <span>{format(home)}</span>
        <span>{label}</span>
        <span>{format(away)}</span>
      </div>
      <div className="sb-track">
        <span style={{ flex: home / total || 0.0001, background: color[0] }} />
        <span style={{ flex: away / total || 0.0001, background: color[1] }} />
      </div>
    </div>
  );
}

const pctOf = (m: number, a: number) => (a ? Math.round((m / a) * 100) : 0);

function Replay({ game, result, live }: { game: GameState; result: MatchResult; live: boolean }) {
  const end = useMemo(() => Math.max(2400, ...result.events.map((e) => e.time)), [result]);
  const ticks = Math.ceil(end / TICK_SECONDS);
  const [tick, setTick] = useState(live ? 0 : ticks);
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [showMinor, setShowMinor] = useState(true);
  const finished = tick >= ticks;

  useEffect(() => {
    if (finished || paused) return;
    const id = setTimeout(() => setTick((t) => t + 1), 250 / speed);
    return () => clearTimeout(id);
  }, [tick, finished, paused, speed]);

  const now = finished ? Infinity : tick * TICK_SECONDS;
  const shown = result.events.filter((e) => e.time <= now);
  const home = game.teams[result.homeId];
  const away = game.teams[result.awayId];
  const last = [...shown].reverse().find((e) => e.score);
  const score = finished ? [result.homeScore, result.awayScore] : (last?.score ?? [0, 0]);
  const count = (teamId: number, type: MatchEvent['type'], f: (e: MatchEvent) => number = () => 1) =>
    shown.filter((e) => e.teamId === teamId && e.type === type).reduce((s, e) => s + f(e), 0);
  const nowEvent = { time: now, period: now <= 2400 ? Math.min(4, Math.floor(now / 600) + 1) : 5 + Math.floor((now - 2400) / 300) };
  const clock = finished ? `Finale${result.ot ? ` ${otLabel(result.ot)}` : ''}` : tick === 0 ? 'Palla a due' : minuteLabel(nowEvent);
  // Bar colours: club colours, but readable (no white) and distinct from each other.
  const usable = (c: string) => (['#f4f4f4', '#ffffff'].includes(c.toLowerCase()) ? '#94a3b8' : c);
  const dist = (a: string, b: string) => {
    const x = parseInt(a.slice(1), 16);
    const y = parseInt(b.slice(1), 16);
    return Math.abs((x >> 16) - (y >> 16)) + Math.abs(((x >> 8) & 255) - ((y >> 8) & 255)) + Math.abs((x & 255) - (y & 255));
  };
  const homeBar = usable(home.colors[0]);
  let awayBar = usable(away.colors[0]);
  if (dist(homeBar, awayBar) < 120) awayBar = dist(homeBar, usable(away.colors[1])) >= 120 ? usable(away.colors[1]) : '#64748b';
  const barColors: [string, string] = [homeBar, awayBar];
  const feed = [...shown].reverse().filter((e) => showMinor || !MINOR.has(e.type));
  const H = result.home;
  const A = result.away;

  return (
    <>
      <div className="hero" style={{ ['--h1' as string]: home.colors[0], ['--h2' as string]: away.colors[0] === home.colors[0] ? '#0b1220' : away.colors[0], display: 'block' }} data-testid="scoreboard">
        <div className="scoreboard">
          <div className="sb-team home">
            <span>{home.name}</span>
            <Crest team={home} size={64} />
          </div>
          <div className="sb-score" data-testid="live-score">
            {score[0]} - {score[1]}
          </div>
          <div className="sb-team">
            <Crest team={away} size={64} />
            <span>{away.name}</span>
          </div>
          <div className="sb-clock">
            {compLabel(game, result)} · {clock}
          </div>
        </div>
      </div>
      {!finished && (
        <div className="toolbar" style={{ justifyContent: 'center' }}>
          <button onClick={() => setPaused(!paused)}>
            {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Riprendi' : 'Pausa'}
          </button>
          <div className="tabs">
            {[1, 3, 10].map((s) => (
              <button key={s} className={speed === s ? 'active' : ''} onClick={() => setSpeed(s)}>
                ×{s}
              </button>
            ))}
          </div>
          <button className="btn-primary" onClick={() => setTick(ticks)}>
            <FastForward size={15} /> Vai alla fine
          </button>
        </div>
      )}
      {finished && <PeriodsTable game={game} result={result} />}
      <div className="grid grid-3">
        <Card title="Statistiche">
          <div className="stat-bars">
            {finished ? (
              <>
                <StatBar label="Tiri dal campo %" home={pctOf(H.fgm, H.fga)} away={pctOf(A.fgm, A.fga)} format={(v) => `${v}%`} color={barColors} />
                <StatBar label="Tiri da 2" home={H.fgm - H.tpm} away={A.fgm - A.tpm} color={barColors} />
                <StatBar label="Tiri da 3" home={H.tpm} away={A.tpm} color={barColors} />
                <StatBar label="Tiri liberi" home={H.ftm} away={A.ftm} color={barColors} />
                <StatBar label="Rimbalzi" home={H.oreb + H.dreb} away={A.oreb + A.dreb} color={barColors} />
                <StatBar label="Assist" home={H.assists} away={A.assists} color={barColors} />
                <StatBar label="Palle perse" home={H.turnovers} away={A.turnovers} color={barColors} />
                <StatBar label="Falli" home={H.fouls} away={A.fouls} color={barColors} />
              </>
            ) : (
              <>
                <StatBar label="Canestri" home={count(home.id, 'basket')} away={count(away.id, 'basket')} color={barColors} />
                <StatBar label="Triple" home={count(home.id, 'basket', (e) => (e.points === 3 ? 1 : 0))} away={count(away.id, 'basket', (e) => (e.points === 3 ? 1 : 0))} color={barColors} />
                <StatBar label="Liberi segnati" home={count(home.id, 'freeThrows', (e) => e.points ?? 0)} away={count(away.id, 'freeThrows', (e) => e.points ?? 0)} color={barColors} />
                <StatBar label="Recuperi" home={count(home.id, 'steal')} away={count(away.id, 'steal')} color={barColors} />
                <StatBar label="Stoppate" home={count(home.id, 'block')} away={count(away.id, 'block')} color={barColors} />
              </>
            )}
          </div>
        </Card>
        <Card title="Cronaca" className="span-2" flush action={<label className="row small"><input type="checkbox" checked={showMinor} onChange={(e) => setShowMinor(e.target.checked)} /> Tutte le azioni</label>}>
          <ul className="timeline" data-testid="events">
            {feed.map((e, i) => (
              <li key={`${e.time}-${i}`} className={e.type === 'basket' && e.points === 3 ? 'goal' : MINOR.has(e.type) ? 'minor' : ''}>
                <span className="ev-min">{e.type === 'period' ? periodLabel(e.period) : minuteLabel(e)}</span>
                <span className="ev-icon">{ICON[e.type]}</span>
                <span className="row" style={{ gap: 8 }}>
                  {e.type !== 'period' && <Crest team={game.teams[e.teamId]} size={16} />}
                  <span>{describe(game, e)}</span>
                </span>
                <span className="ev-score">{e.score && (e.type === 'basket' || e.type === 'freeThrows' || e.type === 'period') ? `${e.score[0]}-${e.score[1]}` : ''}</span>
              </li>
            ))}
            {feed.length === 0 && <li className="minor">Le squadre entrano in campo…</li>}
          </ul>
        </Card>
      </div>
      {finished && (
        <div className="grid" style={{ marginTop: 16 }}>
          {[home, away].map((t) => (
            <Card key={t.id} title={<span className="row"><Crest team={t} size={22} /> {t.name}</span>} flush>
              <BoxScore game={game} lines={result.players.filter((l) => l.teamId === t.id)} team={t.id === home.id ? H : A} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function PeriodsTable({ game, result }: { game: GameState; result: MatchResult }) {
  const n = Math.max(result.home.periods.length, result.away.periods.length);
  return (
    <Card flush>
      <div className="table-wrap">
        <table className="compact" data-testid="periods">
          <thead>
            <tr>
              <th>Squadra</th>
              {Array.from({ length: n }, (_, i) => (
                <th key={i} className="num">{periodLabel(i + 1)}</th>
              ))}
              <th className="num">Tot</th>
            </tr>
          </thead>
          <tbody>
            {[
              [result.homeId, result.home, result.homeScore],
              [result.awayId, result.away, result.awayScore],
            ].map(([id, s, tot]) => (
              <tr key={id as number}>
                <td><TeamLink team={game.teams[id as number]} /></td>
                {(s as TeamMatchStats).periods.map((p, i) => (
                  <td key={i} className="num">{p}</td>
                ))}
                <td className="num"><b>{tot as number}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const shot = (m: number, a: number) => (a ? `${m}/${a}` : '');

function BoxScore({ game, lines, team }: { game: GameState; lines: PlayerMatchLine[]; team: TeamMatchStats }) {
  return (
    <div className="table-wrap">
      <table className="compact" data-testid="boxscore">
        <thead>
          <tr>
            <th>Giocatore</th>
            <th>Pos</th>
            <th className="num">Min</th>
            <th className="num">Pt</th>
            <th className="num" title="Tiri da 2 segnati/tentati">2P</th>
            <th className="num" title="Tiri da 3 segnati/tentati">3P</th>
            <th className="num" title="Tiri liberi segnati/tentati">TL</th>
            <th className="num" title="Rimbalzi offensivi/difensivi">R (o/d)</th>
            <th className="num" title="Assist">As</th>
            <th className="num" title="Palle recuperate">Rec</th>
            <th className="num" title="Palle perse">PP</th>
            <th className="num" title="Stoppate">Stp</th>
            <th className="num" title="Falli commessi">F</th>
            <th className="num">+/-</th>
            <th className="num" title="Valutazione (PIR)">Val</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const p = game.players[l.playerId];
            return (
              <tr key={l.playerId} className={l.minutes > 0 ? undefined : 'muted'}>
                <td>
                  {p ? <PlayerCell game={game} player={p} size={26} short sub={l.started ? <span>quintetto</span> : undefined} /> : '?'}
                  {l.fouledOut && <span className="badge" title="Uscito per 5 falli"> 5F</span>}
                </td>
                <td>{l.pos ? <PosBadge pos={l.pos} /> : <RoleBadge role={l.role} />}</td>
                <td className="num">{l.minutes}</td>
                <td className="num"><b>{l.points}</b></td>
                <td className="num">{shot(l.fgm - l.tpm, l.fga - l.tpa)}</td>
                <td className="num">{shot(l.tpm, l.tpa)}</td>
                <td className="num">{shot(l.ftm, l.fta)}</td>
                <td className="num">{l.oreb + l.dreb ? `${l.oreb + l.dreb} (${l.oreb}/${l.dreb})` : ''}</td>
                <td className="num">{l.assists || ''}</td>
                <td className="num">{l.steals || ''}</td>
                <td className="num">{l.turnovers || ''}</td>
                <td className="num">{l.blocks || ''}</td>
                <td className="num">{l.fouls || ''}</td>
                <td className="num">{l.minutes ? (l.plusMinus > 0 ? `+${l.plusMinus}` : l.plusMinus) : ''}</td>
                <td className="num">
                  <b className={l.rating >= 20 ? 't-top' : l.rating < 0 ? 't-bad' : ''}>{l.rating}</b>
                </td>
              </tr>
            );
          })}
          <tr>
            <td><b>Squadra</b></td>
            <td />
            <td className="num">{lines.reduce((s, l) => s + l.minutes, 0)}</td>
            <td className="num"><b>{team.points}</b></td>
            <td className="num">{shot(team.fgm - team.tpm, team.fga - team.tpa)}</td>
            <td className="num">{shot(team.tpm, team.tpa)}</td>
            <td className="num">{shot(team.ftm, team.fta)}</td>
            <td className="num">{`${team.oreb + team.dreb} (${team.oreb}/${team.dreb})`}</td>
            <td className="num">{team.assists}</td>
            <td className="num">{team.steals}</td>
            <td className="num">{team.turnovers}</td>
            <td className="num">{team.blocks}</td>
            <td className="num">{team.fouls}</td>
            <td />
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
