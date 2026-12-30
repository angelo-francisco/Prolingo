import type {
  AvatarKey,
  GlobalLeaderboardEntry,
  GlobalLeaderboardResponse,
  RankingMetric,
} from '../../types/domain';

export interface RawLeaderboardRow {
  userId: string;
  displayName: string;
  username: string;
  avatarKey: AvatarKey;
  photoURL?: string;
  showPhotoInRanking?: boolean;
  weeklyXp?: number;
  totalXp?: number;
  streakDays?: number;
  updatedAt?: string;
}

/**
 * Pure deterministic normalizer + sorter for global leaderboard snapshots.
 * Deduplicates by userId, applies metric ordering (XP Total or Streak Days),
 * and assigns dense 1-based positions.
 */
export function buildRankedLeaderboard(
  rawEntries: readonly RawLeaderboardRow[],
  currentUserId: string,
  sortBy: RankingMetric
): GlobalLeaderboardResponse {
  const deduped = new Map<string, RawLeaderboardRow>();
  for (const entry of rawEntries) {
    if (entry.userId) {
      deduped.set(entry.userId, entry);
    }
  }

  const normalized: GlobalLeaderboardEntry[] = [];
  for (const entry of deduped.values()) {
    const showPhoto = entry.showPhotoInRanking === true;
    const effectiveAvatarKey: AvatarKey =
      !showPhoto && entry.avatarKey === 'google' ? 'owl' : entry.avatarKey;
    normalized.push({
      userId: entry.userId,
      displayName: entry.displayName,
      username: entry.username.startsWith('@') ? entry.username : `@${entry.username}`,
      avatarKey: effectiveAvatarKey,
      ...(showPhoto && entry.photoURL ? { photoURL: entry.photoURL } : {}),
      totalXp:
        typeof entry.totalXp === 'number'
          ? Math.max(0, entry.totalXp)
          : Math.max(0, entry.weeklyXp ?? 0),
      streakDays: typeof entry.streakDays === 'number' ? Math.max(0, entry.streakDays) : 0,
      position: 1,
      isCurrentUser: entry.userId === currentUserId,
      updatedAt: entry.updatedAt ?? '2026-01-01T00:00:00.000Z',
    });
  }

  if (sortBy === 'streak') {
    normalized.sort(
      (a, b) =>
        b.streakDays - a.streakDays ||
        b.totalXp - a.totalXp ||
        a.userId.localeCompare(b.userId)
    );
  } else {
    normalized.sort(
      (a, b) =>
        b.totalXp - a.totalXp ||
        b.streakDays - a.streakDays ||
        a.userId.localeCompare(b.userId)
    );
  }

  let currentUserEntry: GlobalLeaderboardEntry | null = null;
  for (let idx = 0; idx < normalized.length; idx += 1) {
    const item = normalized[idx];
    item.position = idx + 1;
    if (item.isCurrentUser) {
      currentUserEntry = item;
    }
  }

  return {
    sortBy,
    entries: normalized,
    totalUsers: normalized.length,
    currentUserEntry,
  };
}
