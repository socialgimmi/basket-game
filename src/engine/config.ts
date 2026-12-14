/**
 * BALANCING PARAMETERS
 *
 * Every number that tunes the game lives here, grouped by subsystem. The engine
 * reads these values instead of using magic numbers, so the game can be
 * rebalanced by editing this file only. After changing match parameters, run
 * `npm test`: the statistical test checks that results stay realistic.
 */

import type { AttributeKey, CoachStyle, FormationId, Position, Role } from './types';

// ---------------------------------------------------------------------------
// League and world generation
// ---------------------------------------------------------------------------

export const LEAGUE = {
  /** First season of a new game. */
  startSeason: 2027,
};

export const GENERATION = {
  /**
   * Squad template: how many players per role (G esterni, F ali, C centri).
   * Each count can randomly vary by `rosterVariation`, keeping squads within
   * 12-15 players: 12 go on the game sheet, the rest are depth and youngsters.
   */
  rosterTemplate: { G: 5, F: 5, C: 3 } as Record<Role, number>,
  rosterVariation: { G: 1, F: 1, C: 0 } as Record<Role, number>,
  minRoster: 12,
  maxRoster: 15,
  /** Typical starters per role (used only to decide who is "first five" and who is depth). */
  startersPerRole: { G: 2, F: 2, C: 1 } as Record<Role, number>,
  /** Average OVR of starters for the weakest and the strongest team (leagues override it). */
  teamStrengthMin: 62,
  teamStrengthMax: 80,
  /** Spread (standard deviation) of individual OVR around the team level. */
  playerOvrSd: 3.2,
  /** OVR drop for bench players compared to starters: random in [min, max]. */
  depthPenaltyMin: 2,
  depthPenaltyMax: 11,
  /** Each squad includes this many young prospects (low OVR, high potential). */
  prospectsPerTeam: 2,
  prospectAgeMin: 17,
  prospectAgeMax: 20,
  /** Age range and peak of the age distribution of regular players. */
  ageMin: 19,
  ageMax: 37,
  agePeak: 27,
  ageSd: 4.2,
  /** Standard deviation of each attribute around the player's level. */
  attributeSd: 5,
  /** Age at which players have usually reached their potential. */
  peakAge: 27,
  /**
   * Extra potential (OVR points) for each year a player is younger than
   * `peakAge`, on average; actual growth is random around it.
   */
  potentialPerYear: 1.3,
  potentialSd: 5,
  /** Contracts last between 1 and this many seasons. */
  maxContractYears: 4,
  /** Free agents created with the world for each league, at that league's level. */
  freeAgentsPerLeague: 10,
  /** Free agents are about this many OVR points below the weakest team. */
  freeAgentOvrGap: 4,
  /** Reputation (0-100) of the weakest and strongest team. */
  reputationMin: 40,
  reputationMax: 92,
  /** Random spread around the tier values (strength fraction, reputation points). */
  tierStrengthSd: 0.07,
  tierReputationSd: 3,
};

/** Height (cm) by position: average and standard deviation. */
export const HEIGHT: Record<Position, [number, number]> = {
  PG: [189, 4],
  SG: [195, 3.5],
  SF: [201, 3],
  PF: [206, 3],
  C: [211, 3.5],
};

/**
 * Body mass index (kg/m²) by position: average and standard deviation. Weight
 * = BMI × height². Guards are lean (≈ 85 kg at 1,90), centres heavy (≈ 113 kg
 * at 2,11).
 */
export const BMI: Record<Position, [number, number]> = {
  PG: [23.4, 1.2],
  SG: [23.6, 1.2],
  SF: [24.2, 1.2],
  PF: [25.0, 1.3],
  C: [25.6, 1.4],
};

/**
 * Effect of the body on the attributes a player shows on the court, relative
 * to the average body of the position he plays: points per 5 cm of height
 * and per 5 kg of weight above (or below) the average for that position at
 * that height. Different by role: height is worth most to a centre under the
 * basket, extra weight costs a guard the most in speed. Each attribute moves
 * at most `cap` points.
 */
export const PHYSICAL = {
  height: {
    G: { rebounding: 1.5, block: 1.5, perimeterDef: 1.5, threePoint: 0.5, interiorDef: 1, speed: -1.5, ballHandling: -1 },
    F: { rebounding: 2, block: 2, interiorDef: 1.5, finishing: 1, perimeterDef: 0.5, speed: -1 },
    C: { rebounding: 3, block: 3, interiorDef: 2.5, finishing: 1.5, post: 1, speed: -0.5 },
  } as Record<Role, Partial<Record<AttributeKey, number>>>,
  weight: {
    G: { strength: 2.5, post: 0.5, speed: -2.5, athleticism: -1.5, stamina: -1.5, perimeterDef: -1.5 },
    F: { strength: 3, post: 1, interiorDef: 1, rebounding: 0.5, speed: -2, athleticism: -1.5, stamina: -1 },
    C: { strength: 3, post: 2, interiorDef: 1.5, rebounding: 1, speed: -1.5, athleticism: -1, stamina: -1.5 },
  } as Record<Role, Partial<Record<AttributeKey, number>>>,
  cap: 8,
  /** Yearly weight change after this age (kg): veterans put on weight. */
  weightGainAge: 29,
  weightGainPerYear: 0.6,
};

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

/**
 * OVR weights per playing position: OVR = sum(attribute * weight). Each row
 * sums to 1. The same attributes count differently in each position: a
 * playmaker lives on ball handling, passing and reading the game, a centre on
 * rebounds, defence of the paint and finishing near the basket.
 */
export const POSITION_WEIGHTS: Record<Position, Partial<Record<AttributeKey, number>>> = {
  PG: { ballHandling: 0.18, passing: 0.18, iq: 0.1, speed: 0.1, threePoint: 0.1, perimeterDef: 0.08, midRange: 0.06, steal: 0.05, finishing: 0.05, composure: 0.05, freeThrow: 0.03, stamina: 0.02 },
  SG: { threePoint: 0.18, midRange: 0.12, perimeterDef: 0.12, speed: 0.09, ballHandling: 0.09, finishing: 0.08, athleticism: 0.07, passing: 0.06, freeThrow: 0.05, steal: 0.05, composure: 0.05, iq: 0.04 },
  SF: { threePoint: 0.12, finishing: 0.11, perimeterDef: 0.11, athleticism: 0.1, midRange: 0.09, rebounding: 0.07, speed: 0.07, interiorDef: 0.06, ballHandling: 0.06, iq: 0.06, passing: 0.05, strength: 0.05, steal: 0.05 },
  PF: { rebounding: 0.15, interiorDef: 0.13, finishing: 0.12, strength: 0.11, post: 0.08, midRange: 0.08, athleticism: 0.08, block: 0.07, threePoint: 0.06, iq: 0.06, perimeterDef: 0.03, passing: 0.03 },
  C: { rebounding: 0.18, interiorDef: 0.17, block: 0.13, finishing: 0.13, strength: 0.12, post: 0.1, athleticism: 0.07, iq: 0.05, freeThrow: 0.03, passing: 0.02 },
};

