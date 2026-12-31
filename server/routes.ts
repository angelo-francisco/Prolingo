import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  ACHIEVEMENT_DEFINITIONS,
  MISSION_DEFINITIONS,
} from '../src/services/repositories/courseCatalog.ts';
import {
  applyCourseStatus,
  getDynamicBonusReward,
  getLessonFromCourseById,
} from '../src/lib/cms/courseCms.ts';
import {
  getLeagueById,
  resolveWeeklyCompetition,
} from '../src/engine/competitionEngine.ts';
import { calculateLevelFromXp } from '../src/engine/levelEngine.ts';
import {
  computeStreakOnLessonComplete,
  computeStreakSnapshot,
} from '../src/engine/streakEngine.ts';
import { adminRouter } from './adminRoutes.ts';
import { editorRouter } from './editorRoutes.ts';
import { isValidId, requireFirebaseAuth, type AuthedRequest } from './auth.ts';
import { getPublishedCourse } from './courseStore.ts';
import { createRateLimiter } from './rateLimit.ts';
import {
  USERNAME_PATTERN,
  USERNAME_TAKEN_MESSAGE,
} from '../src/lib/username.ts';
import {
  FirestoreRestError,
  fsCommit,
  fsGetDoc,
  fsRunQuery,
  type CommitWrite,
} from './firestoreRest.ts';
import {
  buildActivityWrite,
  buildCompetitionGroup,
  buildLeaderboardWrite,
  buildSeedWrites,
  computeMasterySkills,
  createInitialProgress,
  ensureUserProvisioned,
  extractLessonTimestamps,
  formatRelativePt,
  getCompetitionWindow,
  getGlobalLeaderboard,
  getMissionProgressSnapshot,
  invalidateLeaderboardCache,
  invalidateUserCache,
  isUsernameTakenInLeaderboard,
  readProgressOrInit,
  readUserActivitiesCached,
  reconcileAchievements,
  reconcileMissions,
  safePhotoURL,
  sanitizeUsername,
  toPublicUser,
  toUserStats,
  validateLessonAnswers,
  type StoredAchievement,
  type StoredMission,
  type StoredProfile,
} from './domain.ts';
import type { ActivityItem, RankingMetric, UserAchievement } from '../src/types/domain.ts';

export const apiRouter = Router();

const generalRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 180,
  keyPrefix: 'api-general',
});
const writeRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'api-write',
});

apiRouter.use(generalRateLimiter);
apiRouter.use((req, res, next) => {
  if (
    req.method === 'POST' ||
    req.method === 'PUT' ||
    req.method === 'PATCH' ||
    req.method === 'DELETE'
  ) {
    writeRateLimiter(req, res, next);
    return;
  }
  next();
});

const updateProfileBodySchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  username: z
    .string()
    .trim()
    .regex(/^@?[a-zA-Z0-9_]{3,30}$/)
    .optional(),
  avatarKey: z.enum(['lucas', 'karenm', 'owl', 'morcela', 'google']).optional(),
  photoURL: z.string().max(600).optional(),
  dailyXpGoal: z.number().int().min(10).max(500).optional(),
  notificationsEnabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  showPhotoInRanking: z.boolean().optional(),
});

const onboardingBodySchema = z.object({
  dailyXpGoal: z.number().int().min(10).max(500),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  focusTrack: z.enum(['fundamentals', 'logic_puzzles', 'academic']),
});

const submitLessonBodySchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(120),
        isCorrect: z.boolean(),
        attempts: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(50),
  durationSeconds: z.number().min(0).max(7200),
});

const challengeBodySchema = z.object({
  targetUsername: z.string().trim().regex(/^@?[a-zA-Z0-9_.-]{2,39}$/),
});

function handleRouteError(res: Response, error: unknown): void {
  if (error instanceof FirestoreRestError) {
    const status = error.status === 403 ? 403 : error.status === 404 ? 404 : 502;
    res.status(status).json({ error: 'Não foi possível comunicar com a base de dados.' });
    return;
  }
  console.error('API route error:', error instanceof Error ? error.message : String(error));
  res.status(500).json({ error: 'Erro interno no servidor.' });
}

// Public health check
apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'prolingo-api',
    version: '1.0.0',
    database: 'firestore',
    timestamp: new Date().toISOString(),
  });
});

