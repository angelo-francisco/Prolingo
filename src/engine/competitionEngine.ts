import type {
  CompetitiveZone,
  CompetitionParticipant,
  CompetitionResolution,
  League,
  LeagueDivisionId,
  MovementDirection,
} from '@/src/types/domain';

/**
 * Pure competition ranking engine.
 * Enforces deterministic tie-breaking, division zone calculation, and promotion/demotion rules.
 * No geographic logic (no GPS, city, or country rankings).
 */

export const LEAGUE_DIVISIONS: readonly League[] = [
  { id: 'bronze', order: 1, name: 'Bronze', promotionCount: 5, demotionCount: 0, icon: 'shield' },
  { id: 'prata', order: 2, name: 'Prata', promotionCount: 5, demotionCount: 5, icon: 'shield' },
  { id: 'ouro', order: 3, name: 'Ouro', promotionCount: 5, demotionCount: 5, icon: 'award' },
  { id: 'platina', order: 4, name: 'Platina', promotionCount: 5, demotionCount: 5, icon: 'verified' },
  { id: 'esmeralda', order: 5, name: 'Esmeralda', promotionCount: 5, demotionCount: 5, icon: 'diamond' },
  { id: 'diamante', order: 6, name: 'Diamante', promotionCount: 4, demotionCount: 5, icon: 'hexagon' },
  { id: 'mestre', order: 7, name: 'Mestre', promotionCount: 3, demotionCount: 5, icon: 'medal' },
  { id: 'lenda', order: 8, name: 'Lenda', promotionCount: 0, demotionCount: 5, icon: 'flame' },
] as const;

export function getLeagueById(leagueId: LeagueDivisionId): League {
  return LEAGUE_DIVISIONS.find((d) => d.id === leagueId) ?? LEAGUE_DIVISIONS[0];
}

export function getNextLeague(leagueId: LeagueDivisionId): League | null {
  const current = getLeagueById(leagueId);
  return LEAGUE_DIVISIONS.find((d) => d.order === current.order + 1) ?? null;
}

export function getPreviousLeague(leagueId: LeagueDivisionId): League | null {
  const current = getLeagueById(leagueId);
  return LEAGUE_DIVISIONS.find((d) => d.order === current.order - 1) ?? null;
}

/**
 * Deterministic comparator:
 * 1. Higher weekly XP ranks first.
 * 2. Tie-break 1: Earlier lastActiveAt (reached that XP sooner).
 * 3. Tie-break 2: Earlier joinedGroupAt.
 * 4. Tie-break 3: Lexicographical userId.
 */
export function compareParticipants(a: CompetitionParticipant, b: CompetitionParticipant): number {
  if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;

  const aActive = Date.parse(a.lastActiveAt);
  const bActive = Date.parse(b.lastActiveAt);
  if (aActive !== bActive) return aActive - bActive;

  const aJoined = Date.parse(a.joinedGroupAt);
  const bJoined = Date.parse(b.joinedGroupAt);
  if (aJoined !== bJoined) return aJoined - bJoined;

  return a.userId.localeCompare(b.userId);
}

export function computeZone(position: number, total: number, league: League): CompetitiveZone {
  if (league.promotionCount > 0 && position <= league.promotionCount) {
    return 'promotion';
  }
  if (league.demotionCount > 0 && position > total - league.demotionCount) {
    return 'demotion';
  }
  return 'safe';
}

export function rankParticipants(
  participants: readonly CompetitionParticipant[],
  leagueId: LeagueDivisionId
): CompetitionParticipant[] {
  const league = getLeagueById(leagueId);
  const sorted = [...participants].sort(compareParticipants);
  const total = sorted.length;

  return sorted.map((p, index) => {
    const position = index + 1;
    let movement: MovementDirection = p.movement;
    if (p.previousPosition > 0 && p.previousPosition !== position) {
      movement = position < p.previousPosition ? 'up' : 'down';
    }
    return {
      ...p,
      position,
      movement,
      zone: computeZone(position, total, league),
    };
  });
}

export function resolveWeeklyCompetition(
  leagueId: LeagueDivisionId,
  participant: CompetitionParticipant
): CompetitionResolution {
  const league = getLeagueById(leagueId);

  if (participant.zone === 'promotion' && league.promotionCount > 0) {
    const next = getNextLeague(leagueId);
    if (next) {
      return {
        previousLeagueId: leagueId,
        nextLeagueId: next.id,
        outcome: 'promoted',
        finalPosition: participant.position,
        weeklyXpEarned: participant.weeklyXp,
      };
    }
  }

  if (participant.zone === 'demotion' && league.demotionCount > 0) {
    const prev = getPreviousLeague(leagueId);
    if (prev) {
      return {
        previousLeagueId: leagueId,
        nextLeagueId: prev.id,
        outcome: 'demoted',
        finalPosition: participant.position,
        weeklyXpEarned: participant.weeklyXp,
      };
    }
  }

  return {
    previousLeagueId: leagueId,
    nextLeagueId: leagueId,
    outcome: 'maintained',
    finalPosition: participant.position,
    weeklyXpEarned: participant.weeklyXp,
  };
}