/**
 * Attribute profile per role: offset of each attribute from the player's
 * general level when generating him. Guards handle and shoot, centres
 * rebound, block and finish inside.
 */
export const ROLE_PROFILES: Record<Role, Record<AttributeKey, number>> = {
  G: {
    speed: 5, athleticism: 0, stamina: 3, strength: -8, finishing: -2, post: -18, midRange: 2, threePoint: 4, freeThrow: 5,
    ballHandling: 6, passing: 4, perimeterDef: 3, interiorDef: -14, steal: 4, block: -18, rebounding: -14, iq: 2, composure: 0,
  },
  F: {
    speed: 0, athleticism: 3, stamina: 1, strength: 2, finishing: 2, post: -4, midRange: 0, threePoint: -2, freeThrow: -1,
    ballHandling: -5, passing: -4, perimeterDef: 0, interiorDef: 0, steal: -2, block: -4, rebounding: 2, iq: 0, composure: 0,
  },
  C: {
    speed: -10, athleticism: 2, stamina: -3, strength: 8, finishing: 5, post: 6, midRange: -8, threePoint: -20, freeThrow: -12,
    ballHandling: -20, passing: -10, perimeterDef: -12, interiorDef: 7, steal: -10, block: 7, rebounding: 8, iq: 0, composure: -2,
  },
};

/** Extra attribute offsets of each position on top of its role profile (generation). */
export const POSITION_TWEAKS: Record<Position, Partial<Record<AttributeKey, number>>> = {
  PG: { passing: 7, ballHandling: 6, iq: 3, threePoint: -2, strength: -4, rebounding: -4, athleticism: -2 },
  SG: { threePoint: 6, midRange: 4, passing: -5, ballHandling: -3, athleticism: 2 },
  SF: { perimeterDef: 2, threePoint: 2, rebounding: -3, strength: -3, post: -4, athleticism: 2 },
  PF: { rebounding: 5, strength: 4, interiorDef: 4, threePoint: -6, perimeterDef: -3, ballHandling: -4, speed: -3 },
  C: {},
};

/** Share of each position within its role, for generated squads and new players. */
export const POSITION_SHARE: Record<Position, number> = {
  PG: 0.45, SG: 0.55,
  SF: 0.5, PF: 0.5,
  C: 1,
};

/** Chance that a generated player can also play each closely related position. */
export const ALT_POSITION_CHANCE = 0.4;

// ---------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------

/**
 * Player values and wages, on the scale of European basketball (euro, gross
 * cost for the club). League economy 1 = Serie A: a 70-OVR player earns about
 * 270k a season, an 80-OVR player about 1.2M, the stars of the top
 * continental competition (85-90) 2-5M. "Value" is the buyout a club asks to
 * release a player under contract.
 */
export const ECONOMY = {
  /** Buyout value of a 60-OVR player in his prime. */
  valueAt60: 70_000,
  /** Value grows by this factor per OVR point (exponential). */
  valueGrowthPerPoint: 0.15,
  /** Multiplier on value by age bracket (upper bound inclusive). */
  valueAgeFactors: [
    { maxAge: 20, factor: 1.3 },
    { maxAge: 23, factor: 1.15 },
    { maxAge: 28, factor: 1.0 },
    { maxAge: 30, factor: 0.85 },
    { maxAge: 32, factor: 0.6 },
    { maxAge: 34, factor: 0.35 },
    { maxAge: 99, factor: 0.18 },
  ],
  /** Extra value for each point of potential above current OVR (young players). */
  valuePotentialPerPoint: 0.06,
  minValue: 5_000,
  /** Yearly salary of a 60-OVR player. */
  salaryAt60: 150_000,
  salaryGrowthPerPoint: 0.12,
  minSalary: 25_000,
  /** Older players ask for a bit more relative to their level. */
  salaryVeteranBonus: 0.12,
  /**
   * League economy (LeagueDef.econ, 1 = Serie A) applied to wages and values
   * with a softer curve: factor = econ ^ exponent.
   */
  wageEconExponent: 0.8,
  valueEconExponent: 0.6,
  /** Ticket prices follow the league economy even more softly. */
  ticketEconExponent: 0.45,
  /** Floor for yearly salaries in the poorest leagues. */
  absoluteMinSalary: 12_000,
};

// ---------------------------------------------------------------------------
// Lineups and role fit
// ---------------------------------------------------------------------------

/**
 * Multiplier on a player's rating when he plays in a slot of another position
 * (row = natural position, column = slot position). Neighbouring positions
 * (playmaker and guardia, ala piccola and ala grande, ala grande and centro)
 * cost little; a playmaker at centre a lot.
 */
export const POSITION_FIT: Record<Position, Record<Position, number>> = {
  PG: { PG: 1, SG: 0.93, SF: 0.8, PF: 0.64, C: 0.55 },
  SG: { PG: 0.9, SG: 1, SF: 0.93, PF: 0.72, C: 0.6 },
  SF: { PG: 0.76, SG: 0.92, SF: 1, PF: 0.92, C: 0.76 },
  PF: { PG: 0.62, SG: 0.72, SF: 0.9, PF: 1, C: 0.93 },
  C: { PG: 0.55, SG: 0.6, SF: 0.74, PF: 0.92, C: 1 },
};

/** Fit in a position the player has learned (see Player.altPositions). */
export const ALT_POSITION_FIT = 0.97;

export const LINEUP = {
  /** CPU clubs: bonus (sum of ratings) for their favourite lineups among near-equal ones. */
  formationTaste: 2,
  /** Players on the bench: 12 on the game sheet. */
  benchSize: 7,
  /**
   * Rating multiplier from fitness: factor = 1 - fitnessImpact * (100 - fitness) / 100.
   * With 0.35, a player at 70 fitness plays at ~90% of his level.
   */
  fitnessImpact: 0.35,
  /** Bonus (fraction of rating) for players who started the previous game: a stable starting five. */
  continuityBonus: 0.02,
};

// ---------------------------------------------------------------------------
// Game simulation (possession by possession)
// ---------------------------------------------------------------------------

/**
 * How each slot role weighs in the team units. Units are on the OVR scale:
 * inside / outside scoring, playmaking, perimeter and interior defence,
 * rebounding are averages of the five on the floor.
 */