// Require verified Firebase ID Token on all remaining routes
apiRouter.use(requireFirebaseAuth);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/editor', editorRouter);

apiRouter.post('/auth/bootstrap', async (req: AuthedRequest, res) => {
  try {
    const profile = await ensureUserProvisioned(req.auth!);
    res.json({ user: toPublicUser(profile) });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/me', async (req: AuthedRequest, res) => {
  try {
    const profile = await ensureUserProvisioned(req.auth!);
    res.json(toPublicUser(profile));
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/username-availability', async (req: AuthedRequest, res) => {
  const raw = typeof req.query.username === 'string' ? req.query.username : '';
  const clean = raw.trim().toLowerCase().replace(/^@+/, '');
  if (!USERNAME_PATTERN.test(clean)) {
    res.json({ username: clean, available: false, isCurrent: false, reason: 'invalid' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const existing = await ensureUserProvisioned(req.auth!);
    const currentClean = sanitizeUsername(existing.username);

    if (clean === currentClean) {
      res.json({ username: clean, available: true, isCurrent: true });
      return;
    }

    const [reservation, takenInLeaderboard] = await Promise.all([
      fsGetDoc<{ userId?: string }>(`usernames/${clean}`, idToken),
      isUsernameTakenInLeaderboard(clean, uid, idToken),
    ]);

    if (
      (reservation?.userId && reservation.userId !== uid) ||
      takenInLeaderboard
    ) {
      res.json({ username: clean, available: false, isCurrent: false, reason: 'taken' });
      return;
    }

    res.json({ username: clean, available: true, isCurrent: false });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.patch('/users/me', async (req: AuthedRequest, res) => {
  const parsed = updateProfileBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados de perfil inválidos.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [existing, progress] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
    ]);

    const updates: Record<string, unknown> = {};
    const updateMask: string[] = [];
    const merged: StoredProfile = { ...existing };

    if (parsed.data.displayName !== undefined) {
      updates.displayName = parsed.data.displayName;
      merged.displayName = parsed.data.displayName;
      updateMask.push('displayName');
    }
    if (parsed.data.username !== undefined) {
      const clean = sanitizeUsername(parsed.data.username);
      updates.username = clean;
      merged.username = clean;
      updateMask.push('username');
    }
    if (parsed.data.avatarKey !== undefined) {
      updates.avatarKey = parsed.data.avatarKey;
      merged.avatarKey = parsed.data.avatarKey;
      updateMask.push('avatarKey');
    }
    if (parsed.data.photoURL !== undefined) {
      const safe = safePhotoURL(parsed.data.photoURL);
      if (!safe) {
        res.status(400).json({ error: 'URL da foto de perfil inválido. Usa um endereço HTTPS.' });
        return;
      }
      updates.photoURL = safe;
      merged.photoURL = safe;
      updateMask.push('photoURL');
    }
    if (parsed.data.dailyXpGoal !== undefined) {
      updates.dailyXpGoal = parsed.data.dailyXpGoal;
      merged.dailyXpGoal = parsed.data.dailyXpGoal;
      updateMask.push('dailyXpGoal');
    }
    if (parsed.data.notificationsEnabled !== undefined) {
      updates.notificationsEnabled = parsed.data.notificationsEnabled;
      merged.notificationsEnabled = parsed.data.notificationsEnabled;
      updateMask.push('notificationsEnabled');
    }
    if (parsed.data.soundEnabled !== undefined) {
      updates.soundEnabled = parsed.data.soundEnabled;
      merged.soundEnabled = parsed.data.soundEnabled;
      updateMask.push('soundEnabled');
    }
    if (parsed.data.showPhotoInRanking !== undefined) {
      updates.showPhotoInRanking = parsed.data.showPhotoInRanking;
      merged.showPhotoInRanking = parsed.data.showPhotoInRanking;
      updateMask.push('showPhotoInRanking');
    }

    if (updateMask.length === 0) {
      res.status(400).json({ error: 'Nenhum campo válido para atualizar.' });
      return;
    }

    const extraWrites: CommitWrite[] = [];
    if (parsed.data.username !== undefined) {
      const nextUsername = sanitizeUsername(parsed.data.username);
      const oldUsername = sanitizeUsername(existing.username);
      if (nextUsername !== oldUsername) {
        const [nextReservation, oldReservation, takenInLeaderboard] = await Promise.all([
          fsGetDoc<{ userId?: string }>(`usernames/${nextUsername}`, idToken),
          fsGetDoc<{ userId?: string }>(`usernames/${oldUsername}`, idToken),
          isUsernameTakenInLeaderboard(nextUsername, uid, idToken),
        ]);
        if (
          (nextReservation?.userId && nextReservation.userId !== uid) ||
          takenInLeaderboard
        ) {
          res.status(409).json({ error: USERNAME_TAKEN_MESSAGE });
          return;
        }
        if (nextReservation?.userId !== uid) {
          extraWrites.push({
            docPath: `usernames/${nextUsername}`,
            mode: 'set',
            data: { username: nextUsername, userId: uid },
            serverTimestamps: ['updatedAt'],
          });
        }
        if (oldReservation?.userId === uid) {
          extraWrites.push({
            docPath: `usernames/${oldUsername}`,
            mode: 'delete',
            data: {},
          });
        }
      }
    }

    const writes: CommitWrite[] = [
      ...extraWrites,
      {
        docPath: `users/${uid}`,
        mode: 'update',
        data: updates,
        updateMask,
        serverTimestamps: ['updatedAt'],
      },
    ];

    if (
      parsed.data.displayName !== undefined ||
      parsed.data.username !== undefined ||
      parsed.data.avatarKey !== undefined ||
      parsed.data.photoURL !== undefined ||
      parsed.data.showPhotoInRanking !== undefined
    ) {
      writes.push(
        buildLeaderboardWrite(
          merged,
          progress.leagueId,
          progress.weeklyXp,
          progress.totalXp,
          progress.streakDays
        )
      );
    }

    await fsCommit(writes, idToken);
    invalidateUserCache(uid);
    if (
      parsed.data.displayName !== undefined ||
      parsed.data.username !== undefined ||
      parsed.data.avatarKey !== undefined ||
      parsed.data.photoURL !== undefined ||
      parsed.data.showPhotoInRanking !== undefined
    ) {
      invalidateLeaderboardCache();
    }
    res.json(toPublicUser(merged));
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/users/me/onboarding', async (req: AuthedRequest, res) => {
  const parsed = onboardingBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Preferências de onboarding inválidas.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const existing = await ensureUserProvisioned(req.auth!);

    await fsCommit(
      [
        {
          docPath: `users/${uid}`,
          mode: 'update',
          data: {
            onboardingCompleted: true,
            dailyXpGoal: parsed.data.dailyXpGoal,
            experienceLevel: parsed.data.experienceLevel,
            focusTrack: parsed.data.focusTrack,
          },
          updateMask: ['onboardingCompleted', 'dailyXpGoal', 'experienceLevel', 'focusTrack'],
          serverTimestamps: ['updatedAt'],
        },
        buildActivityWrite(uid, 'level', `Meta diária configurada para ${parsed.data.dailyXpGoal} XP.`),
      ],
      idToken
    );
    invalidateUserCache(uid);

    res.json(
      toPublicUser({
        ...existing,
        onboardingCompleted: true,
        dailyXpGoal: parsed.data.dailyXpGoal,
        experienceLevel: parsed.data.experienceLevel,
        focusTrack: parsed.data.focusTrack,
      })
    );
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/me/stats', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const [progress, activityDocs] = await Promise.all([
      readProgressOrInit(uid, idToken),
      readUserActivitiesCached(uid, idToken),
    ]);

    const streak = computeStreakSnapshot({
      lessonTimestamps: extractLessonTimestamps(activityDocs),
      storedStreakDays: progress.streakDays,
      storedLongestStreakDays: progress.longestStreakDays,
    });

    res.json(
      toUserStats({
        ...progress,
        streakDays: streak.effectiveStreakDays,
        longestStreakDays: streak.longestStreakDays,
        weekDaysCompleted: streak.weekDaysCompleted,
      })
    );
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/users/me/activity', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const docs = await readUserActivitiesCached(uid, idToken);

    const items: ActivityItem[] = docs.map((raw) => {
      const createdIso = raw.createdAt ?? new Date().toISOString();
      return {
        id: raw.activityId ?? raw._docId ?? `act_${Date.now()}`,
        kind: (raw.kind ?? 'lesson') as ActivityItem['kind'],
        message: raw.message ?? '',
        createdAt: createdIso,
        timestampLabel: formatRelativePt(createdIso),
      };
    });

    items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    res.json(items.slice(0, 12));
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/users/me/hearts/restore', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const progress = await readProgressOrInit(uid, idToken);
    const nextProgress = { ...progress, hearts: progress.maxHearts };
    await fsCommit(
      [
        {
          docPath: `users/${uid}/progress/summary`,
          mode: 'set',
          data: nextProgress as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
      ],
      idToken
    );
    invalidateUserCache(uid);
    res.json(toUserStats(nextProgress));
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/users/me/reset', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const profile = await ensureUserProvisioned(req.auth!);
    const freshProgress = createInitialProgress(uid);

    const deleteWrites: CommitWrite[] = [];
    for (const sub of ['missions', 'achievements', 'activities'] as const) {
      const docs = await fsRunQuery<{ _docId?: string }>({
        parentPath: `users/${uid}`,
        collectionId: sub,
        whereField: 'userId',
        whereValue: uid,
        limit: 50,
        idToken,
      });
      for (const d of docs) {
        if (d._docId && isValidId(d._docId)) {
          deleteWrites.push({
            docPath: `users/${uid}/${sub}/${d._docId}`,
            mode: 'delete',
            data: {},
          });
        }
      }
    }

    if (deleteWrites.length > 0) {
      await fsCommit(deleteWrites, idToken);
    }

    await fsCommit(
      [
        {
          docPath: `users/${uid}/progress/summary`,
          mode: 'set',
          data: freshProgress as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
        ...buildSeedWrites(uid),
        buildLeaderboardWrite(profile, freshProgress.leagueId, 0, 0, 0),
        buildActivityWrite(uid, 'level', 'Progresso reiniciado para o Nível 1.'),
      ],
      idToken
    );
    invalidateUserCache(uid);
    invalidateLeaderboardCache();

    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/course', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const [progress, course] = await Promise.all([
      readProgressOrInit(uid, idToken),
      getPublishedCourse(idToken),
    ]);
    res.json(applyCourseStatus(course, progress.completedLessonIds, progress.claimedBonusIds));
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/lessons/:lessonId', async (req: AuthedRequest, res) => {
  const lessonId = String(req.params.lessonId ?? '');
  if (!isValidId(lessonId)) {
    res.status(400).json({ error: 'Identificador de lição inválido.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [progress, course] = await Promise.all([
      readProgressOrInit(uid, idToken),
      getPublishedCourse(idToken),
    ]);
    const found = getLessonFromCourseById(
      course,
      lessonId,
      progress.completedLessonIds,
      progress.claimedBonusIds
    );
    if (found) {
      res.json(found);
      return;
    }
    res.status(404).json({ error: 'Lição não encontrada.' });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/lessons/:lessonId/attempts', async (req: AuthedRequest, res) => {
  const lessonId = String(req.params.lessonId ?? '');
  if (!isValidId(lessonId)) {
    res.status(400).json({ error: 'Identificador de lição inválido.' });
    return;
  }

  const parsed = submitLessonBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Respostas submetidas inválidas.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    // Fetch profile, progress, missions, achievements, and activities in one parallel batch
    const [existingProfile, progress, course, existingMissionDocs, existingAchDocs, activityDocs] =
      await Promise.all([
        fsGetDoc<StoredProfile>(`users/${uid}`, idToken),
        readProgressOrInit(uid, idToken),
        getPublishedCourse(idToken),
        fsRunQuery<StoredMission>({
          parentPath: `users/${uid}`,
          collectionId: 'missions',
          whereField: 'userId',
          whereValue: uid,
          limit: 30,
          idToken,
        }),
        fsRunQuery<StoredAchievement>({
          parentPath: `users/${uid}`,
          collectionId: 'achievements',
          whereField: 'userId',
          whereValue: uid,
          limit: 30,
          idToken,
        }),
        fsRunQuery<{ kind?: string; createdAt?: string }>({
          parentPath: `users/${uid}`,
          collectionId: 'activities',
          whereField: 'userId',
          whereValue: uid,
          limit: 50,
          idToken,
        }),
      ]);

    const profile = existingProfile ?? (await ensureUserProvisioned(req.auth!));
    const lesson = getLessonFromCourseById(
      course,
      lessonId,
      progress.completedLessonIds,
      progress.claimedBonusIds
    );

    if (!lesson || lesson.kind === 'special') {
      res.status(404).json({ error: 'Lição não encontrada.' });
      return;
    }

    if (lesson.status === 'locked') {
      res.status(403).json({ error: 'Completa o nível anterior para desbloquear esta lição.' });
      return;
    }

    const answerCheck = validateLessonAnswers(
      lesson.questions.map((q) => q.id),
      parsed.data.answers
    );
    if (!answerCheck.ok) {
      res.status(400).json({ error: answerCheck.error });
      return;
    }

    const correctCount = parsed.data.answers.filter((a) => a.isCorrect).length;
    const wrongCount = parsed.data.answers.filter((a) => !a.isCorrect).length;
    const totalQuestions = Math.max(lesson.questions.length, 1);
    const accuracy = correctCount / totalQuestions;
    const alreadyDone = progress.completedLessonIds.includes(lessonId);
    const baseReward = alreadyDone
      ? Math.max(10, Math.round(lesson.xpReward * 0.4))
      : lesson.xpReward;
    const bonusPerfect = accuracy === 1 && wrongCount === 0 ? 10 : 0;
    const xpEarned =
      correctCount === 0
        ? 0
        : Math.max(5, Math.round(baseReward * accuracy) + bonusPerfect - wrongCount * 5);

    const prevLevel = progress.level;
    const newTotalXp = progress.totalXp + xpEarned;
    const newLevel = calculateLevelFromXp(newTotalXp);
    const leveledUp = newLevel > prevLevel;

    const updatedCompletedIds = alreadyDone
      ? progress.completedLessonIds
      : [...progress.completedLessonIds, lessonId].slice(0, 200);

    const streakUpdate = computeStreakOnLessonComplete({
      lessonTimestamps: extractLessonTimestamps(activityDocs),
      storedStreakDays: progress.streakDays,
      storedLongestStreakDays: progress.longestStreakDays,
    });

    const nextProgress = {
      ...progress,
      userId: uid,
      level: newLevel,
      totalXp: newTotalXp,
      weeklyXp: progress.weeklyXp + xpEarned,
      todayXp: progress.todayXp + xpEarned,
      sessionXp: progress.sessionXp + xpEarned,
      streakDays: streakUpdate.streakDays,
      longestStreakDays: streakUpdate.longestStreakDays,
      completedLessonsCount: progress.completedLessonsCount + 1,
      learningMinutes:
        progress.learningMinutes + Math.max(1, Math.round(parsed.data.durationSeconds / 60)),
      // Keep hearts fields unchanged for Firestore security rule compatibility (lives removed from gameplay).
      hearts: progress.hearts,
      maxHearts: progress.maxHearts,
      questionsCorrectTotal: progress.questionsCorrectTotal + correctCount,
      completedLessonIds: updatedCompletedIds,
      weekDaysCompleted: streakUpdate.weekDaysCompleted,
      masterySkills: computeMasterySkills(updatedCompletedIds),
    };

    const missionMap = new Map(existingMissionDocs.map((m) => [m.missionId, m]));
    const achMap = new Map(existingAchDocs.map((a) => [a.achievementId, a]));

    const writes: CommitWrite[] = [
      {
        docPath: `users/${uid}/progress/summary`,
        mode: 'set',
        data: nextProgress as unknown as Record<string, unknown>,
        serverTimestamps: ['updatedAt'],
      },
      buildLeaderboardWrite(
        profile,
        nextProgress.leagueId,
        nextProgress.weeklyXp,
        nextProgress.totalXp,
        nextProgress.streakDays
      ),
      buildActivityWrite(uid, 'lesson', `Concluíste "${lesson.title}" (+${xpEarned} XP).`),
    ];

    if (leveledUp) {
      writes.push(buildActivityWrite(uid, 'level', `Subiste para o Nível ${newLevel}!`));
    }

    const missionResult = reconcileMissions(uid, nextProgress, missionMap);
    const achResult = reconcileAchievements(uid, nextProgress, achMap);
    writes.push(...missionResult.writes, ...achResult.writes);

    await fsCommit(writes, idToken);
    invalidateUserCache(uid);
    invalidateLeaderboardCache();

    const nowIso = new Date().toISOString();
    res.json({
      attempt: {
        id: `att_${Date.now()}`,
        userId: uid,
        lessonId,
        startedAt: new Date(Date.now() - parsed.data.durationSeconds * 1000).toISOString(),
        completedAt: nowIso,
        correctCount,
        totalQuestions,
        earnedXp: xpEarned,
        durationSeconds: parsed.data.durationSeconds,
        answers: parsed.data.answers,
      },
      stats: toUserStats(nextProgress),
      xpEarned,
      leveledUp,
      streakIncreased: streakUpdate.streakIncreased,
      unlockedAchievements: achResult.unlockedAchievements,
      newlyClaimableMissions: missionResult.newlyClaimable,
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/lessons/:lessonId/claim-bonus', async (req: AuthedRequest, res) => {
  const lessonId = String(req.params.lessonId ?? '');
  if (!isValidId(lessonId)) {
    res.status(400).json({ error: 'Identificador inválido.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [profile, progress, course, existingMissionDocs, existingAchDocs] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
      getPublishedCourse(idToken),
      fsRunQuery<StoredMission>({
        parentPath: `users/${uid}`,
        collectionId: 'missions',
        whereField: 'userId',
        whereValue: uid,
        limit: 30,
        idToken,
      }),
      fsRunQuery<StoredAchievement>({
        parentPath: `users/${uid}`,
        collectionId: 'achievements',
        whereField: 'userId',
        whereValue: uid,
        limit: 30,
        idToken,
      }),
    ]);

    const xpEarned = getDynamicBonusReward(course, lessonId);
    const bonusLesson = getLessonFromCourseById(
      course,
      lessonId,
      progress.completedLessonIds,
      progress.claimedBonusIds
    );
    if (xpEarned === null || !bonusLesson || bonusLesson.kind !== 'special') {
      res.status(404).json({ error: 'Desafio estrela não encontrado.' });
      return;
    }

    if (progress.claimedBonusIds.includes(lessonId)) {
      res.json({ xpEarned: 0, stats: toUserStats(progress) });
      return;
    }

    if (bonusLesson.status === 'locked') {
      res.status(403).json({
        error: 'Completa primeiro o nível anterior para desbloquear este desafio estrela.',
      });
      return;
    }

    const newTotalXp = progress.totalXp + xpEarned;
    const nextProgress = {
      ...progress,
      level: calculateLevelFromXp(newTotalXp),
      totalXp: newTotalXp,
      weeklyXp: progress.weeklyXp + xpEarned,
      todayXp: progress.todayXp + xpEarned,
      sessionXp: progress.sessionXp + xpEarned,
      claimedBonusIds: [...progress.claimedBonusIds, lessonId].slice(0, 50),
    };

    const missionMap = new Map(existingMissionDocs.map((m) => [m.missionId, m]));
    const achMap = new Map(existingAchDocs.map((a) => [a.achievementId, a]));
    const missionResult = reconcileMissions(uid, nextProgress, missionMap);
    const achResult = reconcileAchievements(uid, nextProgress, achMap);

    await fsCommit(
      [
        {
          docPath: `users/${uid}/progress/summary`,
          mode: 'set',
          data: nextProgress as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
        buildLeaderboardWrite(
          profile,
          nextProgress.leagueId,
          nextProgress.weeklyXp,
          nextProgress.totalXp,
          nextProgress.streakDays
        ),
        buildActivityWrite(uid, 'xp', `Resgataste o Desafio Estrela (+${xpEarned} XP).`),
        ...missionResult.writes,
        ...achResult.writes,
      ],
      idToken
    );
    invalidateUserCache(uid);
    invalidateLeaderboardCache();

    res.json({ xpEarned, stats: toUserStats(nextProgress) });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/missions', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const [progress, docs] = await Promise.all([
      readProgressOrInit(uid, idToken),
      fsRunQuery<StoredMission>({
        parentPath: `users/${uid}`,
        collectionId: 'missions',
        whereField: 'userId',
        whereValue: uid,
        limit: 30,
        idToken,
      }),
    ]);
    const map = new Map(docs.map((m) => [m.missionId, m]));
    const reconciled = reconcileMissions(uid, progress, map);

    if (reconciled.writes.length > 0) {
      await fsCommit(reconciled.writes, idToken);
    }

    res.json({ definitions: MISSION_DEFINITIONS, userMissions: reconciled.userMissions });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/missions/:missionId/claim', async (req: AuthedRequest, res) => {
  const missionId = String(req.params.missionId ?? '');
  if (!isValidId(missionId)) {
    res.status(400).json({ error: 'Missão inválida.' });
    return;
  }

  const def = MISSION_DEFINITIONS.find((m) => m.id === missionId);
  if (!def) {
    res.status(404).json({ error: 'Missão não encontrada.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [profile, progress, existing, existingMissionDocs, existingAchDocs] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
      fsGetDoc<StoredMission>(`users/${uid}/missions/${missionId}`, idToken),
      fsRunQuery<StoredMission>({
        parentPath: `users/${uid}`,
        collectionId: 'missions',
        whereField: 'userId',
        whereValue: uid,
        limit: 30,
        idToken,
      }),
      fsRunQuery<StoredAchievement>({
        parentPath: `users/${uid}`,
        collectionId: 'achievements',
        whereField: 'userId',
        whereValue: uid,
        limit: 30,
        idToken,
      }),
    ]);

    if (existing?.status === 'claimed') {
      res.status(409).json({ error: 'Esta recompensa já foi resgatada.' });
      return;
    }

    const liveProgress = Math.min(
      def.target,
      Math.max(
        existing?.progress ?? 0,
        getMissionProgressSnapshot(missionId, progress, existing?.progress ?? 0)
      )
    );
    if (liveProgress < def.target) {
      res.status(400).json({ error: 'Completa primeiro o objetivo desta missão.' });
      return;
    }

    const claimedAt = new Date().toISOString();
    const prevLevel = progress.level;
    const newTotalXp = progress.totalXp + def.xpReward;
    const newLevel = calculateLevelFromXp(newTotalXp);
    const leveledUp = newLevel > prevLevel;

    const nextProgress = {
      ...progress,
      level: newLevel,
      totalXp: newTotalXp,
      weeklyXp: progress.weeklyXp + def.xpReward,
      todayXp: progress.todayXp + def.xpReward,
      sessionXp: progress.sessionXp + def.xpReward,
    };

    const missionMap = new Map(existingMissionDocs.map((m) => [m.missionId, m]));
    missionMap.set(missionId, {
      missionId,
      userId: uid,
      progress: def.target,
      status: 'claimed',
      claimedAt,
    });

    const achMap = new Map(existingAchDocs.map((a) => [a.achievementId, a]));

    const missionResult = reconcileMissions(uid, nextProgress, missionMap);
    const achResult = reconcileAchievements(uid, nextProgress, achMap);

    const writes: CommitWrite[] = [
      {
        docPath: `users/${uid}/missions/${missionId}`,
        mode: existing ? 'update' : 'set',
        data: {
          missionId,
          userId: uid,
          progress: def.target,
          status: 'claimed',
          claimedAt,
        },
        updateMask: existing ? ['progress', 'status', 'claimedAt'] : undefined,
        serverTimestamps: ['updatedAt'],
      },
      {
        docPath: `users/${uid}/progress/summary`,
        mode: 'set',
        data: nextProgress as unknown as Record<string, unknown>,
        serverTimestamps: ['updatedAt'],
      },
      buildLeaderboardWrite(
        profile,
        nextProgress.leagueId,
        nextProgress.weeklyXp,
        nextProgress.totalXp,
        nextProgress.streakDays
      ),
      buildActivityWrite(uid, 'mission', `Missão "${def.title}" concluída (+${def.xpReward} XP).`),
      ...missionResult.writes,
      ...achResult.writes,
    ];

    if (leveledUp) {
      writes.push(buildActivityWrite(uid, 'level', `Subiste para o Nível ${newLevel}!`));
    }

    await fsCommit(writes, idToken);
    invalidateUserCache(uid);
    invalidateLeaderboardCache();

    res.json({
      mission: { missionId, progress: def.target, status: 'claimed', claimedAt },
      stats: toUserStats(nextProgress),
      xpAwarded: def.xpReward,
      leveledUp,
      unlockedAchievements: achResult.unlockedAchievements,
      newlyClaimableMissions: missionResult.newlyClaimable,
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/achievements', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const docs = await fsRunQuery<StoredAchievement>({
      parentPath: `users/${uid}`,
      collectionId: 'achievements',
      whereField: 'userId',
      whereValue: uid,
      limit: 30,
      idToken,
    });
    const map = new Map(docs.map((a) => [a.achievementId, a]));

    const userAchievements: UserAchievement[] = ACHIEVEMENT_DEFINITIONS.map((def) => {
      const rec = map.get(def.id);
      if (rec) {
        return {
          achievementId: def.id,
          unlocked: rec.unlocked,
          currentProgress: rec.currentProgress,
          currentLevel: rec.currentLevel,
          ...(rec.unlockedAt ? { unlockedAt: rec.unlockedAt } : {}),
        };
      }
      return {
        achievementId: def.id,
        unlocked: false,
        currentProgress: 0,
        currentLevel: 1,
      };
    });

    res.json({ definitions: ACHIEVEMENT_DEFINITIONS, userAchievements });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/leaderboard/global', async (req: AuthedRequest, res) => {
  const sortParam = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'xp';
  if (sortParam !== 'xp' && sortParam !== 'streak') {
    res.status(400).json({ error: 'Filtro de ordenação inválido. Usa "xp" ou "streak".' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    const [profile, progress] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
    ]);
    const data = await getGlobalLeaderboard(profile, progress, sortParam as RankingMetric, idToken);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.get('/competitions/active', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const [profile, progress] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
    ]);
    const competition = getCompetitionWindow();
    const group = await buildCompetitionGroup(profile, progress, idToken);
    res.json({ competition, group });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/competitions/active/settle', async (req: AuthedRequest, res) => {
  try {
    const { uid, idToken } = req.auth!;
    const [profile, progress] = await Promise.all([
      ensureUserProvisioned(req.auth!),
      readProgressOrInit(uid, idToken),
    ]);
    const competition = getCompetitionWindow();
    const group = await buildCompetitionGroup(profile, progress, idToken);
    const currentParticipant = group.participants.find((p) => p.isCurrentUser);

    if (!currentParticipant) {
      res.status(404).json({ error: 'Participante não encontrado no grupo.' });
      return;
    }

    const resolution = resolveWeeklyCompetition(progress.leagueId, currentParticipant);
    const nextProgress = {
      ...progress,
      leagueId: resolution.nextLeagueId,
      weeklyXp: 0,
    };

    const nextLeague = getLeagueById(resolution.nextLeagueId);
    const outcomeMessage =
      resolution.outcome === 'promoted'
        ? `Promovido para a Liga ${nextLeague.name}!`
        : resolution.outcome === 'demoted'
        ? `Desceste para a Liga ${nextLeague.name}. Nova semana começou.`
        : `Mantiveste-te na Liga ${nextLeague.name}.`;

    await fsCommit(
      [
        {
          docPath: `users/${uid}/progress/summary`,
          mode: 'set',
          data: nextProgress as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
        buildLeaderboardWrite(
          profile,
          resolution.nextLeagueId,
          0,
          nextProgress.totalXp,
          nextProgress.streakDays
        ),
        buildActivityWrite(uid, 'league', outcomeMessage),
      ],
      idToken
    );
    invalidateUserCache(uid);
    invalidateLeaderboardCache();

    const nextGroup = await buildCompetitionGroup(profile, nextProgress, idToken);
    res.json({
      resolution,
      group: nextGroup,
      competition: { ...competition, status: 'settled' as const },
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});

apiRouter.post('/competitions/challenges', async (req: AuthedRequest, res) => {
  const parsed = challengeBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Nome de utilizador inválido.' });
    return;
  }

  try {
    const { uid, idToken } = req.auth!;
    await fsCommit(
      [
        buildActivityWrite(
          uid,
          'league',
          `Enviaste um desafio amigável a ${parsed.data.targetUsername}.`
        ),
      ],
      idToken
    );
    invalidateUserCache(uid);
    res.json({
      sent: true,
      message: `Desafio enviado para ${parsed.data.targetUsername}!`,
    });
  } catch (error) {
    handleRouteError(res, error);
  }
});
