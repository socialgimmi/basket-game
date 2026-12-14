import { useState } from 'react';
import { LEAGUE_BY_ID, leagueOfCompetition } from '../../engine/leagues/leagues';
import { playoffSeries, playoffTies, playoffWinner } from '../../engine/league/playoffs';
import { computeStandings } from '../../engine/league/standings';
import { useGame } from '../../store/gameStore';
import { Bracket } from '../components/Bracket';
import { Card, PageHead } from '../components/Page';
import { StandingsTable } from '../components/StandingsTable';
import { seasonLabel } from '../format';
import { competitionName, LeaguePicker, userCompetitionId } from '../leagues';

export function Standings() {
  const game = useGame();
  const [comp, setComp] = useState(() => userCompetitionId(game));
  const current = computeStandings(game.teams, game.fixtures, comp, game.meta.season);
  // In the off-season the new calendar does not exist yet: show the last final table.
  const last = [...game.history].reverse().find((h) => h.competitionId === comp);
  const useLast = current.length === 0 && last !== undefined;
  const table = useLast ? last.table : current;
  const season = useLast ? last.season : game.meta.season;
  const leagueId = leagueOfCompetition(comp);
  const lastSummaries = game.history.filter((h) => h.season === game.history.at(-1)?.season && h.leagueId === leagueId);
  const league = LEAGUE_BY_ID[leagueId];
  const liveTies = useLast ? [] : playoffTies(playoffSeries(game, leagueId));
  const liveWinner = liveTies.length ? playoffWinner(game, leagueId) : null;
  const playoffs = lastSummaries.flatMap((h) => h.playoffs).filter((r, i, a) => a.findIndex((x) => x.name === r.name) === i);

  return (
    <>
      <PageHead eyebrow={competitionName(comp)} title={`Classifica ${seasonLabel(season)}${useLast ? ' (finale)' : ''}`}>
        <LeaguePicker game={game} value={comp} onChange={setComp} testId="league-picker" />
      </PageHead>
      {table.length === 0 ? (
        <div className="card empty">Classifica non ancora disponibile.</div>
      ) : (
        <div className="card flush">
          <StandingsTable game={game} table={table} competitionId={comp} />
        </div>
      )}
      <div className="zone-legend">
        <span>
          <i style={{ background: 'var(--accent)' }} /> Playoff / promozione diretta
        </span>
        <span>
          <i style={{ background: 'var(--info)' }} /> Playoff o play-in
        </span>
        <span>
          <i style={{ background: 'var(--warn)' }} /> Playout
        </span>
        <span>
          <i style={{ background: 'var(--danger)' }} /> Retrocessione
        </span>
        <span>2 punti a vittoria. A parità: scontri diretti, differenza punti negli scontri diretti, differenza punti generale, punti segnati.</span>
      </div>
      {league?.playoff && !useLast && (
        <Card
          title={`${league.playoff.name} ${seasonLabel(game.meta.season)}`}
          className="mt-16"
          action={liveWinner !== null ? <span className="badge green">Vince {game.teams[liveWinner].name}</span> : undefined}
        >
          <p className="small muted" style={{ marginTop: 0 }}>
            {league.playoff.from && league.playoff.from > 1 ? `La 1ª classificata è promossa direttamente; dalla ${league.playoff.from}ª alla ${league.playoff.from + league.playoff.teams - 1}ª` : `Le prime ${league.playoff.teams}`}
            {league.playoff.playIn ? ' (7ª-10ª al play-in)' : ''} giocano i playoff: {league.playoff.bestOf.map((b, i) => `${['quarti', 'semifinali', 'finale'][i] ?? 'turno'} al meglio delle ${b}`).join(', ')}.
            Il fattore campo va alla squadra meglio classificata.
          </p>
          {liveTies.length === 0 ? <p className="muted small">I playoff inizieranno al termine della stagione regolare.</p> : <Bracket game={game} record={{ name: league.playoff.name, leagueId, ties: liveTies, winnerId: liveWinner ?? -1, outcome: '' }} />}
        </Card>
      )}
      {playoffs.length > 0 && (
        <div className="stack" style={{ marginTop: 16 }}>
          {playoffs.map((rec) => (
            <Card key={rec.name} title={`${rec.name} ${seasonLabel(lastSummaries[0].season)}`} action={<span className="badge green">Vince {game.teams[rec.winnerId].name} · {rec.outcome}</span>}>
              <Bracket game={game} record={rec} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