export const MATCH = {
  /** FIBA rules: four 10-minute periods, 5-minute overtimes. */
  periodSeconds: 600,
  periods: 4,
  overtimeSeconds: 300,

  // --- Pace -----------------------------------------------------------------
  /**
   * Seconds used by a possession: base + uniform random in ±spread. A
   * possession continued after an offensive rebound uses `putbackSeconds`.
   * With 16.4 s European games have about 72 possessions per team.
   */
  possessionSeconds: 16.4,
  possessionSpread: 6,
  putbackSeconds: 6,

  // --- Turnovers ------------------------------------------------------------
  /** Turnover share of possessions for equal teams (~13%). */
  turnoverBase: 0.16,
  /** Ball security (handling + passing) vs pressure (steal + perimeter defence): effect per point. */
  turnoverPerPoint: 0.0025,
  /** Share of turnovers that are steals. */
  stealShare: 0.55,

  // --- Shot selection -------------------------------------------------------
  /** Usage weight of each position for the shooter choice (multiplied by the player's scoring skill). */
  usageWeight: { PG: 1.0, SG: 1.15, SF: 1.05, PF: 0.95, C: 0.9 } as Record<Position, number>,
  /** Exponent of (scoring skill / 65): stars take more shots. */
  usagePower: 3,
  /**
   * Shot mix for a player: weight of each shot type =
   * base × (attribute / 60)^power. European teams take about 38-40% of their
   * shots from three.
   */
  shotMix: {
    rim: { base: 1.0, power: 2.2 },
    mid: { base: 0.35, power: 2.2 },
    three: { base: 0.95, power: 3.2 },
  },

  // --- Shooting -------------------------------------------------------------
  /** Make probability for equal shooter and defence; ± per rating point of difference. */
  makeBase: { rim: 0.55, mid: 0.375, three: 0.335 } as Record<'rim' | 'mid' | 'three', number>,
  makePerPoint: { rim: 0.003, mid: 0.0025, three: 0.0025 } as Record<'rim' | 'mid' | 'three', number>,
  /** Probability that a shot attempt is fouled (free throws follow). */
  shootingFoul: { rim: 0.2, mid: 0.07, three: 0.018 } as Record<'rim' | 'mid' | 'three', number>,
  /** A fouled shot still goes in with this share of the normal probability (and-one). */
  andOneFactor: 0.45,
  /** Block probability of a missed rim / mid-range shot (scaled by the defenders' blocking). */
  blockOnMiss: { rim: 0.2, mid: 0.08, three: 0.03 } as Record<'rim' | 'mid' | 'three', number>,
  /** Free-throw percentage = base + perPoint × free-throw attribute (clamped). */
  freeThrowBase: 0.43,
  freeThrowPerPoint: 0.0047,
  /** Non-shooting fouls per possession; from the 5th team foul of a period they give two free throws. */
  nonShootingFoul: 0.13,
  teamFoulBonus: 4,
  /** Personal fouls that disqualify a player. */
  foulOut: 5,

  // --- Rebounds and assists --------------------------------------------------
  /** Offensive rebound share of missed shots for equal teams; ± per point of rebounding difference. */
  offRebBase: 0.27,
  offRebPerPoint: 0.004,
  /** Assisted share of made baskets by shot type. */
  assistShare: { rim: 0.45, mid: 0.38, three: 0.72 } as Record<'rim' | 'mid' | 'three', number>,
  /** Assist weight by position (multiplied by passing skill). */
  assistWeight: { PG: 3.2, SG: 1.4, SF: 1.1, PF: 0.8, C: 0.7 } as Record<Position, number>,
  /** Rebound weight by position (multiplied by rebounding skill). */
  reboundWeight: { PG: 0.45, SG: 0.55, SF: 0.85, PF: 1.35, C: 1.6 } as Record<Position, number>,

  // --- Home court, clutch ------------------------------------------------------
  /** Home team: extra make probability and fewer turnovers. */
  homeMakeBonus: 0.02,
  homeTurnoverBonus: 0.01,

  // --- Rotation ---------------------------------------------------------------
  /** Energy (0-100) lost per minute on the floor by a 50-stamina player; regained per minute on the bench. */
  energyDrainPerMinute: 2.7,
  energyRecoveryPerMinute: 2.6,
  /** In-game performance from energy: factor = 1 - energyImpact × (100 - energy) / 100. */
  energyImpact: 0.55,
  /** A substitute comes in when he is at least this much better than the tired player (hysteresis). */
  subMargin: 1.04,
  /** Below this energy a player asks for a rest: his rotation value drops by `tiredPenalty`. */
  restEnergy: 76,
  tiredPenalty: 0.86,
  /** A rested player is ready to come back at this energy (or close to his fitness). */
  readyEnergy: 90,
  /** Garbage time: last minutes of a game decided by this margin, the bench plays. */
  garbageMargin: 18,
  garbageSeconds: 240,

  // --- Discipline and injuries ----------------------------------------------------
  /** Ejections (disqualifying / second unsportsmanlike foul) per team per game. */
  ejectionsPerTeam: 0.012,
  /** Ban after an ejection. */
  ejectionBan: 1,
  /** Probability per player per 40 minutes of an in-game injury. */
  injuryPer40: 0.011,
};

/** Injury types and duration ranges (games missed). */
export const INJURIES: { type: string; weight: number; min: number; max: number }[] = [
  { type: 'Contusione', weight: 30, min: 1, max: 1 },
  { type: 'Distorsione alla caviglia', weight: 24, min: 1, max: 4 },
  { type: 'Affaticamento muscolare', weight: 18, min: 1, max: 2 },
  { type: 'Stiramento', weight: 12, min: 2, max: 5 },
  { type: 'Infortunio alla schiena', weight: 7, min: 2, max: 6 },
  { type: 'Lesione muscolare', weight: 6, min: 4, max: 9 },
  { type: 'Infortunio al ginocchio', weight: 2.5, min: 8, max: 20 },
  { type: 'Rottura del tendine d’Achille', weight: 0.5, min: 25, max: 45 },
];

// ---------------------------------------------------------------------------
// Fitness between matches
// ---------------------------------------------------------------------------

export const FATIGUE = {
  /**
   * Fitness lost by playing 40 minutes, for a player with 50 stamina. Scaled
   * by minutes played; each stamina point above 50 reduces it by
   * `physicalRelief` (a 90-stamina player loses ~30% less).
   */
  matchCost: 16,
  physicalRelief: 0.0075,
  /** Fitness recovered by every player at each round (rest between games). */
  recoveryPerRound: 11,
  /** Fitness of injured players does not drop below this. */
  minFitness: 40,
};

// ---------------------------------------------------------------------------
// End of season: progression, retirements, youth
// ---------------------------------------------------------------------------

