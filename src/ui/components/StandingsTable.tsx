import { leagueOfCompetition, zonesOf, type Zone } from '../../engine/leagues/leagues';
import type { GameState, StandingRow } from '../../engine/types';
import { FormChips } from './Badges';
import { TeamLink } from './Links';

interface Props {
  game: GameState;
  table: StandingRow[];
  /** Show only these positions (0-based indices). */
  only?: number[];
  compact?: boolean;
  /** Competition, to colour promotion/relegation zones. */
  competitionId?: string;
  /** Custom zones and labels (European league phase). */
  zones?: (pos: number, size: number) => Zone;
  zoneLabels?: Partial<Record<Exclude<Zone, null>, string>>;
}

const ZONE_LABEL: Record<Exclude<Zone, null>, string> = {
  promotion: 'Promozione diretta',
  playoff: 'Playoff',
  playin: 'Play-in',
  playout: 'Playout',
  relegation: 'Retrocessione',
};

export function StandingsTable({ game, table, only, compact, competitionId, zones, zoneLabels }: Props) {
  const userId = game.meta.userTeamId;
  const n = table.length;
  const zoneOf = zones ?? (competitionId ? zonesOf(leagueOfCompetition(competitionId)) : null);
  const rows = table.map((r, i) => ({ r, pos: i + 1 })).filter((_, i) => !only || only.includes(i));
  return (
    <div className="table-wrap">
      <table data-testid="standings" className={compact ? 'compact' : undefined}>
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Squadra</th>
            {!compact && <th className="num" title="Giocate">G</th>}
            <th className="num" title="Vinte">V</th>
            <th className="num" title="Perse">P</th>
            {!compact && (
              <>
                <th className="num" title="Punti fatti">PF</th>
                <th className="num" title="Punti subiti">PS</th>
              </>
            )}
            {!compact && <th className="num" title="Differenza punti">+/-</th>}
            <th className="num" title="Punti in classifica (2 per vittoria)">Pt</th>
            {!compact && <th>Forma</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ r, pos }) => (
            <tr key={r.teamId} className={r.teamId === userId ? 'user-row' : undefined}>
              <td className="num">
                {(() => {
                  const z = zoneOf?.(pos, n) ?? null;
                  return (
                    <span className={`pos ${z ? `zone-${z}` : !zoneOf && pos <= 4 ? 'top' : ''}`} title={z ? (zoneLabels?.[z] ?? ZONE_LABEL[z]) : undefined}>
                      {pos}
                    </span>
                  );
                })()}
              </td>
              <td>
                <TeamLink team={game.teams[r.teamId]} size={compact ? 18 : 22} />
              </td>
              {!compact && <td className="num">{r.played}</td>}
              <td className="num">{r.won}</td>
              <td className="num">{r.lost}</td>
              {!compact && (
                <>
                  <td className="num">{r.pointsFor}</td>
                  <td className="num">{r.pointsAgainst}</td>
                </>
              )}
              {!compact && (
                <td className="num">
                  {r.pointsFor - r.pointsAgainst > 0 ? '+' : ''}
                  {r.pointsFor - r.pointsAgainst}
                </td>
              )}
              <td className="num">
                <b style={{ fontSize: 15 }}>{r.points}</b>
              </td>
              {!compact && (
                <td>
                  <FormChips form={r.form} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
