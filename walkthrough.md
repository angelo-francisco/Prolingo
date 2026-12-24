# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Arbitrary Bonus XP Minting | `server/routes.ts` | 667 | `POST /api/v1/lessons/:lessonId/claim-bonus` checked prerequisites only for `l-estrela-1` and `l-estrela-2`, allowing arbitrary IDs to mint `+40 XP` per request (also in `firebaseRepositories.ts` and `mockRepositories.ts`). | High | Fixed | Enforced a strict `BONUS_XP_REWARDS` allowlist (`l-estrela-1`, `l-estrela-2`), returning HTTP `404` for unknown IDs on the server and throwing an error in client adapters. |
| Empty Update Overwrite & Silent Rejects | `server/firestoreRest.ts` | 180 | Partial `update` commits with an empty `updateMask` omitted the mask field, and `PATCH /api/v1/users/me` silently ignored empty payloads or invalid `photoURL` values instead of returning an error. | High | Fixed | Added a mandatory non-empty `updateMask` guard in `fsCommit`, and updated `PATCH /users/me` to reject invalid `photoURL` values and empty payloads with HTTP `400`. |
| Unvalidated Lesson Answer Submissions | `server/routes.ts` | 544 | `POST /api/v1/lessons/:lessonId/attempts` accepted arbitrary or duplicate `questionId` entries up to 50 items, allowing callers to inflate `questionsCorrectTotal` and unlock achievements early. | Medium | Fixed | Added `validateLessonAnswers` on the server and client repository to verify every `questionId` belongs to the lesson, reject duplicates, and bound counts to the lesson's question list. |
| Unconstrained Profile Photo URLs | `firestore.rules` | 28 | `photoURL` accepted non-HTTPS schemes (`http:`, `javascript:`, `data:`) in Firestore rules, client adapter (`firebaseRepositories.ts`), and `<Avatar>` rendering. | Medium | Fixed | Restricted `photoURL` validation to strict `https://` URLs in `firestore.rules`, `firebase-blueprint.json`, `server/domain.ts`, `firebaseRepositories.ts`, and `Avatar.tsx`. |
| Profile Email & Handle Integrity | `firestore.rules` | 160 | Profile creation rules did not check `request.auth.token.email`, and challenge/username endpoints accepted overly permissive handle strings alongside predictable `Math.random()` activity IDs. | Medium | Fixed | Verified `incoming().email == request.auth.token.email` on `/users/{userId}` creation, enforced strict regex checks on usernames/targets, and switched activity IDs to `crypto.randomUUID()`. |
| Missing API Cache & Rate Protections | `server.ts` | 19 | API routes lacked explicit `no-store` caching, `Permissions-Policy`/`COOP` headers, and request-rate throttling against burst abuse. | Low | Fixed | Added `Cache-Control: no-store` on `/api/v1`, `Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin-allow-popups` headers, and bounded sliding-window rate limiters (`server/rateLimit.ts`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Session Verification | `server/auth.ts` | Every `/api/v1/*` route (except `/health`) verifies the Firebase ID Token via Google Identity Toolkit and requires `emailVerified === true`. |
| Database Isolation & Access Control | `firestore.rules` | Default-deny rule blocks unmatched paths; `/users/{userId}` isolates PII strictly to the verified owner, blocks blanket collection listing, and enforces immutable `userId`/`createdAt`. |
| Query & Path Safety | `server/firestoreRest.ts` | `assertSafeDocPath` validates every document segment against `^[a-zA-Z0-9_-]{1,128}$` and queries use parameterized `structuredQuery` filters with the caller's own token. |
| Client Rendering & DOM Sinks | `src/components/ui/Avatar.tsx` | React bindings escape all text output with zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval`; external avatars are restricted to `https://` URLs. |
| Dependency Supply Chain | `package.json` | Audited dependencies via `bun audit` across 445 packages with zero known vulnerabilities. |

---

## PoC Verification

### 1. Arbitrary Bonus XP Minting Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Allowlist on Reward Claim Endpoint |
| Impact | High |
| Affected File | `server/routes.ts:667` |
| Test Scenario | `POST /api/v1/lessons/fake_bonus_99/claim-bonus` with a valid verified Bearer token |

#### How It Was Fixed
Added `BONUS_XP_REWARDS` in `server/domain.ts:152` containing only `'l-estrela-1'` and `'l-estrela-2'`, and checked it before reading or updating user progress in `server/routes.ts:667` (with matching checks in `firebaseRepositories.ts:1165` and `mockRepositories.ts:435`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request `POST /api/v1/lessons/fake_bonus_99/claim-bonus` enters `apiRouter.post('/lessons/:lessonId/claim-bonus', ...)` | Enters handler after auth check |
| 2 | `isValidId('fake_bonus_99')` passes syntax check and reaches `const xpEarned = BONUS_XP_REWARDS[lessonId];` at `server/routes.ts:667` | Evaluates to `undefined` |
| 3 | Handler immediately returns `res.status(404).json({ error: 'Desafio estrela não encontrado.' })` at `server/routes.ts:669` | **Blocked with HTTP 404** |

#### Conclusion
**Fix Verified** - Only the two legitimate bonus challenge IDs can ever reach XP calculation or progress persistence.

---

### 2. Empty Partial Update Mask Overwrite Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Partial-Update Guard & Silent Validation Fallthrough |
| Impact | High |
| Affected File | `server/routes.ts:214` and `server/firestoreRest.ts:181` |
| Test Scenario | `PATCH /api/v1/users/me` with `{ "photoURL": "javascript:alert(1)" }` or `{}` |

#### How It Was Fixed
`PATCH /api/v1/users/me` now explicitly rejects invalid `photoURL` payloads (`server/routes.ts:193`) and empty update masks (`server/routes.ts:214`) with HTTP `400`, while `fsCommit` independently throws if any `update` write lacks a non-empty `updateMask`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `{ "photoURL": "javascript:alert(1)" }` arrives at `PATCH /api/v1/users/me` (`server/routes.ts:165`) | Passes Zod string length check |
| 2 | `safePhotoURL("javascript:alert(1)")` at `server/domain.ts:139` checks `parsed.protocol !== 'https:'` | Returns `undefined` |
| 3 | `if (!safe)` branch at `server/routes.ts:193` rejects request with `400`; empty `{}` hits `if (updateMask.length === 0)` at `server/routes.ts:214` and any internal empty `update` hits `server/firestoreRest.ts:183` | **Blocked with HTTP 400** |

#### Conclusion
**Fix Verified** - Neither invalid profile URLs nor empty PATCH payloads can trigger an unmasked document overwrite.

---

### 3. Lesson Question Forgery & Stat Inflation Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Array Element Membership & Duplicates |
| Impact | Medium |
| Affected File | `server/routes.ts:544` |
| Test Scenario | `POST /api/v1/lessons/l-fatos/attempts` submitting 50 fabricated `{ "questionId": "fake-99", "isCorrect": true, "attempts": 1 }` entries |

#### How It Was Fixed
Added `validateLessonAnswers` in `server/domain.ts:157` to ensure every submitted `questionId` exists in `lesson.questions`, reject duplicate IDs, and enforce `1 <= answers.length <= lesson.questions.length`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `POST /api/v1/lessons/:lessonId/attempts` (`server/routes.ts:479`) and resolves `lesson` from `COURSE_CATALOG` | Loads authoritative question list |
| 2 | `validateLessonAnswers(lesson.questions.map(q => q.id), parsed.data.answers)` executes at `server/routes.ts:544` | Detects length > lesson question count and unknown `questionId` |
| 3 | Returns HTTP `400` (`server/routes.ts:549`) before touching XP, missions, or achievements | **Blocked with HTTP 400** |

#### Conclusion
**Fix Verified** - Callers can no longer submit forged or repeated question IDs to inflate answer counts or unlock achievements early.

---

### 4. Non-HTTPS `photoURL` Injection Blocked Across Rules, Server & UI
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive URI Scheme in Storage Rules & Render Sink |
| Impact | Medium |
| Affected File | `firestore.rules:28` and `src/components/ui/Avatar.tsx:20` |
| Test Scenario | Direct Firestore write to `/leaderboard/{uid}` or `/users/{uid}` with `photoURL: "javascript:alert(1)"` or `"http://tracker.invalid/a.png"` |

#### How It Was Fixed
Updated `isValidOptionalPhoto` in `firestore.rules:28` to require `matches('^https://.*')`, restricted `safePhotoURL` in `server/domain.ts` and `firebaseRepositories.ts` to `https:`, and gated `<img src>` in `Avatar.tsx:20` with `toSafeHttpsPhotoUrl`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client attempts direct Firestore document write with `photoURL: "javascript:alert(1)"` | Reaches Firestore Security Rules |
| 2 | `isValidUserProfile` / `isValidLeaderboardEntry` evaluates `isValidOptionalPhoto(data)` at `firestore.rules:28` | Fails `data.photoURL.matches('^https://.*')` (`PERMISSION_DENIED`) |
| 3 | Even if legacy data existed, `Avatar` (`src/components/ui/Avatar.tsx:20`) calls `toSafeHttpsPhotoUrl(photoURL)` and falls back to the local owl asset | **Blocked at DB & UI Layers** |

#### Conclusion
**Fix Verified** - External profile photos are strictly confined to `https://` URLs at ingestion, database rules, and rendering.

---

### 5. Profile Email Spoofing & Unsafe Handle Characters Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Token Claim Consistency & Permissive Handle Validation |
| Impact | Medium |
| Affected File | `firestore.rules:160` and `server/routes.ts:75` |
| Test Scenario | Direct `/users/{uid}` creation with `email: "other@example.com"` or challenge payload `targetUsername: "user\n<script>"` |

#### How It Was Fixed
Added `incoming().email == request.auth.token.email` verification in `firestore.rules:160`, enforced strict regex validation (`^@?[a-zA-Z0-9_.-]{2,39}$`) on `targetUsername` and usernames, and replaced `Math.random()` activity IDs with `crypto.randomUUID()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated user sends `CREATE /users/{uid}` with `email: "other@example.com"` | Evaluated by `firestore.rules:157` |
| 2 | Rule checks `(!('email' in request.auth.token) || incoming().email == request.auth.token.email)` | Fails equality check (`PERMISSION_DENIED`) |
| 3 | Challenge payloads with control characters or `<script>` fail `challengeBodySchema` regex at `server/routes.ts:104` | **Blocked at Rules & API** |

#### Conclusion
**Fix Verified** - Users cannot spoof another person's email in their profile document or inject control characters into activity logs.

---

### 6. Authenticated API Cache & Burst Flooding Mitigated
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing HTTP Caching & Rate-Limiting Safeguards |
| Impact | Low |
| Affected File | `server.ts:26` and `server/rateLimit.ts:16` |
| Test Scenario | High-frequency burst exceeding 60 write requests or 180 total requests per minute to `/api/v1/*` |

#### How It Was Fixed
Configured `Cache-Control: no-store`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` in `server.ts`, and mounted `generalRateLimiter` and `writeRateLimiter` from `server/rateLimit.ts` onto `apiRouter`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends burst of `POST` requests to `/api/v1/lessons/l-fatos/attempts` | Passes through `/api/v1` middleware (`server.ts:27`) setting `Cache-Control: no-store` |
| 2 | `writeRateLimiter` (`server/routes.ts:62`) increments bucket counter per IP | Exceeds `maxRequests` (60/min) |
| 3 | Returns HTTP `429` with `Retry-After` header before reaching route handlers or Firestore | **Throttled with HTTP 429** |

#### Conclusion
**Fix Verified** - API responses avoid proxy/browser caching and are protected against rapid-fire endpoint flooding.