export const PROGRESSION = {
  /**
   * Share of the gap to potential closed in one season, by age (upper bound
   * inclusive). A 19-year-old 60 OVR with 80 potential grows ~5 points.
   */
  growthShare: [
    { maxAge: 21, share: 0.26 },
    { maxAge: 24, share: 0.22 },
    { maxAge: 27, share: 0.3 },
  ],
  /** Average yearly change after the peak, by age (upper bound inclusive). */
  decline: [
    { maxAge: 29, delta: 0 },
    { maxAge: 30, delta: -0.2 },
    { maxAge: 31, delta: -0.6 },
    { maxAge: 32, delta: -1.1 },
    { maxAge: 33, delta: -1.7 },
    { maxAge: 34, delta: -2.3 },
    { maxAge: 35, delta: -3.0 },
    { maxAge: 99, delta: -4.0 },
  ],
  /** Random part of the yearly change (standard deviation, OVR points). */
  noiseSd: 1.8,
  /** Random re-evaluation of young players' potential (standard deviation). */
  potentialDriftSd: 1.5,
  /** Ages up to which potential can still drift. */
  potentialDriftMaxAge: 23,
  /**
   * How the change is spread over attributes when declining: speed and
   * athleticism fall faster, shooting and basketball IQ slower.
   */
  declineAttributeFactor: {
    speed: 1.7, athleticism: 1.7, stamina: 1.4, strength: 0.9, finishing: 0.9, post: 0.6, midRange: 0.5, threePoint: 0.5, freeThrow: 0.3,
    ballHandling: 0.8, passing: 0.4, perimeterDef: 1.3, interiorDef: 0.9, steal: 1.2, block: 1.3, rebounding: 1.0, iq: 0.2, composure: 0.2,
  } as Partial<Record<AttributeKey, number>>,
  /** Random noise per attribute (standard deviation) in each yearly update. */
  attributeNoiseSd: 1.2,
};

export const RETIREMENT = {
  /** Probability of retiring at the end of the season, by age (upper bound inclusive). */
  byAge: [
    { maxAge: 32, p: 0 },
    { maxAge: 33, p: 0.05 },
    { maxAge: 34, p: 0.12 },
    { maxAge: 35, p: 0.25 },
    { maxAge: 36, p: 0.45 },
    { maxAge: 37, p: 0.65 },
    { maxAge: 38, p: 0.85 },
    { maxAge: 99, p: 1 },
  ],
  /** Extra probability for players without a club (aged 30+). */
  freeAgentBonus: 0.3,
  /** Free agents unsigned for a whole season leave professional basketball with this probability... */
  idleFreeAgentExit: 0.75,
  /** ...always if they are below the level of the weakest league (OVR under this). */
  idleFreeAgentMinOvr: 50,
  /** Extra probability for weak veterans (aged 30+, OVR below this). */
  weakOvr: 56,
  weakBonus: 0.15,
};

export const YOUTH = {
  /** New youth-team players per club per season: random in [min, max], +1 at level 4-5. */
  perTeamMin: 1,
  perTeamMax: 2,
  ageMin: 15,
  ageMax: 17,
  /** Youth players at world creation. */
  initialSize: 4,
  /** Maximum youth squad size (the weakest prospects are released). */
  squadMax: 10,
  /** Youth players reaching this age must join the first team or leave. */
  graduationAge: 20,
  /**
   * Their OVR is around (level - gap), with this spread. The level mixes the
   * team's own level and the league average (weight below), so weak clubs
   * slowly catch up instead of sinking forever.
   */
  leagueLevelWeight: 0.5,
  ovrGap: 20,
  ovrSd: 4,
  /** Academy level effect on new players: OVR and potential per level above 1. */
  levelOvrBonus: 1,
  levelPotentialBonus: 1,
  /** Free agents kept available on the market after each off-season, per league. */
  freeAgentPoolPerLeague: 10,
  /** Scouting: chance that a new youth player comes from the scouted country / plays the scouted role. */
  scoutRegionChance: 0.7,
  scoutRoleChance: 0.75,
  /** A network abroad finds slightly better prospects, at a yearly cost (home focus is cheaper). */
  scoutAbroadPotential: 2,
  scoutAbroadCost: 160_000,
  scoutHomeCost: 45_000,
  /** Development loans: minimum age, target club level (player OVR + gap), appearances for the full bonus. */
  loanMinAge: 17,
  loanLevelGap: 4,
  loanRegularApps: 15,
};

/** In-season training of youth players. */
export const TRAINING = {
  /** Youth players train (develop a little) every this many rounds. */
  everyRounds: 4,
  /** Growth multiplier by academy level (index = level). */
  levelGrowth: [0, 0.85, 0.95, 1.05, 1.15, 1.25],
  /** Attribute emphasis of each focus (others get `otherFactor`). */
  focus: {
    bilanciato: [],
    regia: ['ballHandling', 'passing', 'iq'],
    tiro: ['finishing', 'midRange', 'threePoint', 'freeThrow'],
    difesa: ['perimeterDef', 'interiorDef', 'steal', 'block'],
    fisico: ['speed', 'athleticism', 'stamina', 'strength'],
    lunghi: ['post', 'rebounding', 'block', 'interiorDef', 'strength'],
  } as Record<string, AttributeKey[]>,
  focusFactor: 2,
  otherFactor: 0.75,
  /** Uncertainty (± OVR points) of scouted potential by the user's academy level (index = level). */
  scoutError: [0, 8, 6, 5, 4, 3],
};


// ---------------------------------------------------------------------------
// Contracts, transfers, finances
// ---------------------------------------------------------------------------

export const CONTRACTS = {
  /** A player's renewal request = salary demand × a personal factor in this range. */
  askFactorMin: 0.95,
  askFactorMax: 1.25,
  maxYears: 4,
  /**
   * CPU teams renew a player whose contract expires if he is among the best
   * `keepTopN` of the squad or young (≤ keepYoungAge); others leave with
   * probability `releaseChance`.
   */
  keepTopN: 9,
  keepYoungAge: 22,
  releaseChance: 0.7,
  /** CPU clubs may exceed the wage budget by this factor to renew a key player. */
  keyPlayerBudgetSlack: 1.15,
};

/**
 * Free agency. Unsigned players are not left at home: CPU clubs sign those who
 * would play in their rotation, on any day of the season (free agents can be
 * signed outside the transfer windows). The longer a player stays without a
 * club, the less he asks.
 */
export const FREE_AGENCY = {
  /** Daily chance that a club looks at a given free agent: summer days, league days. */
  activityOffseason: 0.8,
  activitySeason: 0.3,
  /** He signs only where he would be in the rotation: better than the club's n-th best player. */
  rotationRank: 8,
  /** At most this many players of his role above the template (no sixth centre). */
  roleExcess: 1,
  /** A full squad, or one short of wage room, releases its weakest player if he is at least this much worse. */
  releaseMargin: 5,
  /** Oldest free agent clubs consider. */
  maxAge: 35,
  /** Salary asked by a free agent, as a share of his normal demand: first summer days... */
  summerStart: 1,
  /** ...minus this per summer market day... */
  summerDayCut: 0.04,
  /** ...never below this during the summer. */
  summerFloor: 0.8,
  /** Still unsigned when the season starts: this share, minus a little every league day, down to the floor. */
  inSeason: 0.75,
  inSeasonDayCut: 0.015,
  inSeasonFloor: 0.4,
  /** After a whole season without a club. */
  idleSeason: 0.4,
  /** NBA clubs replace their weakest player with a free agent at least this much better. */
  nbaUpgradeMargin: 3,
  nbaMinOvr: 76,
  nbaMaxAge: 33,
  /** Contract length for free agents: 1 to this many seasons. */
  maxYears: 2,
  /**
   * When a club cannot pay what he asks, he takes what fits in its wage budget
   * if it is at least this share of his demand. Clubs stretch their budget for
   * a player who would be among their best (CONTRACTS.keyPlayerBudgetSlack).
   */
  minShareAccepted: 0.5,
  keyPlayerRank: 4,
  /**
   * Clubs sign free agents only while their wage bill stays under this share
   * of the board's budget (this share × keyPlayerBudgetSlack for a key player):
   * the budget already counts on all the expected revenue.
   */
  budgetShare: 0.92,
  /** A player who would be among the club's best accepts even this share of his demand (a leading role). */
  keyMinShareAccepted: 0.35,
  /** A club with cash may swap a bench player for a better free agent even if its wage bill grows by up to this share of the budget. */
  swapExtra: 0.03,
  /** Young players are judged also on their potential: weight of (potential - OVR). */
  youngMaxAge: 23,
  youngPotentialWeight: 0.5,
};

