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

test('buildRankedLeaderboard hides profile photo by default and respects showPhotoInRanking opt-in', () => {
  const sample = [
    {
      userId: 'legacy',
      displayName: 'Legacy',
      username: 'legacy',
      avatarKey: 'google' as const,
      photoURL: 'https://example.com/legacy.png',
      totalXp: 400,
    },
    {
      userId: 'hidden',
      displayName: 'Hidden',
      username: 'hidden',
      avatarKey: 'google' as const,
      photoURL: 'https://example.com/hidden.png',
      showPhotoInRanking: false,
      totalXp: 300,
    },
    {
      userId: 'visible',
      displayName: 'Visible',
      username: 'visible',
      avatarKey: 'google' as const,
      photoURL: 'https://example.com/visible.png',
      showPhotoInRanking: true,
      totalXp: 200,
    },
    {
      userId: 'custom',
      displayName: 'Custom',
      username: 'custom',
      avatarKey: 'lucas' as const,
      photoURL: 'https://example.com/custom.png',
      showPhotoInRanking: false,
      totalXp: 100,
    },
  ];

  const ranked = buildRankedLeaderboard(sample, 'legacy', 'xp');
  const byId = new Map(ranked.entries.map((e) => [e.userId, e]));

  // Already-registered user without showPhotoInRanking field -> photo stripped, falls back to owl
  assert.equal(byId.get('legacy')?.photoURL, undefined);
  assert.equal(byId.get('legacy')?.avatarKey, 'owl');

  // Explicitly disabled -> photo stripped, falls back to owl
  assert.equal(byId.get('hidden')?.photoURL, undefined);
  assert.equal(byId.get('hidden')?.avatarKey, 'owl');

  // Explicitly enabled -> photo preserved with google avatarKey
  assert.equal(byId.get('visible')?.photoURL, 'https://example.com/visible.png');
  assert.equal(byId.get('visible')?.avatarKey, 'google');

  // Non-google chosen avatar kept even when showPhotoInRanking is false
  assert.equal(byId.get('custom')?.photoURL, undefined);
  assert.equal(byId.get('custom')?.avatarKey, 'lucas');
});
