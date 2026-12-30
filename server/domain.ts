import { randomUUID } from 'node:crypto';
import {
  ACHIEVEMENT_DEFINITIONS,
  COURSE_CATALOG,
  MISSION_DEFINITIONS,
  PLAYABLE_LESSON_ORDER,
  resolveLessonStatus,
} from '../src/services/repositories/courseCatalog.ts';
import { getLeagueById, rankParticipants } from '../src/engine/competitionEngine.ts';
import { CoalescedTtlCache } from '../src/lib/perf/readCache.ts';
import { buildRankedLeaderboard } from '../src/lib/perf/leaderboardSort.ts';
import { buildUsernameCandidate, sanitizeUsername } from '../src/lib/username.ts';
export { sanitizeUsername };
import {
  fsCommit,
  fsGetDoc,
  fsListCollection,
  fsRunQuery,
  type CommitWrite,
} from './firestoreRest.ts';
import type { AuthenticatedUser } from './auth.ts';
import type {
  ActivityItem,
  AvatarKey,
  Competition,
  CompetitionGroup,
  CompetitionParticipant,
  Course,
  GlobalLeaderboardResponse,
  LeagueDivisionId,
  MasterySkill,
  MissionStatus,
  RankingMetric,
  User,
  UserStats,
} from '../src/types/domain.ts';

export const serverReadCache = new CoalescedTtlCache({
  defaultTtlMs: 12_000,
  maxEntries: 500,
});

export function invalidateUserCache(uid: string): void {
  serverReadCache.invalidatePrefix(`user:${uid}:`);
}

export function invalidateLeaderboardCache(): void {
  serverReadCache.invalidatePrefix('leaderboard:');
}

export { PLAYABLE_LESSON_ORDER };

export function extractLessonTimestamps(
  activities: Array<{ kind?: string; createdAt?: string }>
): string[] {
  return activities
    .filter((a) => a.kind === 'lesson' && typeof a.createdAt === 'string' && a.createdAt.length > 0)
    .map((a) => a.createdAt as string);
}

export const SEASON_LABEL = 'Temporada 12 · Inverno';
export const COMPETITION_ID = 'comp-s12-w4';