export const TRANSFERS = {
  /** New contracts after a transfer last this many seasons. */
  contractYears: 2,
  /** Roster limits for the user's team (CPU teams use GENERATION min/max). */
  userMaxRoster: 16,
  userMinRoster: 11,
  /**
   * CPU clubs refuse to sell only below this squad size (a rare case): after
   * any sale or loan they sign a replacement, refilling up to cpuRefillTo.
   */
  cpuSaleFloor: 11,
  cpuRefillTo: 13,
  /** Minimum centres every squad keeps. */
  minGoalkeepers: 2,
  /** CPU teams only buy a player at least this much better than their weakest starter in the role. */
  cpuUpgradeMargin: 2,
};

/** Transfer market: windows, negotiations, CPU behaviour. */
export const MARKET = {
  /** The summer window stays open for the first matchdays of the season (global calendar). */
  summerTailRounds: 3,
  /** In-season window (basketball rosters change during the season): open on these days (inclusive). */
  winterFrom: 12,
  winterTo: 28,
  /** Market days in the off-season played automatically when the season ends. */
  offseasonAutoDays: 3,
  /** Pending offers expire after this many market days. */
  offerLifetimeDays: 3,

  // --- What a club asks for its players ------------------------------------
  /** Multiplier on market value by the player's rank in his club (by OVR). */
  importance: [
    { maxRank: 3, factor: 1.6 },
    { maxRank: 6, factor: 1.35 },
    { maxRank: 10, factor: 1.1 },
    { maxRank: 99, factor: 0.9 },
  ],
  listedDiscount: 0.85,
  /** Contract ending this season: the club releases him for less. */
  expiringDiscount: 0.6,
  /** Club with negative cash sells for less. */
  brokeDiscount: 0.85,
  /** A bid at least this share of the asking price gets a counter-offer instead of a refusal. */
  counterThreshold: 0.75,
  /** Players ask more to join a less prestigious club: +1% salary per reputation point of difference. */
  reputationWageFactor: 0.01,

  // --- CPU behaviour --------------------------------------------------------
  /** Probability that a CPU club looks for a signing on a market day (in season / off-season). */
  cpuActivitySeason: 0.35,
  cpuActivityOffseason: 0.7,
  /** CPU offers for user players: fee = value × random factor in this range. */
  offerFeeMin: 0.95,
  offerFeeMax: 1.3,
  /** Most a CPU club pays (× market value) when answering a counter-offer. */
  cpuMaxPayFactor: 1.4,
  /** Probability per market day that a CPU club proposes one of its players to the user. */
  proposalChance: 0.5,
  /** Proposals are made at this share of the asking price. */
  proposalDiscount: 0.95,
  /** CPU clubs put on the transfer list players ranked below this in their squad (aged 24+). */
  cpuListFromRank: 11,
  /** Probability per market day of an opportunistic bid for one of the user's best players. */
  opportunisticBidChance: 0.4,
  /** CPU clubs never sell their best N players to another CPU club (protects weak teams). */
  cpuProtectedTop: 3,
  /** Extra interest in listed players (selection weight). */
  listedInterest: 2,

  // --- Loans ----------------------------------------------------------------
  /** Loan fee = this share of the market value. */
  loanFeeShare: 0.1,
  /** CPU clubs lend only players ranked below this in their squad. */
  loanMinRank: 9,

  // --- Quick sale -------------------------------------------------------------
  /** "Sell now" to the best interested club at this share of the market value. */
  quickSaleFactor: 0.85,
};


/**
 * Club economy, on the scale of European basketball (budgets from under a
 * million in the second divisions to 40M+ for the richest clubs of the top
 * continental competition). "Size" = (reputation / 100)³. Most clubs live on
 * their owner's contribution and on sponsors (the main sponsor often names
 * the team); TV money is small. Season amounts are spread over the
 * regular-season days.
 */
