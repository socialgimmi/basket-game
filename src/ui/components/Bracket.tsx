import type { GameState, PlayoffRecord } from '../../engine/types';
import { TeamLink } from './Links';

/** Playoff bracket, round by round (single games or best-of series). */
export function Bracket({ game, record }: { game: GameState; record: PlayoffRecord }) {
  const rounds: string[] = [];
  for (const t of record.ties) if (!rounds.includes(t.round)) rounds.push(t.round);
  return (
    <div className="bracket" data-testid="bracket">
      {rounds.map((r) => (
        <div className="bracket-round" key={r}>
          <h3>{r}</h3>
          {record.ties
            .filter((t) => t.round === r)
            .map((t, i) => {
              const played = t.legs.length > 0;
              // Single game: the score; series: games won.
              const series = t.legs.length > 1 || (t.note ?? '').includes('serie');
              const homeGoals = !played ? '–' : series ? t.legs.filter((l) => l[0] > l[1]).length : t.legs[0][0];
              const awayGoals = !played ? '–' : series ? t.legs.filter((l) => l[1] > l[0]).length : t.legs[0][1];
              return (
                <div className="tie" key={i}>
                  <span className={`tie-team ${t.winnerId === t.homeId ? 'win' : ''}`}>
                    <TeamLink team={game.teams[t.homeId]} size={16} />
                    <span className="sc">{homeGoals}</span>
                  </span>
                  <span className={`tie-team ${t.winnerId === t.awayId ? 'win' : ''}`}>
                    <TeamLink team={game.teams[t.awayId]} size={16} />
                    <span className="sc">{awayGoals}</span>
                  </span>
                  <span className="tie-note">
                    {t.legs.map((l) => `${l[0]}-${l[1]}`).join(', ')}
                    {t.note ? ` · ${t.note}` : ''}
                  </span>
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
}
