import { useState } from 'react';
import { POSITIONS } from '../../engine/types';
import { minGames, pct, perGame, seasonLeaders, type LeaderRow } from '../../engine/league/stats';
import { playerOvr } from '../../engine/ratings';
import { useGame } from '../../store/gameStore';
import { Ovr, PosBadge } from '../components/Badges';
import { PlayerCell, TeamLink } from '../components/Links';
import { PageHead } from '../components/Page';
import { SortableTable, type Column } from '../components/SortableTable';
import { dec, seasonLabel } from '../format';
import { competitionName, LeaguePicker, userCompetitionId } from '../leagues';

type Tab = 'punti' | 'rimbalzi' | 'assist' | 'valutazione' | 'tiro' | 'difesa';
const TABS: Tab[] = ['punti', 'rimbalzi', 'assist', 'valutazione', 'tiro', 'difesa'];

export function StatsPage() {
  const game = useGame();
  const [tab, setTab] = useState<Tab>('punti');
  const seasons = [...new Set(Object.values(game.players).flatMap((p) => p.stats.map((s) => s.season)))].sort((a, b) => b - a);
  const [season, setSeason] = useState(seasons[0] ?? game.meta.season);
  const [comp, setComp] = useState(() => userCompetitionId(game));
  const all = seasonLeaders(game, season, comp);
  const minApps = minGames(all);
  const qualified = all.filter((r) => r.totals.appearances >= minApps);

  const t = (r: LeaderRow) => r.totals;
  const pg = (r: LeaderRow, v: number) => perGame(v, t(r).appearances);
  const reb = (r: LeaderRow) => t(r).oreb + t(r).dreb;
  const rows: LeaderRow[] = {
    punti: qualified.filter((r) => t(r).points > 0),
    rimbalzi: qualified.filter((r) => reb(r) > 0),
    assist: qualified.filter((r) => t(r).assists > 0),
    valutazione: qualified,
    tiro: qualified.filter((r) => t(r).fga >= 2 * t(r).appearances),
    difesa: qualified.filter((r) => t(r).steals + t(r).blocks > 0),
  }[tab];

  const num = (key: string, label: string, v: (r: LeaderRow) => number, opts: { bold?: boolean; title?: string; fmt?: (x: number) => string } = {}): Column<LeaderRow> => ({
    key,
    label,
    title: opts.title,
    numeric: true,
    sort: v,
    render: (r) => (opts.bold ? <b>{(opts.fmt ?? dec)(v(r))}</b> : (opts.fmt ?? dec)(v(r))),
  });
  const int = (x: number) => String(x);
  const common: Column<LeaderRow>[] = [
    { key: 'name', label: 'Giocatore', sort: (r) => r.player.lastName, render: (r) => <PlayerCell game={game} player={r.player} size={30} /> },
    { key: 'role', label: 'Ruolo', sort: (r) => POSITIONS.indexOf(r.player.position), render: (r) => <PosBadge pos={r.player.position} /> },
    { key: 'team', label: 'Squadra', sort: (r) => game.teams[r.teamId].name, render: (r) => <TeamLink team={game.teams[r.teamId]} short size={18} /> },
    { key: 'ovr', label: 'OVR', numeric: true, sort: (r) => playerOvr(r.player), render: (r) => <Ovr value={playerOvr(r.player)} /> },
    num('apps', 'PG', (r) => t(r).appearances, { title: 'Partite giocate', fmt: int }),
    num('min', 'Min', (r) => pg(r, t(r).minutes), { title: 'Minuti a partita' }),
  ];
  const extra: Record<Tab, Column<LeaderRow>[]> = {
    punti: [
      num('ppg', 'Pt/g', (r) => pg(r, t(r).points), { bold: true, title: 'Punti a partita' }),
      num('pts', 'Pt', (r) => t(r).points, { title: 'Punti totali', fmt: int }),
      num('fg', 'TC%', (r) => pct(t(r).fgm, t(r).fga), { title: 'Tiri dal campo %' }),
      num('tp', '3P%', (r) => pct(t(r).tpm, t(r).tpa), { title: 'Tiri da 3 %' }),
      num('ft', 'TL%', (r) => pct(t(r).ftm, t(r).fta), { title: 'Tiri liberi %' }),
    ],
    rimbalzi: [
      num('rpg', 'Rim/g', (r) => pg(r, reb(r)), { bold: true, title: 'Rimbalzi a partita' }),
      num('or', 'Off/g', (r) => pg(r, t(r).oreb), { title: 'Rimbalzi offensivi a partita' }),
      num('dr', 'Dif/g', (r) => pg(r, t(r).dreb), { title: 'Rimbalzi difensivi a partita' }),
      num('reb', 'Tot', reb, { title: 'Rimbalzi totali', fmt: int }),
    ],
    assist: [
      num('apg', 'Ass/g', (r) => pg(r, t(r).assists), { bold: true, title: 'Assist a partita' }),
      num('tov', 'PP/g', (r) => pg(r, t(r).turnovers), { title: 'Palle perse a partita' }),
      num('ast', 'Tot', (r) => t(r).assists, { title: 'Assist totali', fmt: int }),
    ],
    valutazione: [
      num('pir', 'Val', (r) => t(r).avgRating, { bold: true, title: 'Valutazione media (PIR)' }),
      num('ppg', 'Pt/g', (r) => pg(r, t(r).points)),
      num('rpg', 'Rim/g', (r) => pg(r, reb(r))),
      num('apg', 'Ass/g', (r) => pg(r, t(r).assists)),
      num('pm', '+/-', (r) => pg(r, t(r).plusMinus), { title: 'Plus/minus a partita' }),
    ],
    tiro: [
      num('fg', 'TC%', (r) => pct(t(r).fgm, t(r).fga), { bold: true, title: 'Tiri dal campo %' }),
      num('two', '2P%', (r) => pct(t(r).fgm - t(r).tpm, t(r).fga - t(r).tpa), { title: 'Tiri da 2 %' }),
      num('tp', '3P%', (r) => pct(t(r).tpm, t(r).tpa), { title: 'Tiri da 3 %' }),
      num('tpm', '3PM', (r) => t(r).tpm, { title: 'Triple segnate', fmt: int }),
      num('ft', 'TL%', (r) => pct(t(r).ftm, t(r).fta), { title: 'Tiri liberi %' }),
    ],
    difesa: [
      num('spg', 'Rec/g', (r) => pg(r, t(r).steals), { bold: true, title: 'Palle recuperate a partita' }),
      num('bpg', 'Stp/g', (r) => pg(r, t(r).blocks), { title: 'Stoppate a partita' }),
      num('fpg', 'Falli/g', (r) => pg(r, t(r).fouls), { title: 'Falli commessi a partita' }),
    ],
  };
  const defaultKey = { punti: 'ppg', rimbalzi: 'rpg', assist: 'apg', valutazione: 'pir', tiro: 'fg', difesa: 'spg' }[tab];

  return (
    <>
      <PageHead eyebrow={competitionName(comp)} title="Statistiche">
        <LeaguePicker game={game} value={comp} onChange={setComp} />
      </PageHead>
      <div className="toolbar">
        <div className="tabs">
          {TABS.map((x) => (
            <button key={x} className={tab === x ? 'active' : ''} onClick={() => setTab(x)}>
              {x[0].toUpperCase() + x.slice(1)}
            </button>
          ))}
        </div>
        <select value={season} onChange={(e) => setSeason(Number(e.target.value))} aria-label="Stagione">
          {(seasons.length ? seasons : [game.meta.season]).map((s) => (
            <option key={s} value={s}>
              {seasonLabel(s)}
            </option>
          ))}
        </select>
        <span className="muted small">Minimo {minApps} partite giocate{tab === 'tiro' ? ', 2 tiri a partita' : ''}</span>
      </div>
      <div className="card flush">
      <SortableTable
        key={tab}
        rows={rows}
        columns={[...common, ...extra[tab]]}
        rowKey={(r) => r.player.id}
        defaultSort={{ key: defaultKey, desc: true }}
        rowClass={(r) => (r.teamId === game.meta.userTeamId ? 'user-row' : undefined)}
        testId="stats"
      />
      </div>
    </>
  );
}