export const FINANCE = {
  // --- Supporters and arena ----------------------------------------------------
  /** Supporter base = fansBase + fansPerSize × size. */
  fansBase: 15_000,
  fansPerSize: 100_000,
  /** Share of the supporter base that wants a ticket for a home game (at reference price, average form). */
  attendanceShare: 0.1,
  /** Initial arena capacity = demand × this (big clubs often sell out). */
  initialCapacityRatio: 1.0,
  minCapacity: 2_500,
  maxCapacity: 20_000,
  /** Reference ticket price = base + perRep × reputation. */
  ticketPriceBase: 7,
  ticketPricePerRep: 0.17,
  /** Demand changes with (reference / price)^elasticity. */
  priceElasticity: 1.3,
  minTicketPrice: 5,
  maxTicketPrice: 120,
  /** Recent form (last 5 results) changes attendance and merchandising by up to ±this. */
  formEffect: 0.15,

  // --- Other income (per season) ---------------------------------------------
  /** TV rights = tvBase + tvPerSize × size (× league economy). */
  tvBase: 120_000,
  tvPerSize: 1_800_000,
  /** Merchandising = supporters × merchPerFan × (1 + merchLevelBonus × (level - 1)). */
  merchPerFan: 4,
  merchLevelBonus: 0.3,
  /** Owner's contribution = ownerBase + ownerPerSize × size (× league economy). */
  ownerBase: 250_000,
  ownerPerSize: 5_000_000,
  /** Owner money is full while cash is below `ownerCashFloor` × wage budget, none above `ownerCashCeiling` ×. */
  ownerCashFloor: 0.1,
  ownerCashCeiling: 0.6,

  // --- Costs (per season) ----------------------------------------------------
  /** Arena rent and upkeep per seat. */
  maintenancePerSeat: 55,
  /** Youth sector running cost by level (index = level). */
  youthCost: [0, 100_000, 200_000, 350_000, 550_000, 800_000],

  // --- Investments -------------------------------------------------------------
  /** Seats added by one expansion, cost per seat; ready at the start of the next season. */
  expansionSeats: 1_000,
  seatCost: 2_500,
  /** Cost to reach each merchandising level (index = target level). */
  merchUpgradeCost: [0, 0, 400_000, 800_000, 1_500_000, 2_500_000],
  /** Cost to reach each youth sector level (index = target level). */
  youthUpgradeCost: [0, 0, 500_000, 1_000_000, 1_800_000, 3_000_000],

  // --- End of season -----------------------------------------------------------
  /** Prize money: first of the table gets the first value, last place the last (linear). */
  prizeFirst: 900_000,
  prizeLast: 50_000,
  /** Playoff gates: share of a regular-season gate (sold-out arenas, higher prices). */
  playoffGateFactor: 1.3,
  /** Reputation change per table position above/below the expected one. */
  reputationPerPosition: 0.6,
  /** Each season reputation moves this share of the way back to the club's tier value. */
  reputationRegression: 0.12,
  /** Supporters grow/shrink by this share per position above/below expectations. */
  fanGrowthPerPosition: 0.01,
  championFanBonus: 0.05,
  /** The board allows yearly wages up to this share of the expected revenue (after costs). */
  wageBudgetShare: 0.9,
  /** The user's wage cap is at least this much above the current wage bill at the start of a season. */
  userWageHeadroom: 0.1,
  /** Rich clubs may also spend this share of their cash on wages each season. */
  cashToWages: 0.15,
  /** CPU clubs over the wage budget by more than this factor release players. */
  cpuWageTolerance: 1.2,
  /** Initial cash = cashBase + cashPerSize × size. */
  cashBase: 300_000,
  cashPerSize: 4_000_000,

  // --- Season tickets ----------------------------------------------------------
  /** Reference season-ticket price = this many home-game tickets. */
  seasonTicketGames: 12,
  /** Most of the arena that can be sold as season tickets. */
  seasonTicketMaxShare: 0.65,
  /** Share of the ticket demand buying a season ticket at the reference price. */
  seasonTicketShare: 0.45,
  seasonTicketElasticity: 1.6,

  // --- Sponsors ----------------------------------------------------------------
  /** Main (naming) sponsor money per season = sponsorPerSize × size × econ (+ base), with offers ±. */
  sponsorBase: 250_000,
  sponsorPerSize: 8_000_000,
  /** Offers made each summer to clubs without a running contract. */
  sponsorOffers: 3,

  // --- Bank loans ----------------------------------------------------------------
  /** Most a club can borrow = this share of its expected season revenue. */
  loanMaxShare: 0.5,
  /** Yearly interest rate, higher for clubs already in debt. */
  loanRate: 0.06,
  loanRateDebt: 0.11,
  /** Loans are repaid in this many seasons. */
  loanSeasons: 3,

  // --- Training centre -------------------------------------------------------------
  /** Running cost by level (index = level), scaled by the league economy. */
  trainingCost: [0, 80_000, 160_000, 300_000, 480_000, 700_000],
  trainingUpgradeCost: [0, 0, 400_000, 800_000, 1_400_000, 2_200_000],
  /** Extra fitness recovered per matchday and injury reduction per level above 1. */
  trainingRecoveryBonus: 0.8,
  trainingInjuryReduction: 0.07,

  // --- Relegation ----------------------------------------------------------------
  /** Relegated clubs keep this share of the TV money of the league they left, for one season. */
  parachuteShare: 0.45,
  /** Reputation change on promotion / relegation. */
  promotionReputation: 5,

  // --- CPU management ---------------------------------------------------------
  /** CPU clubs invest when their cash exceeds this many times the investment cost. */
  cpuInvestCashMultiple: 3,
  /** CPU clubs with more cash than this many seasons of revenue spend this share of the excess each summer. */
  cpuCashCap: 2,
  cpuCashSink: 0.35,
};


// ---------------------------------------------------------------------------
// European competitions
// ---------------------------------------------------------------------------

/**
 * Three continental club competitions on the real model, with generic names:
 *
 * - "Eurolega" (el): 18 clubs with multi-year licences, double round robin
 *   (34 rounds), play-in for places 7-10, best-of-five playoffs (2-2-1),
 *   Final Four at a neutral venue (semi-finals, third place, final).
 * - "Eurocup" (ec): 20 clubs in two groups of 10 (18 rounds), one-game
 *   eighth-finals, quarter-finals and semi-finals at the better-placed club,
 *   best-of-three final. The winner gets a licence for the next Eurolega.
 * - "Champions" (bcl): 32 clubs in eight groups of four (6 rounds), the top
 *   two to best-of-three eighth-finals and quarter-finals, Final Four.
 *
 * Days: European nights are midweek days (x.5) of the shared calendar.
 */
export const EUROPE = {
  /** Places of each country by competition. Eurolega places go to the licensed clubs (highest base reputation). */
  allocation: {
    el: { es: 4, it: 2, tr: 2, gr: 2, fr: 3, de: 2, lt: 1, rs: 2 },
    ec: { es: 3, it: 4, tr: 4, gr: 2, fr: 2, de: 2, lt: 1, rs: 2 },
    bcl: { es: 4, it: 4, tr: 4, gr: 4, fr: 4, de: 4, lt: 3, rs: 5 },
  } as Record<string, Record<string, number>>,
  /** Prize money per competition: participation, per regular-season win, per round reached, winner. */
  prizes: {
    el: { start: 1_500_000, win: 50_000, pi: 100_000, r16: 0, qf: 300_000, sf: 600_000, f: 800_000, champion: 1_200_000, rankPool: 2_000_000 },
    ec: { start: 250_000, win: 15_000, pi: 0, r16: 40_000, qf: 60_000, sf: 100_000, f: 150_000, champion: 300_000, rankPool: 200_000 },
    bcl: { start: 150_000, win: 10_000, pi: 0, r16: 30_000, qf: 50_000, sf: 100_000, f: 150_000, champion: 600_000, rankPool: 150_000 },
  } as Record<string, Record<string, number>>,
  /** European nights: ticket price multiplier and extra demand. */
  ticketPriceFactor: 1.2,
  demandFactor: 1.25,
  /** Coefficient points (per season) for seeding: win and stage bonuses. */
  coeffWin: 1,
  coeffDraw: 0,
  coeffStage: { lp: 0, pi: 1, r16: 1, qf: 2, sf: 4, f: 5, w: 6 } as Record<string, number>,
  /** Unused (no shoot-outs in basketball), kept for the shared helpers. */
  penaltyScore: 0.76,
};

// ---------------------------------------------------------------------------
// Revenues and financial rules
// ---------------------------------------------------------------------------

