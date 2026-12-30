import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRankedLeaderboard } from './leaderboardSort';

test('buildRankedLeaderboard ranks by XP or streak with deterministic tie-breakers', () => {
  const sample = [
    { userId: 'u2', displayName: 'Bruno', username: 'bruno', avatarKey: 'owl' as const, totalXp: 300, streakDays: 9 },
    { userId: 'u1', displayName: 'Ana', username: '@ana', avatarKey: 'lucas' as const, totalXp: 500, streakDays: 3 },
    { userId: 'u3', displayName: 'Clara', username: 'clara', avatarKey: 'karenm' as const, totalXp: 300, streakDays: 9 },
  ];

  const byXp = buildRankedLeaderboard(sample, 'u2', 'xp');
  assert.deepEqual(
    byXp.entries.map((e) => [e.userId, e.position]),
    [
      ['u1', 1],
      ['u2', 2],
      ['u3', 3],
    ]
  );
  assert.equal(byXp.currentUserEntry?.position, 2);
  assert.equal(byXp.entries[0].username, '@ana');

  const byStreak = buildRankedLeaderboard(sample, 'u1', 'streak');
  assert.deepEqual(
    byStreak.entries.map((e) => [e.userId, e.position]),
    [
      ['u2', 1],
      ['u3', 2],
      ['u1', 3],
    ]
  );
  assert.equal(byStreak.currentUserEntry?.position, 3);
});
