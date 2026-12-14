import { useState, type ReactNode } from 'react';
import { matchesPosition, PositionFilter, positionOrder, type PositionFilterValue } from './PositionFilter';
import { pct, playerSeasonTotals } from '../../engine/league/stats';
import { ageOf, formatWeight, playerOvr } from '../../engine/ratings';
import { ATTRIBUTE_KEYS, type AttributeKey, type GameState, type Player } from '../../engine/types';
import { scoutedPotential } from '../../engine/youth/academy';
import { ATTRIBUTE_LABEL, ATTRIBUTE_SHORT, dec, heightLabel, money, ratingClass, seasonLabel, textRatingClass } from '../format';
import { FitnessBar, Ovr, PosBadge, StatusBadges } from './Badges';
import { PlayerCell } from './Links';
import { SortableTable, type Column } from './SortableTable';

const ALL_ATTRS: readonly AttributeKey[] = ATTRIBUTE_KEYS;

export function PotentialCell({ game, p }: { game: GameState; p: Player }) {
  const pot = scoutedPotential(game, p);
  if (pot.low === pot.high) return <span className="muted">—</span>;
  return <span className="pot-range" title="Potenziale stimato dagli osservatori">{pot.low}–{pot.high}</span>;
}

interface Props {
  game: GameState;
  players: Player[];
  /** Extra column with actions (e.g. promote, sell). */
  actions?: (p: Player) => ReactNode;
  testId?: string;
}

export function RosterTable({ game, players, actions, testId = 'roster' }: Props) {
  const [role, setRole] = useState<PositionFilterValue>('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'generale' | 'attributi' | 'statistiche' | 'contratti'>('generale');
  const season = game.meta.season;
  const q = query.trim().toLowerCase();
  const rows = players.filter((p) => matchesPosition(p, role) && (!q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q)));

  const base: Column<Player>[] = [
    { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerCell game={game} player={p} sub={<span>{ageOf(p, season)} anni</span>} /> },
    { key: 'role', label: 'Ruolo', sort: (p) => positionOrder(p) * 1000 - playerOvr(p), render: (p) => <PosBadge pos={p.position} alt={p.altPositions} /> },
    { key: 'ovr', label: 'OVR', title: 'Valutazione complessiva', numeric: true, sort: (p) => playerOvr(p), render: (p) => <Ovr value={playerOvr(p)} /> },
  ];
  let middle: Column<Player>[];
  if (view === 'generale') {
    middle = [
      { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
      { key: 'height', label: 'Alt', title: 'Altezza', numeric: true, sort: (p) => p.height, render: (p) => heightLabel(p.height) },
      { key: 'weight', label: 'Peso', numeric: true, sort: (p) => p.weight, render: (p) => formatWeight(p.weight) },
      { key: 'pot', label: 'Potenziale', sort: (p) => scoutedPotential(game, p).high, render: (p) => <PotentialCell game={game} p={p} /> },
      { key: 'fit', label: 'Condizione', numeric: true, sort: (p) => p.fitness, render: (p) => <FitnessBar value={p.fitness} /> },
      { key: 'value', label: 'Valore', numeric: true, sort: (p) => p.value, render: (p) => money(p.value) },
      { key: 'status', label: 'Stato', render: (p) => <span className="row">{<StatusBadges p={p} season={season} />}</span> },
    ];
  } else if (view === 'attributi') {
    middle = ALL_ATTRS.map((k) => ({
      key: k,
      label: ATTRIBUTE_SHORT[k],
      title: ATTRIBUTE_LABEL[k],
      numeric: true,
      sort: (p: Player) => p.attrs[k],
      render: (p: Player) => <b className={textRatingClass(p.attrs[k])}>{p.attrs[k]}</b>,
    }));
  } else if (view === 'statistiche') {
    const t = (p: Player) => playerSeasonTotals(p, season);
    const pg = (x: number, p: Player) => (t(p).appearances ? x / t(p).appearances : 0);
    middle = [
      { key: 'apps', label: 'PG', title: 'Presenze', numeric: true, sort: (p) => t(p).appearances, render: (p) => t(p).appearances },
      { key: 'min', label: 'Min', title: 'Minuti a partita', numeric: true, sort: (p) => pg(t(p).minutes, p), render: (p) => dec(pg(t(p).minutes, p)) },
      { key: 'pts', label: 'Pt', title: 'Punti a partita', numeric: true, sort: (p) => pg(t(p).points, p), render: (p) => <b>{dec(pg(t(p).points, p))}</b> },
      { key: 'reb', label: 'Rim', title: 'Rimbalzi a partita', numeric: true, sort: (p) => pg(t(p).oreb + t(p).dreb, p), render: (p) => dec(pg(t(p).oreb + t(p).dreb, p)) },
      { key: 'ast', label: 'Ass', title: 'Assist a partita', numeric: true, sort: (p) => pg(t(p).assists, p), render: (p) => dec(pg(t(p).assists, p)) },
      { key: 'fg', label: 'T2+T3%', title: 'Percentuale al tiro dal campo', numeric: true, sort: (p) => pct(t(p).fgm, t(p).fga), render: (p) => (t(p).fga ? dec(pct(t(p).fgm, t(p).fga)) : '–') },
      { key: 'tp', label: '3P%', title: 'Percentuale da tre', numeric: true, sort: (p) => pct(t(p).tpm, t(p).tpa), render: (p) => (t(p).tpa ? dec(pct(t(p).tpm, t(p).tpa)) : '–') },
      { key: 'rating', label: 'Val', title: 'Valutazione media (PIR)', numeric: true, sort: (p) => t(p).avgRating, render: (p) => (t(p).appearances ? <b className={ratingClass(50 + t(p).avgRating * 2).replace('r-', 't-')}>{dec(t(p).avgRating)}</b> : '–') },
    ];
  } else {
    middle = [
      { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
      { key: 'value', label: 'Valore', numeric: true, sort: (p) => p.value, render: (p) => money(p.value) },
      { key: 'salary', label: 'Stipendio', title: 'Stipendio annuo', numeric: true, sort: (p) => p.contract.salary, render: (p) => money(p.contract.salary) },
      { key: 'exp', label: 'Scadenza', numeric: true, sort: (p) => p.contract.expiresSeason, render: (p) => seasonLabel(p.contract.expiresSeason) },
    ];
  }
  const tail: Column<Player>[] = actions ? [{ key: 'actions', label: '', render: (p) => <div className="row" style={{ justifyContent: 'flex-end' }}>{actions(p)}</div> }] : [];

  return (
    <>
      <div className="toolbar">
        <PositionFilter value={role} onChange={setRole} />
        <input className="search" placeholder="Cerca giocatore" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cerca" />
        <div className="tabs">
          {(['generale', 'attributi', 'statistiche', 'contratti'] as const).map((v) => (
            <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
        <span className="muted small">{rows.length} giocatori</span>
      </div>
      <div className="card flush">
        <SortableTable rows={rows} columns={[...base, ...middle, ...tail]} rowKey={(p) => p.id} defaultSort={{ key: 'role', desc: false }} testId={testId} />
      </div>
    </>
  );
}