export const REVENUE = {
  /** League TV pool split: equal share, merit (last season's position), audience (supporters). */
  tvEqual: 0.5,
  tvMerit: 0.3,
  tvAudience: 0.2,
  /** Sponsors and merchandising grow with European exposure. */
  euroSponsorBonus: { el: 0.25, ec: 0.1, bcl: 0.06 } as Record<string, number>,
  /** Expected European income used by the board: share of the participation fee plus last season's European money. */
  euroBudgetShare: 0.8,
  /** Financial rules of the European competitions: wages over operating revenue above this triggers a warning, a fine above `ffpFineRatio`. */
  ffpWarnRatio: 0.85,
  ffpFineRatio: 0.95,
  /** Fine = this share of the excess wages. */
  ffpFineShare: 0.25,
  /** Seasons of accounts kept. */
  historySeasons: 10,
  /** User wage share (of expected revenue) the board accepts. */
  wageShareMin: 0.6,
  wageShareMax: 1.1,
};

// ---------------------------------------------------------------------------
// First-team training
// ---------------------------------------------------------------------------

export const TEAM_TRAINING = {
  /** Fitness recovery per matchday and injury risk by intensity. */
  recovery: { bassa: 3, normale: 0, alta: -3 } as Record<string, number>,
  injury: { bassa: 0.85, normale: 1, alta: 1.2 } as Record<string, number>,
  /** In-season growth of first-team players (≤ maxAge) by intensity, as a share of their yearly expected growth. */
  growth: { bassa: -0.1, normale: 0, alta: 0.15 } as Record<string, number>,
  growthMaxAge: 24,
  /** Game effect of the focus on the team units. */
  focus: {
    bilanciato: { attack: 1, defense: 1, rebound: 1 },
    attacco: { attack: 1.02, defense: 0.99, rebound: 1 },
    difesa: { attack: 0.99, defense: 1.02, rebound: 1 },
    rimbalzi: { attack: 0.995, defense: 0.995, rebound: 1.04 },
    fisico: { attack: 1, defense: 1, rebound: 1 },
    tattica: { attack: 1, defense: 1, rebound: 1 },
  } as Record<string, { attack: number; defense: number; rebound: number }>,
  /** Physical focus: less fatigue in games. */
  physicalFatigue: 0.9,
  /** Attributes emphasised by each focus in in-season development. */
  attrs: {
    bilanciato: [],
    attacco: ['finishing', 'midRange', 'threePoint', 'freeThrow', 'ballHandling'],
    difesa: ['perimeterDef', 'interiorDef', 'steal', 'block'],
    rimbalzi: ['rebounding', 'strength', 'athleticism'],
    fisico: ['speed', 'athleticism', 'stamina', 'strength'],
    tattica: ['iq', 'passing', 'composure'],
  } as Record<string, AttributeKey[]>,
  /** Lineup familiarity: gain per matchday for the starting five in use (×2 with the tactical focus), decay of the others, floor. */
  familiarityGain: 6,
  familiarityDecay: 1,
  familiarityFloor: 50,
  /** Default familiarity of a lineup never used. */
  familiarityDefault: 55,
  /** Unit multiplier = 1 - familiarityPenalty × (100 - familiarity) / 100. */
  familiarityPenalty: 0.05,
};

// ---------------------------------------------------------------------------
// National teams
// ---------------------------------------------------------------------------

export const INTL = {
  /** Players per call-up (12 at FIBA tournaments). */
  squadSize: 12,
  /** FIBA windows: after these global matchdays (two games each). */
  breaks: [7, 17, 30],
  /** Strength when a nation has fewer players than needed: their places are filled at this OVR. */
  fillerOvr: 56,
  /** Fitness lost by called-up players at each window; injury chance per player. */
  breakFatigue: 6,
  breakInjury: 0.015,
  /** Score model: average points per team, points per OVR point of difference, home advantage, spread. */
  baseGoals: 78,
  strengthScale: 1.6,
  homeAdvantage: 3,
  scoreSd: 11,
  /** Elo K factor (friendlies use half). */
  eloK: 30,
  /** Unused: no mid-season tournaments in basketball. */
  winterAway: [0, -1],
  /** Players who played a summer tournament start the season at this fitness. */
  tiredFitness: 84,
};

// ---------------------------------------------------------------------------
// Coaches
// ---------------------------------------------------------------------------

export const COACH = {
  /** Overall rating: weights of the attributes. */
  ovrWeights: { tactics: 0.35, motivation: 0.2, fitness: 0.15, youth: 0.1, discipline: 0.1, adaptability: 0.1 },
  /** Generation: target overall = base + perRep × club reputation (± noise). */
  ovrBase: 38,
  ovrPerRep: 0.47,
  ovrNoise: 5,
  attrNoise: 9,
  ageRange: [34, 68] as [number, number],
  /** Free coaches kept on the market (share of the number of clubs, minimum). */
  freePoolShare: 0.3,
  freePoolMin: 20,
  /** Game effect: units × (1 + qualityImpact × (quality − 60)), quality = 0.7 tattica + 0.3 motivazione. */
  qualityImpact: 0.0012,
  /** Unit multipliers of each style at full suitability (strength = 0.4 + 0.6 × fit), and pace. */
  styles: {
    equilibrato: { attack: 1, defense: 1, rebound: 1 },
    perimetro: { attack: 1.03, defense: 0.985, rebound: 0.98 },
    interno: { attack: 1.015, defense: 1, rebound: 1.03 },
    difensivo: { attack: 0.975, defense: 1.04, rebound: 1.01 },
    transizione: { attack: 1.025, defense: 0.985, rebound: 0.99 },
    pressing: { attack: 1, defense: 1.03, rebound: 0.98 },
  } as Record<CoachStyle, { attack: number; defense: number; rebound: number }>,
  /** Pace of each style (multiplier on the possessions of a game). */
  stylePace: { equilibrato: 1, perimetro: 1.01, interno: 0.97, difensivo: 0.96, transizione: 1.05, pressing: 1.03 } as Record<CoachStyle, number>,
  /** Share of threes multiplier of each style. */
  styleThrees: { equilibrato: 1, perimetro: 1.18, interno: 0.82, difensivo: 0.97, transizione: 1.05, pressing: 1 } as Record<CoachStyle, number>,
  /** Attributes that make a squad suited to each style. */
  styleAttrs: {
    equilibrato: [],
    perimetro: ['threePoint', 'midRange', 'passing', 'ballHandling'],
    interno: ['post', 'finishing', 'rebounding', 'strength'],
    difensivo: ['perimeterDef', 'interiorDef', 'block', 'iq'],
    transizione: ['speed', 'athleticism', 'finishing', 'stamina'],
    pressing: ['steal', 'perimeterDef', 'stamina', 'speed'],
  } as Record<CoachStyle, AttributeKey[]>,
  /** Suitability of the balanced style (the others depend on the squad). */
  balancedFit: 0.55,
  /**
   * Fit = 0.5 + (style attributes − all attributes − offset) / spread, clamped
   * to 0-1. Calibrated on generated squads so that an average squad suits
   * every style about 0.5.
   */
  styleNorm: {
    equilibrato: { offset: 0, spread: 1 },
    perimetro: { offset: -0.17, spread: 4 },
    interno: { offset: -1.77, spread: 4 },
    difensivo: { offset: -0.89, spread: 3 },
    transizione: { offset: 2.6, spread: 2 },
    pressing: { offset: 1.43, spread: 3 },
  } as Record<CoachStyle, { offset: number; spread: number }>,
  /** Bonus of the coach's own style when choosing the style to play (× (1 − adaptability)). */
  ownStyleBonus: 0.55,
  /** Extra fatigue of the pressing and transition styles. */
  pressingFatigue: 1.08,
  /** Bonus (sum of ratings) of the favourite lineups, × (1 − adaptability × 0.8). */
  formationBonus: [16, 11, 7] as number[],
  /** Preparazione atletica: recovery per day and injury risk. */
  recoveryPerPoint: 0.05,
  injuryPerPoint: 0.006,
  /** Sviluppo giovani: growth multiplier of players up to youthMaxAge. */
  youthGrowthPerPoint: 0.008,
  youthMaxAge: 23,
  /** Disciplina: technical / unsportsmanlike fouls multiplier. */
  cardsPerPoint: 0.008,
  /** Salary = salaryAt50 × e^(salaryPerRep × (reputation − 50)) × league wage factor. */
  salaryAt50: 70_000,
  salaryPerRep: 0.06,
  minSalary: 25_000,
  /** Clubs below the coach's reputation must pay more (per point of gap). */
  prestigeSalaryPerPoint: 0.02,
  /** A free coach joins clubs down to this many points below his reputation. */
  freeReputationGap: 22,
  /** An employed coach leaves only for a club at least this much bigger than his. */
  poachReputationGap: 5,
  /** Compensation to his club: share of his remaining contract. */
  compensationShare: 0.75,
  /** Severance paid to a sacked coach: share of his remaining contract. */
  severanceShare: 0.5,
  /** CPU sackings: from this league day, checked every few days. */
  sackFromDay: 8,
  sackEveryDays: 3,
  /** Sacking when the club is this share of the table below expectations… */
  sackGap: 0.3,
  /** …with this chance at each check. */
  sackChance: 0.25,
  /** Off-season: chance to sack after a disappointing season (gap ≥ sackGap). */
  summerSackChance: 0.6,
  /** Retirement. */
  retireFromAge: 66,
  retireChancePerYear: 0.08,
  /** Caretaker coaches. */
  interimOvr: 48,
  interimReputation: 25,
  /** Reputation change per season: × (expected − actual position) / size, plus trophies. */
  repPerTableShare: 12,
  repPerTrophy: 4,
  /** Common starting fives and how often coaches prefer them. */
  formationTaste: [
    ['classico', 14], ['treguardie', 6], ['smallball', 4], ['jumbo', 4], ['doppioplay', 3], ['duecentri', 2],
  ] as [FormationId, number][],
  styleTaste: { equilibrato: 3, perimetro: 2, interno: 2, difensivo: 2, transizione: 2, pressing: 2 } as Record<CoachStyle, number>,
};