export interface StoredProfile {
  userId: string;
  displayName: string;
  username: string;
  email: string;
  photoURL?: string;
  avatarKey: AvatarKey;
  joinedAt: string;
  onboardingCompleted: boolean;
  dailyXpGoal: number;
  experienceLevel: 'beginner' | 'intermediate' | 'advanced';
  focusTrack: 'fundamentals' | 'logic_puzzles' | 'academic';
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  showPhotoInRanking?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoredProgress {
  userId: string;
  level: number;
  totalXp: number;
  weeklyXp: number;
  todayXp: number;
  streakDays: number;
  longestStreakDays: number;
  completedLessonsCount: number;
  learningMinutes: number;
  hearts: number;
  maxHearts: number;
  questionsCorrectTotal: number;
  sessionXp: number;
  completedLessonIds: string[];
  claimedBonusIds: string[];
  weekDaysCompleted: boolean[];
  masterySkills: MasterySkill[];
  leagueId: LeagueDivisionId;
  seasonLabel: string;
}

export interface StoredMission {
  missionId: string;
  userId: string;
  progress: number;
  status: MissionStatus;
  claimedAt?: string;
}

export interface StoredAchievement {
  achievementId: string;
  userId: string;
  unlocked: boolean;
  currentProgress: number;
  currentLevel: number;
  unlockedAt?: string;
}

export interface StoredLeaderboardEntry {
  userId: string;
  displayName: string;
  username: string;
  avatarKey: AvatarKey;
  photoURL?: string;
  showPhotoInRanking?: boolean;
  leagueId: LeagueDivisionId;
  weeklyXp: number;
  totalXp?: number;
  streakDays?: number;
  updatedAt?: string;
}

const DEFAULT_MASTERY_SKILLS: MasterySkill[] = [
  { id: 'sk-fatos', label: 'Fatos & Consultas', percent: 0 },
  { id: 'sk-unificacao', label: 'Unificação', percent: 0 },
  { id: 'sk-regras', label: 'Regras Compostas', percent: 0 },
  { id: 'sk-listas', label: 'Listas & Recursão', percent: 0 },
  { id: 'sk-aritmetica', label: 'Aritmética (is/2)', percent: 0 },
  { id: 'sk-corte', label: 'Corte (!) & Negação', percent: 0 },
];

export function safeDisplayName(raw: string | undefined, email: string): string {
  const candidate = (raw ?? email.split('@')[0] ?? 'Estudante Prolog').trim();
  return candidate.length >= 1 ? candidate.slice(0, 80) : 'Estudante Prolog';
}

export function safePhotoURL(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

export const BONUS_XP_REWARDS: Readonly<Record<string, number>> = {
  'l-estrela-1': 40,
  'l-estrela-2': 50,
};

export function validateLessonAnswers(
  lessonQuestionIds: readonly string[],
  answers: ReadonlyArray<{ questionId: string; isCorrect: boolean; attempts: number }>
): { ok: true } | { ok: false; error: string } {
  const validIds = new Set(lessonQuestionIds);
  if (validIds.size === 0) {
    return { ok: false, error: 'Esta lição não aceita submissões de respostas.' };
  }
  if (answers.length === 0 || answers.length > validIds.size) {
    return { ok: false, error: 'Número inválido de respostas submetidas.' };
  }

  const seenIds = new Set<string>();
  for (const ans of answers) {
    if (!validIds.has(ans.questionId)) {
      return { ok: false, error: 'Questão submetida não pertence a esta lição.' };
    }
    if (seenIds.has(ans.questionId)) {
      return { ok: false, error: 'Respostas duplicadas para a mesma questão.' };
    }
    seenIds.add(ans.questionId);
  }

  return { ok: true };
}

export function formatRelativePt(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - Date.parse(isoDate));
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

export function getCurrentWeekdayIndex(): number {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function createInitialProgress(userId: string): StoredProgress {
  return {
    userId,
    level: 1,
    totalXp: 0,
    weeklyXp: 0,
    todayXp: 0,
    streakDays: 0,
    longestStreakDays: 0,
    completedLessonsCount: 0,
    learningMinutes: 0,
    hearts: 5,
    maxHearts: 5,
    questionsCorrectTotal: 0,
    sessionXp: 0,
    completedLessonIds: [],
    claimedBonusIds: [],
    weekDaysCompleted: [false, false, false, false, false, false, false],
    masterySkills: DEFAULT_MASTERY_SKILLS.map((s) => ({ ...s })),
    leagueId: 'bronze',
    seasonLabel: SEASON_LABEL,
  };
}

export function toPublicUser(data: StoredProfile): User {
  return {
    id: data.userId,
    displayName: data.displayName,
    username: `@${data.username}`,
    email: data.email,
    ...(data.photoURL ? { photoURL: data.photoURL } : {}),
    avatarKey: data.avatarKey,
    joinedAt: data.joinedAt,
    onboardingCompleted: Boolean(data.onboardingCompleted),
    dailyXpGoal: data.dailyXpGoal,
    experienceLevel: data.experienceLevel,
    focusTrack: data.focusTrack,
    notificationsEnabled: Boolean(data.notificationsEnabled),
    soundEnabled: Boolean(data.soundEnabled),
    showPhotoInRanking: Boolean(data.showPhotoInRanking),
  };
}

export function toUserStats(data: StoredProgress): UserStats {
  return {
    userId: data.userId,
    level: data.level,
    totalXp: data.totalXp,
    weeklyXp: data.weeklyXp,
    todayXp: data.todayXp,
    streakDays: data.streakDays,
    longestStreakDays: data.longestStreakDays,
    completedLessonsCount: data.completedLessonsCount,
    learningMinutes: data.learningMinutes,
    hearts: data.hearts,
    maxHearts: data.maxHearts,
    questionsCorrectTotal: data.questionsCorrectTotal,
    sessionXp: data.sessionXp,
    weekDaysCompleted:
      Array.isArray(data.weekDaysCompleted) && data.weekDaysCompleted.length === 7
        ? data.weekDaysCompleted
        : [false, false, false, false, false, false, false],
    masterySkills:
      Array.isArray(data.masterySkills) && data.masterySkills.length > 0
        ? data.masterySkills
        : DEFAULT_MASTERY_SKILLS.map((s) => ({ ...s })),
  };
}

export function computeMasterySkills(completedIds: string[]): MasterySkill[] {
  const set = new Set(completedIds);
  const pct = (ids: string[]) =>
    Math.round((ids.filter((id) => set.has(id)).length / ids.length) * 100);
  return [
    { id: 'sk-fatos', label: 'Fatos & Consultas', percent: pct(['l-fatos', 'l-consultas']) },
    { id: 'sk-unificacao', label: 'Unificação', percent: pct(['l-unificacao']) },
    {
      id: 'sk-regras',
      label: 'Regras & Comparações',
      percent: pct(['l-regras', 'l-operadores-relacionais']),
    },
    {
      id: 'sk-listas',
      label: 'Listas & Recursão',
      percent: pct(['l-listas', 'l-append-member', 'l-recursao', 'l-chefe-backtracking']),
    },
    { id: 'sk-aritmetica', label: 'Aritmética (is/2)', percent: pct(['l-aritmetica']) },
    {
      id: 'sk-corte',
      label: 'Corte, Coleções & DCG',
      percent: pct(['l-corte', 'l-negacao', 'l-findall-agregacao', 'l-gramaticas-dcg', 'l-chefe-final']),
    },
  ];
}

export function getMissionProgressSnapshot(
  missionId: string,
  progress: StoredProgress,
  previousProgress = 0
): number {
  const completed = new Set(progress.completedLessonIds);
  const recursionCount = [
    'l-listas',
    'l-append-member',
    'l-recursao',
    'l-aritmetica',
    'l-chefe-backtracking',
  ].filter((id) => completed.has(id)).length;
  const chaptersCompleted = [
    ['l-fatos', 'l-consultas', 'l-unificacao', 'l-regras', 'l-operadores-relacionais'].every((id) =>
      completed.has(id)
    ),
    ['l-listas', 'l-append-member', 'l-recursao', 'l-aritmetica', 'l-chefe-backtracking'].every(
      (id) => completed.has(id)
    ),
    ['l-corte', 'l-negacao', 'l-findall-agregacao', 'l-gramaticas-dcg', 'l-chefe-final'].every(
      (id) => completed.has(id)
    ),
  ].filter(Boolean).length;

  switch (missionId) {
    case 'm-daily-lessons':
    case 'm-weekly-lessons':
      return progress.completedLessonsCount;
    case 'm-daily-questions':
      return progress.questionsCorrectTotal;
    case 'm-daily-xp':
      return progress.sessionXp;
    case 'm-weekly-streak':
      return progress.streakDays;
    case 'm-weekly-xp':
      return progress.weeklyXp;
    case 'm-weekly-chapters':
      return chaptersCompleted;
    case 'm-special-unification':
      return completed.has('l-unificacao') ? 1 : 0;
    case 'm-special-logic':
      return recursionCount;
    case 'm-special-explorer':
      return completed.has('l-chefe-final') ? 1 : 0;
    default:
      return previousProgress;
  }
}

export function computeMissionStatus(
  progress: number,
  target: number,
  current: MissionStatus
): MissionStatus {
  if (current === 'claimed') return 'claimed';
  if (progress >= target) return 'claimable';
  if (progress > 0) return 'in_progress';
  return 'not_started';
}

export function reconcileMissions(
  uid: string,
  progress: StoredProgress,
  existingMap: Map<string, StoredMission>
): {
  userMissions: { missionId: string; progress: number; status: MissionStatus; claimedAt?: string }[];
  writes: CommitWrite[];
  newlyClaimable: { id: string; title: string; xpReward: number }[];
} {
  const userMissions: {
    missionId: string;
    progress: number;
    status: MissionStatus;
    claimedAt?: string;
  }[] = [];
  const writes: CommitWrite[] = [];
  const newlyClaimable: { id: string; title: string; xpReward: number }[] = [];

  for (const def of MISSION_DEFINITIONS) {
    const current = existingMap.get(def.id);
    if (current?.status === 'claimed') {
      userMissions.push({
        missionId: def.id,
        progress: def.target,
        status: 'claimed',
        ...(current.claimedAt ? { claimedAt: current.claimedAt } : {}),
      });
      continue;
    }

    const prevProg = current?.progress ?? 0;
    const prevStatus = current?.status ?? 'not_started';
    const computed = getMissionProgressSnapshot(def.id, progress, prevProg);
    const nextProg = Math.min(def.target, Math.max(prevProg, computed));
    const nextStatus = computeMissionStatus(nextProg, def.target, prevStatus);

    if (nextStatus === 'claimable' && prevStatus !== 'claimable') {
      newlyClaimable.push({ id: def.id, title: def.title, xpReward: def.xpReward });
    }

    userMissions.push({
      missionId: def.id,
      progress: nextProg,
      status: nextStatus,
    });

    if (!current || current.progress !== nextProg || current.status !== nextStatus) {
      writes.push({
        docPath: `users/${uid}/missions/${def.id}`,
        mode: current ? 'update' : 'set',
        data: {
          missionId: def.id,
          userId: uid,
          progress: nextProg,
          status: nextStatus,
        },
        updateMask: current ? ['progress', 'status'] : undefined,
        serverTimestamps: ['updatedAt'],
      });
    }
  }

  return { userMissions, writes, newlyClaimable };
}

export function reconcileAchievements(
  uid: string,
  progress: StoredProgress,
  existingMap: Map<string, StoredAchievement>
): {
  writes: CommitWrite[];
  unlockedAchievements: string[];
} {
  const completedSet = new Set(progress.completedLessonIds);
  const writes: CommitWrite[] = [];
  const unlockedAchievements: string[] = [];

  for (const def of ACHIEVEMENT_DEFINITIONS) {
    const prev = existingMap.get(def.id);
    let value = prev?.currentProgress ?? 0;

    switch (def.id) {
      case 'ach-primeiro-passo':
      case 'ach-aprendiz-dedicado':
        value = Math.min(def.target, progress.completedLessonIds.length);
        break;
      case 'ach-7-dias':
        value = Math.min(def.target, progress.streakDays);
        break;
      case 'ach-mestre-unificacao':
        value = Math.min(def.target, progress.questionsCorrectTotal);
        break;
      case 'ach-1000-xp':
        value = Math.min(def.target, progress.totalXp);
        break;
      case 'ach-zero-backtracking':
        value = completedSet.has('l-corte') ? 1 : 0;
        break;
      case 'ach-lenda-recursao':
        value = ['l-listas', 'l-recursao'].filter((id) => completedSet.has(id)).length;
        break;
      case 'ach-cacador-bugs':
        value = completedSet.has('l-chefe-backtracking') ? 1 : 0;
        break;
      default:
        break;
    }

    const isUnlocked = Boolean(prev?.unlocked) || value >= def.target;
    const currentLevel = isUnlocked ? Math.max(prev?.currentLevel ?? 1, 1) : 1;
    if (isUnlocked && !prev?.unlocked) unlockedAchievements.push(def.title);

    const changed =
      !prev ||
      prev.unlocked !== isUnlocked ||
      prev.currentProgress !== value ||
      prev.currentLevel !== currentLevel;

    if (!changed) continue;

    const achData: Record<string, unknown> = {
      achievementId: def.id,
      userId: uid,
      unlocked: isUnlocked,
      currentProgress: value,
      currentLevel,
    };
    const unlockedAt = prev?.unlockedAt ?? (isUnlocked ? new Date().toISOString() : undefined);
    if (unlockedAt) achData.unlockedAt = unlockedAt;

    writes.push({
      docPath: `users/${uid}/achievements/${def.id}`,
      mode: prev ? 'update' : 'set',
      data: achData,
      updateMask: prev
        ? unlockedAt
          ? ['unlocked', 'currentProgress', 'currentLevel', 'unlockedAt']
          : ['unlocked', 'currentProgress', 'currentLevel']
        : undefined,
      serverTimestamps: ['updatedAt'],
    });
  }

  return { writes, unlockedAchievements };
}

export function buildCourseWithStatus(completedIds: string[], claimedBonusIds: string[]): Course {
  const completedSet = new Set(completedIds);
  const claimedSet = new Set(claimedBonusIds);
  const firstUncompletedId = PLAYABLE_LESSON_ORDER.find((id) => !completedSet.has(id)) ?? null;

  return {
    ...COURSE_CATALOG,
    chapters: COURSE_CATALOG.chapters.map((chapter) => ({
      ...chapter,
      units: chapter.units.map((unit) => ({
        ...unit,
        lessons: unit.lessons.map((lesson) => ({
          ...lesson,
          status: resolveLessonStatus(lesson, completedSet, claimedSet, firstUncompletedId),
        })),
      })),
    })),
  };
}

export function getCompetitionWindow(): Competition {
  const now = new Date();
  return {
    id: COMPETITION_ID,
    seasonLabel: SEASON_LABEL,
    startsAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    endsAt: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000 + 18 * 60 * 60 * 1000).toISOString(),
    status: 'active',
  };
}

export function buildSeedWrites(uid: string): CommitWrite[] {
  const writes: CommitWrite[] = [];
  for (const def of MISSION_DEFINITIONS) {
    writes.push({
      docPath: `users/${uid}/missions/${def.id}`,
      mode: 'set',
      data: {
        missionId: def.id,
        userId: uid,
        progress: 0,
        status: 'not_started',
      },
      serverTimestamps: ['updatedAt'],
    });
  }
  for (const def of ACHIEVEMENT_DEFINITIONS) {
    writes.push({
      docPath: `users/${uid}/achievements/${def.id}`,
      mode: 'set',
      data: {
        achievementId: def.id,
        userId: uid,
        unlocked: false,
        currentProgress: 0,
        currentLevel: 1,
      },
      serverTimestamps: ['updatedAt'],
    });
  }
  return writes;
}

export function resolveLeaderboardIdentity(entry: {
  avatarKey: AvatarKey;
  photoURL?: string;
  showPhotoInRanking?: boolean;
}): {
  avatarKey: AvatarKey;
  photoURL?: string;
  showPhotoInRanking: boolean;
} {
  const showPhoto = entry.showPhotoInRanking === true;
  const avatarKey: AvatarKey = !showPhoto && entry.avatarKey === 'google' ? 'owl' : entry.avatarKey;
  return {
    avatarKey,
    ...(showPhoto && entry.photoURL ? { photoURL: entry.photoURL } : {}),
    showPhotoInRanking: showPhoto,
  };
}

export function buildLeaderboardWrite(
  profile: StoredProfile,
  leagueId: LeagueDivisionId,
  weeklyXp: number,
  totalXp = 0,
  streakDays = 0
): CommitWrite {
  const identity = resolveLeaderboardIdentity(profile);
  const data: Record<string, unknown> = {
    userId: profile.userId,
    displayName: profile.displayName,
    username: profile.username,
    avatarKey: identity.avatarKey,
    showPhotoInRanking: identity.showPhotoInRanking,
    leagueId,
    weeklyXp: Math.max(0, Math.round(weeklyXp)),
    totalXp: Math.max(0, Math.round(totalXp)),
    streakDays: Math.max(0, Math.round(streakDays)),
  };
  if (identity.photoURL) data.photoURL = identity.photoURL;
  return {
    docPath: `leaderboard/${profile.userId}`,
    mode: 'set',
    data,
    serverTimestamps: ['updatedAt'],
  };
}

export function buildActivityWrite(
  uid: string,
  kind: ActivityItem['kind'],
  message: string
): CommitWrite {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 8);
  const activityId = `act_${Date.now()}_${suffix}`;
  return {
    docPath: `users/${uid}/activities/${activityId}`,
    mode: 'set',
    data: {
      activityId,
      userId: uid,
      kind,
      message: message.slice(0, 200),
    },
    serverTimestamps: ['createdAt'],
  };
}

export async function readProgressOrInit(uid: string, idToken: string): Promise<StoredProgress> {
  return serverReadCache.getOrFetch(`user:${uid}:progress`, async () => {
    const existing = await fsGetDoc<StoredProgress>(`users/${uid}/progress/summary`, idToken);
    if (existing) {
      return {
        ...createInitialProgress(uid),
        ...existing,
        userId: uid,
        completedLessonIds: Array.isArray(existing.completedLessonIds) ? existing.completedLessonIds : [],
        claimedBonusIds: Array.isArray(existing.claimedBonusIds) ? existing.claimedBonusIds : [],
        weekDaysCompleted:
          Array.isArray(existing.weekDaysCompleted) && existing.weekDaysCompleted.length === 7
            ? existing.weekDaysCompleted
            : [false, false, false, false, false, false, false],
      };
    }
    const initial = createInitialProgress(uid);
    await fsCommit(
      [
        {
          docPath: `users/${uid}/progress/summary`,
          mode: 'set',
          data: initial as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
      ],
      idToken
    );
    return initial;
  });
}

export interface RawActivityDoc {
  activityId?: string;
  _docId?: string;
  kind?: string;
  message?: string;
  createdAt?: string;
}

export async function readUserActivitiesCached(
  uid: string,
  idToken: string
): Promise<RawActivityDoc[]> {
  return serverReadCache.getOrFetch(`user:${uid}:activities`, () =>
    fsRunQuery<RawActivityDoc>({
      parentPath: `users/${uid}`,
      collectionId: 'activities',
      whereField: 'userId',
      whereValue: uid,
      limit: 50,
      idToken,
    })
  );
}

export async function ensureUserProvisioned(authUser: AuthenticatedUser): Promise<StoredProfile> {
  return serverReadCache.getOrFetch(`user:${authUser.uid}:profile`, async () => {
    const existing = await fsGetDoc<StoredProfile>(`users/${authUser.uid}`, authUser.idToken);
    if (existing) {
      return existing;
    }

    const displayName = safeDisplayName(authUser.displayName, authUser.email);
    const emailPrefix = authUser.email.split('@')[0] ?? authUser.uid.slice(0, 8);
    const photoURL = safePhotoURL(authUser.photoURL);

    let profile: StoredProfile | null = null;
    for (let attempt = 0; attempt <= 21; attempt += 1) {
      const candidate = buildUsernameCandidate(emailPrefix, attempt, authUser.uid);
      const existingReservation = await fsGetDoc<{ userId?: string }>(
        `usernames/${candidate}`,
        authUser.idToken
      );
      if (existingReservation?.userId && existingReservation.userId !== authUser.uid) {
        continue;
      }

      const candidateProfile: StoredProfile = {
        userId: authUser.uid,
        displayName,
        username: candidate,
        email: authUser.email.slice(0, 180),
        ...(photoURL ? { photoURL } : {}),
        avatarKey: photoURL ? 'google' : 'owl',
        joinedAt: new Date().toISOString().slice(0, 10),
        onboardingCompleted: false,
        dailyXpGoal: 50,
        experienceLevel: 'beginner',
        focusTrack: 'fundamentals',
        notificationsEnabled: true,
        soundEnabled: true,
        showPhotoInRanking: false,
      };

      const writes: CommitWrite[] = [];
      if (existingReservation?.userId !== authUser.uid) {
        writes.push({
          docPath: `usernames/${candidate}`,
          mode: 'set',
          data: {
            username: candidate,
            userId: authUser.uid,
          },
          serverTimestamps: ['updatedAt'],
        });
      }
      writes.push({
        docPath: `users/${authUser.uid}`,
        mode: 'set',
        data: candidateProfile as unknown as Record<string, unknown>,
        serverTimestamps: ['createdAt', 'updatedAt'],
      });

      try {
        // Create /users/{uid} and /usernames/{candidate} atomically so getAfter rules pass.
        await fsCommit(writes, authUser.idToken);
        profile = candidateProfile;
        break;
      } catch (error) {
        const status = (error as { status?: number })?.status;
        if ((status === 403 || status === 409) && attempt < 21) {
          continue;
        }
        throw error;
      }
    }

    if (!profile) {
      throw new Error('Não foi possível reservar um nome de utilizador único.');
    }

    const initialProgress = createInitialProgress(authUser.uid);
    await fsCommit(
      [
        {
          docPath: `users/${authUser.uid}/progress/summary`,
          mode: 'set',
          data: initialProgress as unknown as Record<string, unknown>,
          serverTimestamps: ['updatedAt'],
        },
        ...buildSeedWrites(authUser.uid),
        buildLeaderboardWrite(profile, initialProgress.leagueId, 0, 0, 0),
        buildActivityWrite(authUser.uid, 'level', 'Conta criada com Google! Bem-vindo ao Prolingo.'),
      ],
      authUser.idToken
    );
    serverReadCache.set(`user:${authUser.uid}:progress`, initialProgress);
    invalidateLeaderboardCache();

    return profile;
  });
}

async function readOrderedLeaderboardEntries(
  sortBy: RankingMetric,
  idToken: string
): Promise<StoredLeaderboardEntry[]> {
  const orderByField = sortBy === 'streak' ? 'streakDays' : 'totalXp';
  return serverReadCache.getOrFetch(`leaderboard:raw:${sortBy}`, async () => {
    try {
      const ordered = await fsRunQuery<StoredLeaderboardEntry>({
        collectionId: 'leaderboard',
        orderByField,
        orderByDirection: 'DESCENDING',
        limit: 100,
        idToken,
      });
      if (ordered.length > 0) {
        return ordered;
      }
    } catch {
      // Fallback safely to bounded collection listing if a custom index state requires it.
    }
    return fsListCollection<StoredLeaderboardEntry>('leaderboard', idToken, 100);
  });
}

export async function isUsernameTakenInLeaderboard(
  username: string,
  currentUid: string,
  idToken: string
): Promise<boolean> {
  const clean = sanitizeUsername(username);
  const entries = await readOrderedLeaderboardEntries('xp', idToken);
  return entries.some(
    (entry) =>
      entry.userId !== currentUid &&
      sanitizeUsername(entry.username ?? '') === clean
  );
}

export async function getGlobalLeaderboard(
  profile: StoredProfile,
  progress: StoredProgress,
  sortBy: RankingMetric,
  idToken: string
): Promise<GlobalLeaderboardResponse> {
  const rawEntries = await readOrderedLeaderboardEntries(sortBy, idToken);
  const existingMine = rawEntries.find((e) => e.userId === profile.userId);
  const expectedMine = resolveLeaderboardIdentity(profile);
  const needsSync =
    !existingMine ||
    existingMine.totalXp !== progress.totalXp ||
    existingMine.streakDays !== progress.streakDays ||
    existingMine.weeklyXp !== progress.weeklyXp ||
    existingMine.displayName !== profile.displayName ||
    existingMine.username !== profile.username ||
    existingMine.avatarKey !== expectedMine.avatarKey ||
    Boolean(existingMine.showPhotoInRanking) !== expectedMine.showPhotoInRanking ||
    (existingMine.photoURL ?? '') !== (expectedMine.photoURL ?? '');

  if (needsSync) {
    await fsCommit(
      [
        buildLeaderboardWrite(
          profile,
          progress.leagueId,
          progress.weeklyXp,
          progress.totalXp,
          progress.streakDays
        ),
      ],
      idToken
    );
    invalidateLeaderboardCache();
  }

  const mergedEntries: StoredLeaderboardEntry[] = [
    ...rawEntries.filter((e) => e.userId && e.userId !== profile.userId),
    {
      userId: profile.userId,
      displayName: profile.displayName,
      username: profile.username,
      avatarKey: expectedMine.avatarKey,
      ...(expectedMine.photoURL ? { photoURL: expectedMine.photoURL } : {}),
      showPhotoInRanking: expectedMine.showPhotoInRanking,
      leagueId: progress.leagueId,
      weeklyXp: progress.weeklyXp,
      totalXp: progress.totalXp,
      streakDays: progress.streakDays,
      updatedAt: new Date().toISOString(),
    },
  ];

  return buildRankedLeaderboard(mergedEntries, profile.userId, sortBy);
}

export async function buildCompetitionGroup(
  profile: StoredProfile,
  progress: StoredProgress,
  idToken: string
): Promise<CompetitionGroup> {
  const leagueId = progress.leagueId;
  const _league = getLeagueById(leagueId);
  void _league;
  const competition = getCompetitionWindow();

  const realEntries = await readOrderedLeaderboardEntries('xp', idToken);

  const participantMap = new Map<string, CompetitionParticipant>();
  for (const entry of realEntries) {
    const identity = resolveLeaderboardIdentity(entry);
    participantMap.set(entry.userId, {
      userId: entry.userId,
      displayName: entry.displayName,
      username: entry.username.startsWith('@') ? entry.username : `@${entry.username}`,
      avatarKey: identity.avatarKey,
      ...(identity.photoURL ? { photoURL: identity.photoURL } : {}),
      weeklyXp: entry.totalXp ?? entry.weeklyXp ?? 0,
      position: 1,
      previousPosition: 0,
      movement: 'same',
      zone: 'safe',
      lastActiveAt: entry.updatedAt ?? new Date().toISOString(),
      joinedGroupAt: '2025-01-01T10:00:00.000Z',
      isCurrentUser: entry.userId === profile.userId,
    });
  }

  if (!participantMap.has(profile.userId)) {
    const myIdentity = resolveLeaderboardIdentity(profile);
    participantMap.set(profile.userId, {
      userId: profile.userId,
      displayName: profile.displayName,
      username: profile.username.startsWith('@') ? profile.username : `@${profile.username}`,
      avatarKey: myIdentity.avatarKey,
      ...(myIdentity.photoURL ? { photoURL: myIdentity.photoURL } : {}),
      weeklyXp: progress.totalXp,
      position: 1,
      previousPosition: 0,
      movement: 'same',
      zone: 'safe',
      lastActiveAt: new Date().toISOString(),
      joinedGroupAt: '2025-01-01T10:00:00.000Z',
      isCurrentUser: true,
    });
  }

  return {
    id: 'grp-global',
    competitionId: competition.id,
    leagueId,
    participants: rankParticipants(Array.from(participantMap.values()), leagueId),
    isNewGroup: false,
  };
}
