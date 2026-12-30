# Prolingo Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` contains `email` and is readable/writable strictly by `request.auth.uid == userId` with `email_verified == true`.
2. **Ownership Integrity**: Every document under `/users/{userId}/...` must have `userId == request.auth.uid` and immutable `userId` on updates.
3. **Leaderboard Privacy**: `/leaderboard/{userId}` contains zero PII (no `email`, no city/country/location). Any signed-in verified user can query entries strictly scoped to valid leaderboard fields, while only the owner can create/update their own document.
4. **No Duplicate Claims**: Mission records cannot transition out of terminal state `claimed`.
5. **Bounded Arrays & Strings**: `completedLessonIds <= 200`, `claimedBonusIds <= 50`, `weekDaysCompleted == 7`, `masterySkills <= 10`, `chapters <= 30`, `questions <= 60`, `learningObjectives <= 12`. Every string validates `.size()` bounds.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal server `request.time`.
7. **ID Poisoning Guard**: Every document path variable (`userId`, `missionId`, `achievementId`, `activityId`, `docId`, `courseId`, `lessonId`) must match `^[a-zA-Z0-9_\\-]+$` and `size() <= 128`.
8. **Admin RBAC & Single-Account Lock**: `/admins/{userId}` forbids all client writes (`create`, `update`, `delete` = `false`). Only the single verified Google admin account (`ics20080729@gmail.com`, `email_verified == true`) satisfies `isAdmin()` and may write to `/courses/{courseId}`, `/course_lessons/{lessonId}`, or `/admin_security/{userId}`.
9. **Master Gate Consistency**: Every `/course_lessons/{lessonId}` creation verifies that its parent `/courses/$(incoming().courseId)` document exists, and `updatedBy == request.auth.uid`.
10. **Admin Vault Isolation**: `/admin_security/{userId}` contains only ciphertext (`totpCipher`, `totpIv`, `totpTag`), bounded WebAuthn public keys (`webauthnCredentials <= 5`), and owner-only + `isAdmin()` read/write gates.
11. **Unique Usernames**: `/usernames/{username}` holds zero PII (`username`, `userId`, `updatedAt`), forbids `list` and `update`, allows `create` only with `userId == request.auth.uid`, allows `delete` only by the owner, and is atomically verified via `getAfter(...)` on `/users/{userId}` creation and username updates.

## 2. Dirty Dozen Malicious Payloads (All MUST return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `GET /users/userA`.
2. **Cross-user profile update**: User B attempts `PATCH /users/userA` with `displayName: "Hacked"`.
3. **Unverified email write**: User with `email_verified: false` attempts `SET /users/userA`.
4. **Shadow/Ghost field injection**: User A attempts `CREATE /users/userA` adding `isAdmin: true`.
5. **Owner ID spoofing**: User A attempts `CREATE /users/userA/progress/summary` with `userId: "userB"`.
6. **Unbounded array DoS**: User A writes `completedLessonIds` with 250 items.
7. **Client timestamp forgery**: User A writes `updatedAt: "2099-01-01T00:00:00Z"` instead of `serverTimestamp()`.
8. **Invalid enum poisoning**: User A writes `leagueId: "platinum_hacked"` on `/leaderboard/userA`.
9. **PII leak on leaderboard**: User A injects `email: "a@b.com"` into `/leaderboard/userA`.
10. **Admin self-escalation**: Non-admin user attempts `CREATE /admins/${uid}` with `role: "super_admin"`.
11. **Non-admin CMS tampering**: Standard verified student attempts `UPDATE /courses/prolog_main` or `CREATE /course_lessons/l-hacked`.
12. **Orphaned lesson creation / ID poisoning**: Admin attempts `CREATE /course_lessons/l-orphan` with nonexistent `courseId: "missing-course"` or overlong ID `${"x".repeat(200)}`.

## 3. Verification
Rules are linted with `@firebase/eslint-plugin-security-rules`, audited against every Dirty Dozen case, and deployed via `DeployRules`.