// ---------------------------------------------------------------------------
// National cups
// ---------------------------------------------------------------------------

/**
 * National cups on the real basketball model: a "Final Eight" (or Final Four)
 * played in a few days at a neutral venue in mid-season, between the best
 * clubs of the top division at the end of the first half of the regular
 * season. Quarter-finals 1-8, 4-5, 2-7, 3-6.
 */
export const CUP = {
  /** Italian names of each country's cup. */
  names: {
    it: 'Coppa Italia',
    es: 'Coppa del Re',
    tr: 'Coppa di Turchia',
    gr: 'Coppa di Grecia',
    fr: 'Coppa di Francia',
    de: 'Coppa di Germania',
    lt: 'Coppa di Lituania',
  } as Record<string, string>,
  /** Clubs entering (8 = Final Eight, 4 = Final Four). */
  maxEntrants: { de: 4, lt: 4 } as Record<string, number>,
  defaultMaxEntrants: 8,
  /** Unused in basketball (kept for the shared bracket helpers). */
  twoLeggedSemis: [] as string[],
  lowerHosts: [] as string[],
  /** Days of the rounds counted from the final (final, semis, quarters): the cup weekend. */
  days: [[21.4], [21.3], [21.2]] as number[][],
  semiTwoLegs: [21.3, 21.3],
  /** The draw is made when this global day has been played (end of the first half of the season). */
  drawAfterDay: 20,
  /** Prize money (× economy of the country's top league) for reaching each round from the end, and for the winner. */
  prizes: [150_000, 80_000, 40_000] as number[],
  winnerPrize: 250_000,
  /** Gate receipts: share of a league gate. */
  gateFactor: 0.6,
  /** Neutral venue: each club's share of the gate of every game (× econ). */
  finalGate: 120_000,
};

// ---------------------------------------------------------------------------
// NBA (CPU only)
// ---------------------------------------------------------------------------

/**
 * The NBA is simulated in summary: its clubs have real rosters (stronger and
 * far richer than the European ones), a regular season of 82 games decided by
 * team strength, conference playoffs and a final. Every summer players move
 * between the NBA and Europe.
 */
export const NBA = {
  games: 82,
  /** Win probability = logistic((strength A − strength B + home) / scale), strength in OVR points. */
  homeAdvantage: 1.2,
  strengthScale: 3.2,
  /** Playoffs: the best 8 of each conference, best of 7. */
  playoffTeamsPerConference: 8,
  bestOf: 7,
  rosterTarget: 14,
  rosterMax: 15,
  /** Players kept when their contract ends: best N of the roster, up to this age, with this chance. */
  resignTopN: 10,
  resignMaxAge: 34,
  resignChance: 0.75,
  /** Draft: rookies per club each summer, their age and OVR. */
  rookiesPerTeam: 2,
  rookieAge: [19, 22] as [number, number],
  rookieOvr: [64, 75] as [number, number],
  rookieUsShare: 0.72,
  /** European players signed by NBA clubs each summer (buyout paid to the European club). */
  europeSignings: [3, 8] as [number, number],
  europeMinOvr: 79,
  /** Young European prospects the NBA wants. */
  prospectMaxAge: 21,
  prospectMinPotential: 84,
  /** Fee paid to the European club, as a share of the player's value (his buyout clause). */
  europeFee: [1.0, 1.25] as [number, number],
  /**
   * Players leaving the NBA for Europe accept a lower salary: they ask a
   * share of their NBA salary in this range (seeded per player), never less
   * than the European salary for their level × europePremium.
   */
  salaryCut: [0.2, 0.6] as [number, number],
  europePremium: 1.1,
  /** Released NBA players CPU European clubs try to sign (minimum OVR). */
  toEuropeMinOvr: 68,
  /** NBA clubs let go (for a buyout) only players outside their rotation (rank ≥ this). */
  sellableFromRank: 9,
  buyoutShare: 0.25,
  /** Asking price of rotation players, × value: practically not for sale. */
  rotationPriceFactor: 4,
  /** NBA owners always have this much cash for buyouts. */
  minCash: 200_000_000,
};
