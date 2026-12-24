# Prolingo Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` contains `email` and is readable/writable strictly by `request.auth.uid == userId` with `email_verified == true`.
2. **Ownership Integrity**: Every document under `/users/{userId}/...` must have `userId == request.auth.uid` and immutable `userId` on updates.
3. **Leaderboard Privacy**: `/leaderboard/{userId}` contains zero PII (no `email`, no city/country/location). Any signed-in verified user can query entries strictly scoped to a valid `leagueId`, while only the owner can create/update their own document.
4. **No Duplicate Claims**: Mission records cannot transition out of terminal state `claimed`.
5. **Bounded Arrays & Strings**: `completedLessonIds <= 50`, `claimedBonusIds <= 20`, `weekDaysCompleted == 7`, `masterySkills <= 10`. Every string validates `.size()` bounds.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal server `request.time`.
7. **ID Poisoning Guard**: Every document path variable (`userId`, `missionId`, `achievementId`, `activityId`, `docId`) must match `^[a-zA-Z0-9_\\-]+$` and `size() <= 128`.

## 2. Dirty Dozen Malicious Payloads (All MUST return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `GET /users/userA`.
2. **Cross-user profile update**: User B attempts `PATCH /users/userA` with `displayName: "Hacked"`.
3. **Unverified email write**: User with `email_verified: false` attempts `SET /users/userA`.
4. **Shadow/Ghost field injection**: User A attempts `CREATE /users/userA` adding `isAdmin: true`.
5. **Owner ID spoofing**: User A attempts `CREATE /users/userA/progress/summary` with `userId: "userB"`.
6. **Unbounded array DoS**: User A writes `completedLessonIds` with 200 items.
7. **Client timestamp forgery**: User A writes `updatedAt: "2099-01-01T00:00:00Z"` instead of `serverTimestamp()`.
8. **Invalid enum poisoning**: User A writes `leagueId: "platinum_hacked"` on `/leaderboard/userA`.
9. **PII leak on leaderboard**: User A injects `email: "a@b.com"` into `/leaderboard/userA`.
10. **Terminal state bypass**: User A attempts to change a mission `status` from `"claimed"` back to `"claimable"`.
11. **ID poisoning**: User A writes to `/users/userA/activities/${"x".repeat(200)}`.
12. **Blanket list scraping**: User B attempts `LIST /users` or `LIST /users/userA/activities`.

## 3. Verification
Rules are linted with `@firebase/eslint-plugin-security-rules`, audited against every Dirty Dozen case, and deployed via `DeployRules`.
