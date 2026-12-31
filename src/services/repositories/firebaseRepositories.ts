import { signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  githubProvider,
  googleProvider,
  handleFirestoreError,
  microsoftProvider,
} from '@/src/services/firebase';
import {
  getLeagueById,
  rankParticipants,
  resolveWeeklyCompetition,
} from '@/src/engine/competitionEngine';
import { calculateLevelFromXp } from '@/src/engine/levelEngine';
import {
  computeStreakOnLessonComplete,
  computeStreakSnapshot,
} from '@/src/engine/streakEngine';
import { CoalescedTtlCache } from '@/src/lib/perf/readCache';
import { buildRankedLeaderboard, type RawLeaderboardRow } from '@/src/lib/perf/leaderboardSort';
import {
  USERNAME_PATTERN,
  UsernameTakenError,
  buildUsernameCandidate,
  sanitizeUsername,
} from '@/src/lib/username';
import {
  ACHIEVEMENT_DEFINITIONS,
  COURSE_CATALOG,
  MISSION_DEFINITIONS,
  PLAYABLE_LESSON_ORDER,
  getLessonWithStatusById,
  resolveLessonStatus,
} from './courseCatalog';
import { buildFirebaseSession, type FederatedProvider } from './firebaseSession';
import { createFirebaseEditorRepository } from './firebaseEditorRepo';
import type {
  ActivityItem,
  AuthSession,
  AvatarKey,
  Competition,
  CompetitionGroup,
  CompetitionParticipant,
  Course,
  GlobalLeaderboardEntry,
  LeagueDivisionId,
  Lesson,
  LessonAnswerRecord,
  LessonStatus,
  MasterySkill,
  MissionStatus,
  OnboardingPreferences,
  RankingMetric,
  UpdateProfilePayload,
  User,
  UserAchievement,
  UserMission,
  UserStats,
} from '@/src/types/domain';
import type { AppRepositories } from './interfaces';

const SEASON_LABEL = 'Temporada 12 · Inverno';
const COMPETITION_ID = 'comp-s12-w4';

const fbReadCache = new CoalescedTtlCache({
  defaultTtlMs: 12_000,
  maxEntries: 250,
});

function invalidateFbUserCache(uid: string): void {
  fbReadCache.invalidatePrefix(`fb:${uid}:`);
}

function invalidateFbLeaderboardCache(): void {
  fbReadCache.invalidatePrefix('fb:leaderboard:');
}

export { buildFirebaseSession, type FederatedProvider };

interface StoredProgress {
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

interface StoredProfile {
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface StoredMission {
  missionId: string;
  userId: string;
  progress: number;
  status: MissionStatus;
  claimedAt?: string;
}

interface StoredAchievement {
  achievementId: string;
  userId: string;
  unlocked: boolean;
  currentProgress: number;
  currentLevel: number;
  unlockedAt?: string;
}

interface StoredLeaderboardEntry {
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
  updatedAt?: unknown;
}

const DEFAULT_MASTERY_SKILLS: MasterySkill[] = [
  { id: 'sk-fatos', label: 'Fatos & Consultas', percent: 0 },
  { id: 'sk-unificacao', label: 'Unificação', percent: 0 },
  { id: 'sk-regras', label: 'Regras Compostas', percent: 0 },
  { id: 'sk-listas', label: 'Listas & Recursão', percent: 0 },
  { id: 'sk-aritmetica', label: 'Aritmética (is/2)', percent: 0 },
  { id: 'sk-corte', label: 'Corte (!) & Negação', percent: 0 },
];

let previewEmptyGroup = false;

function requireUid(): string {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Inicia sessão com o Google para continuar.');
  }
  return user.uid;
}

const claimedUsernamesCache = new Set<string>();

async function ensureUsernameClaimed(uid: string, username: string): Promise<void> {
  const clean = sanitizeUsername(username);
  const key = `${uid}:${clean}`;
  if (claimedUsernamesCache.has(key)) return;
  try {
    const ref = doc(db, 'usernames', clean);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        username: clean,
        userId: uid,
        updatedAt: serverTimestamp(),
      });
    }
    claimedUsernamesCache.add(key);
  } catch {
    // Non-fatal background reservation backfill for pre-existing profiles
  }
}

function safeDisplayName(raw: string | null | undefined, email: string | null | undefined): string {
  const candidate = (raw ?? email?.split('@')[0] ?? 'Estudante Prolog').trim();
  return candidate.length >= 1 ? candidate.slice(0, 80) : 'Estudante Prolog';
}

function safePhotoURL(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 600) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? trimmed : undefined;
  } catch {
    return undefined;
  }
}

function generateActivityId(): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Date.now().toString(36);
  return `act_${Date.now()}_${randomPart}`;
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function formatRelativePt(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - Date.parse(isoDate));
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

function extractLessonTimestampsFromDocs(
  docs: Array<{ data: () => Record<string, unknown> }>
): string[] {
  const result: string[] = [];
  for (const d of docs) {
    const raw = d.data();
    if (raw.kind === 'lesson' && raw.createdAt !== undefined) {
      result.push(toIsoString(raw.createdAt));
    }
  }
  return result;
}

function createInitialProgress(userId: string): StoredProgress {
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

function storedProfileToUser(data: StoredProfile): User {
  return {
    id: data.userId,
    displayName: data.displayName,
    username: `@${data.username}`,
    email: data.email,
    ...(data.photoURL ? { photoURL: data.photoURL } : {}),
    avatarKey: data.avatarKey,
    joinedAt: data.joinedAt,
    onboardingCompleted: data.onboardingCompleted,
    dailyXpGoal: data.dailyXpGoal,
    experienceLevel: data.experienceLevel,
    focusTrack: data.focusTrack,
    notificationsEnabled: data.notificationsEnabled,
    soundEnabled: data.soundEnabled,
    showPhotoInRanking: Boolean(data.showPhotoInRanking),
  };
}

function storedProgressToStats(data: StoredProgress): UserStats {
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

function getMissionProgressSnapshot(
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

function computeMissionStatus(progress: number, target: number, current: MissionStatus): MissionStatus {
  if (current === 'claimed') return 'claimed';
  if (progress >= target) return 'claimable';
  if (progress > 0) return 'in_progress';
  return 'not_started';
}

function computeMasterySkills(completedIds: string[]): MasterySkill[] {
  const set = new Set(completedIds);
  const pct = (ids: string[]) => {
    const done = ids.filter((id) => set.has(id)).length;
    return Math.round((done / ids.length) * 100);
  };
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

function buildCourseWithStatus(completedIds: string[], claimedBonusIds: string[]): Course {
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

function getCompetitionWindow(): Competition {
  const now = new Date();
  const startsAt = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const endsAt = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000 + 18 * 60 * 60 * 1000);
  return {
    id: COMPETITION_ID,
    seasonLabel: SEASON_LABEL,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    status: 'active',
  };
}

async function addActivity(
  uid: string,
  kind: ActivityItem['kind'],
  message: string
): Promise<void> {
  const id = generateActivityId();
  const path = `users/${uid}/activities/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activities', id), {
      activityId: id,
      userId: uid,
      kind,
      message: message.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function readProfile(uid: string): Promise<StoredProfile> {
  return fbReadCache.getOrFetch(`fb:${uid}:profile`, async () => {
    const path = `users/${uid}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) {
        throw new Error('Perfil não encontrado na base de dados.');
      }
      return snap.data() as StoredProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  });
}

async function readProgress(uid: string): Promise<StoredProgress> {
  return fbReadCache.getOrFetch(`fb:${uid}:progress`, async () => {
    const path = `users/${uid}/progress/summary`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'progress', 'summary'));
      if (!snap.exists()) {
        const initial = createInitialProgress(uid);
        await setDoc(doc(db, 'users', uid, 'progress', 'summary'), {
          ...initial,
          updatedAt: serverTimestamp(),
        });
        return initial;
      }
      return snap.data() as StoredProgress;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  });
}

interface CachedActivityDoc {
  id: string;
  kind: ActivityItem['kind'];
  message: string;
  createdIso: string;
}

async function readUserActivityDocs(uid: string): Promise<CachedActivityDoc[]> {
  return fbReadCache.getOrFetch(
    `fb:${uid}:activities`,
    async () => {
      const path = `users/${uid}/activities`;
      try {
        const snap = await getDocs(
          query(collection(db, 'users', uid, 'activities'), where('userId', '==', uid), limit(50))
        );
        const docs: CachedActivityDoc[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: String(raw.activityId ?? d.id),
            kind: raw.kind as ActivityItem['kind'],
            message: String(raw.message ?? ''),
            createdIso: toIsoString(raw.createdAt),
          };
        });
        docs.sort((a, b) => Date.parse(b.createdIso) - Date.parse(a.createdIso));
        return docs;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    },
    10_000
  );
}

async function readOrderedLeaderboardEntries(
  sortBy: RankingMetric
): Promise<StoredLeaderboardEntry[]> {
  return fbReadCache.getOrFetch(
    `fb:leaderboard:${sortBy}`,
    async () => {
      const orderField = sortBy === 'streak' ? 'streakDays' : 'totalXp';
      try {
        const snap = await getDocs(
          query(collection(db, 'leaderboard'), orderBy(orderField, 'desc'), limit(100))
        );
        if (snap.docs.length > 0) {
          return snap.docs.map((d) => d.data() as StoredLeaderboardEntry);
        }
      } catch {
        // Fallback when older documents omit the ordered field or index isn't populated
      }
      try {
        const snap = await getDocs(query(collection(db, 'leaderboard'), limit(100)));
        return snap.docs.map((d) => d.data() as StoredLeaderboardEntry);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'leaderboard');
      }
    },
    12_000
  );
}

function resolveLeaderboardIdentity(entry: {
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

async function syncLeaderboardEntry(
  profile: StoredProfile,
  leagueId: LeagueDivisionId,
  weeklyXp: number,
  totalXp = 0,
  streakDays = 0
): Promise<void> {
  const path = `leaderboard/${profile.userId}`;
  const identity = resolveLeaderboardIdentity(profile);
  const payload: Record<string, unknown> = {
    userId: profile.userId,
    displayName: profile.displayName,
    username: profile.username,
    avatarKey: identity.avatarKey,
    showPhotoInRanking: identity.showPhotoInRanking,
    leagueId,
    weeklyXp: Math.max(0, Math.round(weeklyXp)),
    totalXp: Math.max(0, Math.round(totalXp)),
    streakDays: Math.max(0, Math.round(streakDays)),
    updatedAt: serverTimestamp(),
  };
  if (identity.photoURL) {
    payload.photoURL = identity.photoURL;
  }
  try {
    await setDoc(doc(db, 'leaderboard', profile.userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function seedMissionsAndAchievements(uid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const def of MISSION_DEFINITIONS) {
      batch.set(doc(db, 'users', uid, 'missions', def.id), {
        missionId: def.id,
        userId: uid,
        progress: 0,
        status: 'not_started',
        updatedAt: serverTimestamp(),
      });
    }
    for (const def of ACHIEVEMENT_DEFINITIONS) {
      batch.set(doc(db, 'users', uid, 'achievements', def.id), {
        achievementId: def.id,
        userId: uid,
        unlocked: false,
        currentProgress: 0,
        currentLevel: 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/missions`);
  }
}

async function ensureUserDocuments(fbUser: FirebaseUser): Promise<User> {
  const uid = fbUser.uid;
  const profileRef = doc(db, 'users', uid);

  let profileSnap;
  try {
    profileSnap = await getDoc(profileRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  let profile: StoredProfile;

  if (!profileSnap.exists()) {
    const displayName = safeDisplayName(fbUser.displayName, fbUser.email);
    const emailPrefix = fbUser.email?.split('@')[0] ?? fbUser.uid.slice(0, 8);
    const photoURL = safePhotoURL(fbUser.photoURL);
    const email = (fbUser.email ?? `${uid}@prolingo.local`).slice(0, 180);

    // Reserve a unique username atomically alongside /users/{uid}.
    // If the base handle is already taken, automatically suffix (_2, _3, ...).
    let createdProfile: StoredProfile | null = null;
    for (let attempt = 0; attempt <= 21; attempt += 1) {
      const candidate = buildUsernameCandidate(emailPrefix, attempt, uid);
      const usernameRef = doc(db, 'usernames', candidate);

      let existingOwner: string | null = null;
      try {
        const resSnap = await getDoc(usernameRef);
        if (resSnap.exists()) {
          existingOwner = String((resSnap.data() as { userId?: string }).userId ?? '');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `usernames/${candidate}`);
      }

      if (existingOwner && existingOwner !== uid) {
        continue;
      }

      const candidateProfile: StoredProfile = {
        userId: uid,
        displayName,
        username: candidate,
        email,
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

      const batch = writeBatch(db);
      if (existingOwner !== uid) {
        batch.set(usernameRef, {
          username: candidate,
          userId: uid,
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(profileRef, {
        ...candidateProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        claimedUsernamesCache.add(`${uid}:${candidate}`);
        createdProfile = candidateProfile;
        break;
      } catch (error) {
        const code = (error as { code?: string })?.code ?? '';
        if (code === 'permission-denied' && attempt < 21) {
          continue;
        }
        handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
      }
    }

    if (!createdProfile) {
      throw new Error('Não foi possível reservar um nome de utilizador único.');
    }

    profile = createdProfile;

    const initialProgress = createInitialProgress(uid);
    try {
      await setDoc(doc(db, 'users', uid, 'progress', 'summary'), {
        ...initialProgress,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}/progress/summary`);
    }

    await seedMissionsAndAchievements(uid);
    await syncLeaderboardEntry(profile, initialProgress.leagueId, 0, 0, 0);
    await addActivity(uid, 'level', 'Conta criada com Google! Bem-vindo ao Prolingo.');
  } else {
    profile = profileSnap.data() as StoredProfile;
    void ensureUsernameClaimed(uid, profile.username);
    // Ensure progress/summary exists if account was partially initialized earlier
    await readProgress(uid);
  }

  return storedProfileToUser(profile);
}

export function createFirebaseRepositories(): AppRepositories {
  return {
    auth: {
      async getSession() {
        const current = auth.currentUser;
        if (!current) return null;
        return buildFirebaseSession(current);
      },

      async login() {
        throw new Error(
          'Início de sessão por email não está ativo. Usa Google, GitHub ou Microsoft.'
        );
      },

      async loginWithProvider(provider) {
        if (provider === 'apple') {
          throw new Error('O início de sessão com a Apple está indisponível neste momento.');
        }

        const authProvider =
          provider === 'github'
            ? githubProvider
            : provider === 'microsoft'
              ? microsoftProvider
              : googleProvider;

        const result = await signInWithPopup(auth, authProvider);
        const user = await ensureUserDocuments(result.user);
        return {
          session: buildFirebaseSession(result.user, provider),
          user,
        };
      },

      async register() {
        throw new Error(
          'Cria a tua conta rapidamente usando Google, GitHub ou Microsoft.'
        );
      },

      async logout() {
        fbReadCache.clear();
        await signOut(auth);
      },
    },

    user: {
      async getProfile() {
        const uid = requireUid();
        const profile = await readProfile(uid);
        void ensureUsernameClaimed(uid, profile.username);
        return storedProfileToUser(profile);
      },

      async getStats() {
        const uid = requireUid();
        const [progress, activityDocs] = await Promise.all([
          readProgress(uid),
          readUserActivityDocs(uid),
        ]);
        const lessonTimestamps = activityDocs
          .filter((a) => a.kind === 'lesson')
          .map((a) => a.createdIso);
        const streak = computeStreakSnapshot({
          lessonTimestamps,
          storedStreakDays: progress.streakDays,
          storedLongestStreakDays: progress.longestStreakDays,
        });
        return storedProgressToStats({
          ...progress,
          streakDays: streak.effectiveStreakDays,
          longestStreakDays: streak.longestStreakDays,
          weekDaysCompleted: streak.weekDaysCompleted,
        });
      },

      async getRecentActivity() {
        const uid = requireUid();
        const docs = await readUserActivityDocs(uid);
        return docs.slice(0, 12).map((d) => ({
          id: d.id,
          kind: d.kind,
          message: d.message,
          createdAt: d.createdIso,
          timestampLabel: formatRelativePt(d.createdIso),
        }));
      },

      async checkUsernameAvailability(username: string) {
        const uid = requireUid();
        const clean = username.trim().toLowerCase().replace(/^@+/, '');
        if (!USERNAME_PATTERN.test(clean)) {
          return { username: clean, available: false, isCurrent: false, reason: 'invalid' as const };
        }
        const existing = await readProfile(uid);
        if (clean === sanitizeUsername(existing.username)) {
          return { username: clean, available: true, isCurrent: true };
        }
        const [resSnap, lbEntries] = await Promise.all([
          getDoc(doc(db, 'usernames', clean)),
          readOrderedLeaderboardEntries('xp'),
        ]);
        const reservedByOther =
          resSnap.exists() &&
          String((resSnap.data() as { userId?: string }).userId ?? '') !== uid;
        const takenInLb = lbEntries.some(
          (entry) =>
            entry.userId !== uid &&
            sanitizeUsername(entry.username ?? '') === clean
        );
        if (reservedByOther || takenInLb) {
          return { username: clean, available: false, isCurrent: false, reason: 'taken' as const };
        }
        return { username: clean, available: true, isCurrent: false };
      },

      async updateProfile(payload: UpdateProfilePayload) {
        const uid = requireUid();
        const [existing, progress] = await Promise.all([readProfile(uid), readProgress(uid)]);

        const updates: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        const merged: StoredProfile = { ...existing };

        if (payload.displayName !== undefined) {
          const clean = payload.displayName.trim().slice(0, 80);
          if (clean.length >= 1) {
            updates.displayName = clean;
            merged.displayName = clean;
          }
        }
        if (payload.username !== undefined) {
          if (!/^@?[a-zA-Z0-9_]{3,30}$/.test(payload.username.trim())) {
            throw new Error('Nome de utilizador inválido.');
          }
          const clean = sanitizeUsername(payload.username);
          updates.username = clean;
          merged.username = clean;
        }
        if (payload.avatarKey !== undefined) {
          updates.avatarKey = payload.avatarKey;
          merged.avatarKey = payload.avatarKey;
        }
        if (payload.photoURL !== undefined) {
          const safe = safePhotoURL(payload.photoURL);
          if (!safe) {
            throw new Error('URL da foto de perfil inválido. Usa um endereço HTTPS.');
          }
          updates.photoURL = safe;
          merged.photoURL = safe;
        }
        if (payload.dailyXpGoal !== undefined) {
          const goal = Math.min(500, Math.max(10, Math.round(payload.dailyXpGoal)));
          updates.dailyXpGoal = goal;
          merged.dailyXpGoal = goal;
        }
        if (payload.notificationsEnabled !== undefined) {
          updates.notificationsEnabled = payload.notificationsEnabled;
          merged.notificationsEnabled = payload.notificationsEnabled;
        }
        if (payload.soundEnabled !== undefined) {
          updates.soundEnabled = payload.soundEnabled;
          merged.soundEnabled = payload.soundEnabled;
        }
        if (payload.showPhotoInRanking !== undefined) {
          updates.showPhotoInRanking = payload.showPhotoInRanking;
          merged.showPhotoInRanking = payload.showPhotoInRanking;
        }

        if (Object.keys(updates).length <= 1) {
          throw new Error('Nenhum campo válido para atualizar.');
        }

        const path = `users/${uid}`;
        const isChangingUsername =
          merged.username !== existing.username && payload.username !== undefined;

        if (isChangingUsername) {
          const nextUsername = merged.username;
          const oldUsername = sanitizeUsername(existing.username);
          const lbEntries = await readOrderedLeaderboardEntries('xp');
          const takenInLb = lbEntries.some(
            (entry) =>
              entry.userId !== uid &&
              sanitizeUsername(entry.username ?? '') === nextUsername
          );
          if (takenInLb) {
            throw new UsernameTakenError();
          }
          try {
            await runTransaction(db, async (tx) => {
              const nextRef = doc(db, 'usernames', nextUsername);
              const oldRef = doc(db, 'usernames', oldUsername);
              const userRef = doc(db, 'users', uid);

              const [nextSnap, oldSnap] = await Promise.all([
                tx.get(nextRef),
                oldUsername !== nextUsername ? tx.get(oldRef) : Promise.resolve(null),
              ]);

              if (nextSnap.exists()) {
                const owner = String((nextSnap.data() as { userId?: string }).userId ?? '');
                if (owner && owner !== uid) {
                  throw new UsernameTakenError();
                }
              } else {
                tx.set(nextRef, {
                  username: nextUsername,
                  userId: uid,
                  updatedAt: serverTimestamp(),
                });
              }

              if (
                oldSnap &&
                oldSnap.exists() &&
                String((oldSnap.data() as { userId?: string }).userId ?? '') === uid
              ) {
                tx.delete(oldRef);
              }

              tx.update(userRef, updates);
            });
            claimedUsernamesCache.delete(`${uid}:${oldUsername}`);
            claimedUsernamesCache.add(`${uid}:${nextUsername}`);
          } catch (error) {
            if (error instanceof UsernameTakenError) {
              throw error;
            }
            const code = (error as { code?: string })?.code ?? '';
            if (code === 'permission-denied') {
              throw new UsernameTakenError();
            }
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
        } else {
          try {
            await updateDoc(doc(db, 'users', uid), updates);
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, path);
          }
        }

        if (
          payload.displayName !== undefined ||
          payload.username !== undefined ||
          payload.avatarKey !== undefined ||
          payload.photoURL !== undefined ||
          payload.showPhotoInRanking !== undefined
        ) {
          await syncLeaderboardEntry(
            merged,
            progress.leagueId,
            progress.weeklyXp,
            progress.totalXp,
            progress.streakDays
          );
          invalidateFbLeaderboardCache();
        }

        invalidateFbUserCache(uid);
        return storedProfileToUser(merged);
      },

      async completeOnboarding(preferences: OnboardingPreferences) {
        const uid = requireUid();
        const existing = await readProfile(uid);
        const goal = Math.min(500, Math.max(10, Math.round(preferences.dailyXpGoal)));

        const path = `users/${uid}`;
        try {
          await updateDoc(doc(db, 'users', uid), {
            onboardingCompleted: true,
            dailyXpGoal: goal,
            experienceLevel: preferences.experienceLevel,
            focusTrack: preferences.focusTrack,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }

        await addActivity(uid, 'level', `Meta diária configurada para ${goal} XP.`);
        invalidateFbUserCache(uid);

        return storedProfileToUser({
          ...existing,
          onboardingCompleted: true,
          dailyXpGoal: goal,
          experienceLevel: preferences.experienceLevel,
          focusTrack: preferences.focusTrack,
        });
      },

      async resetDemoData() {
        const uid = requireUid();
        const [profile, missionsSnap, achSnap, actSnap] = await Promise.all([
          readProfile(uid),
          getDocs(query(collection(db, 'users', uid, 'missions'), where('userId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'users', uid, 'achievements'), where('userId', '==', uid), limit(50))),
          getDocs(query(collection(db, 'users', uid, 'activities'), where('userId', '==', uid), limit(50))),
        ]);
        const freshProgress = createInitialProgress(uid);

        try {
          const deleteBatch = writeBatch(db);
          for (const snap of [missionsSnap, achSnap, actSnap]) {
            for (const d of snap.docs) {
              deleteBatch.delete(d.ref);
            }
          }
          deleteBatch.set(doc(db, 'users', uid, 'progress', 'summary'), {
            ...freshProgress,
            updatedAt: serverTimestamp(),
          });
          await deleteBatch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
        }

        await seedMissionsAndAchievements(uid);
        await syncLeaderboardEntry(profile, freshProgress.leagueId, 0, 0, 0);
        await addActivity(uid, 'level', 'Progresso reiniciado para o Nível 1.');
        invalidateFbUserCache(uid);
        invalidateFbLeaderboardCache();
      },
    },

    learning: {
      async getCourse() {
        const uid = requireUid();
        const progress = await readProgress(uid);
        return buildCourseWithStatus(
          progress.completedLessonIds ?? [],
          progress.claimedBonusIds ?? []
        );
      },

      async getLessonById(lessonId: string): Promise<Lesson | null> {
        const uid = requireUid();
        const progress = await readProgress(uid);
        return getLessonWithStatusById(
          lessonId,
          progress.completedLessonIds ?? [],
          progress.claimedBonusIds ?? []
        );
      },

      async submitLessonAttempt({ lessonId, answers, durationSeconds }) {
        const uid = requireUid();
        const [profile, progress, missionsSnap, achSnap, activityDocs] = await Promise.all([
          readProfile(uid),
          readProgress(uid),
          getDocs(
            query(collection(db, 'users', uid, 'missions'), where('userId', '==', uid), limit(30))
          ),
          getDocs(
            query(collection(db, 'users', uid, 'achievements'), where('userId', '==', uid), limit(30))
          ),
          readUserActivityDocs(uid),
        ]);

        const lesson = getLessonWithStatusById(
          lessonId,
          progress.completedLessonIds,
          progress.claimedBonusIds
        );
        if (!lesson || lesson.kind === 'special') {
          throw new Error('Lição não encontrada.');
        }

        const validQuestionIds = new Set(lesson.questions.map((q) => q.id));
        const seenQuestionIds = new Set<string>();
        if (answers.length === 0 || answers.length > validQuestionIds.size) {
          throw new Error('Respostas submetidas inválidas.');
        }
        for (const ans of answers) {
          if (!validQuestionIds.has(ans.questionId) || seenQuestionIds.has(ans.questionId)) {
            throw new Error('Respostas submetidas inválidas.');
          }
          seenQuestionIds.add(ans.questionId);
        }

        const correctCount = answers.filter((a: LessonAnswerRecord) => a.isCorrect).length;
        const wrongCount = answers.filter((a: LessonAnswerRecord) => !a.isCorrect).length;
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
          : [...progress.completedLessonIds, lessonId].slice(0, 50);

        const streakUpdate = computeStreakOnLessonComplete({
          lessonTimestamps: activityDocs
            .filter((a) => a.kind === 'lesson')
            .map((a) => a.createdIso),
          storedStreakDays: progress.streakDays,
          storedLongestStreakDays: progress.longestStreakDays,
        });

        const nextProgress: StoredProgress = {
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
          learningMinutes: progress.learningMinutes + Math.max(1, Math.round(durationSeconds / 60)),
          // Keep hearts fields unchanged for Firestore security rule compatibility.
          hearts: progress.hearts,
          maxHearts: progress.maxHearts,
          questionsCorrectTotal: progress.questionsCorrectTotal + correctCount,
          completedLessonIds: updatedCompletedIds,
          weekDaysCompleted: streakUpdate.weekDaysCompleted,
          masterySkills: computeMasterySkills(updatedCompletedIds),
        };

        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'progress', 'summary'), {
          ...nextProgress,
          updatedAt: serverTimestamp(),
        });

        const lbIdentity = resolveLeaderboardIdentity(profile);
        const lbPayload: Record<string, unknown> = {
          userId: profile.userId,
          displayName: profile.displayName,
          username: profile.username,
          avatarKey: lbIdentity.avatarKey,
          showPhotoInRanking: lbIdentity.showPhotoInRanking,
          leagueId: nextProgress.leagueId,
          weeklyXp: Math.max(0, Math.round(nextProgress.weeklyXp)),
          totalXp: Math.max(0, Math.round(nextProgress.totalXp)),
          streakDays: Math.max(0, Math.round(nextProgress.streakDays)),
          updatedAt: serverTimestamp(),
        };
        if (lbIdentity.photoURL) lbPayload.photoURL = lbIdentity.photoURL;
        batch.set(doc(db, 'leaderboard', profile.userId), lbPayload);

        // Missions (skip claimed; write only changed docs)
        const existingMissions = new Map<string, StoredMission>();
        for (const d of missionsSnap.docs) {
          existingMissions.set(d.id, d.data() as StoredMission);
        }
        for (const def of MISSION_DEFINITIONS) {
          const current = existingMissions.get(def.id);
          if (current?.status === 'claimed') continue;

          const newVal = Math.min(
            def.target,
            Math.max(current?.progress ?? 0, getMissionProgressSnapshot(def.id, nextProgress, current?.progress ?? 0))
          );
          const newStatus = computeMissionStatus(newVal, def.target, current?.status ?? 'not_started');

          if (!current || current.progress !== newVal || current.status !== newStatus) {
            if (current) {
              batch.update(doc(db, 'users', uid, 'missions', def.id), {
                progress: newVal,
                status: newStatus,
                updatedAt: serverTimestamp(),
              });
            } else {
              batch.set(doc(db, 'users', uid, 'missions', def.id), {
                missionId: def.id,
                userId: uid,
                progress: newVal,
                status: newStatus,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        // Achievements (write only changed docs)
        const unlockedAchievements: string[] = [];
        const completedSet = new Set(updatedCompletedIds);
        const existingAch = new Map<string, StoredAchievement>();
        for (const d of achSnap.docs) {
          existingAch.set(d.id, d.data() as StoredAchievement);
        }

        for (const def of ACHIEVEMENT_DEFINITIONS) {
          const prev = existingAch.get(def.id);
          let value = prev?.currentProgress ?? 0;

          switch (def.id) {
            case 'ach-primeiro-passo':
            case 'ach-aprendiz-dedicado':
              value = Math.min(def.target, updatedCompletedIds.length);
              break;
            case 'ach-7-dias':
              value = Math.min(def.target, nextProgress.streakDays);
              break;
            case 'ach-mestre-unificacao':
              value = Math.min(def.target, nextProgress.questionsCorrectTotal);
              break;
            case 'ach-1000-xp':
              value = Math.min(def.target, nextProgress.totalXp);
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

          if (isUnlocked && !prev?.unlocked) {
            unlockedAchievements.push(def.title);
          }

          const changed =
            !prev ||
            prev.unlocked !== isUnlocked ||
            prev.currentProgress !== value ||
            prev.currentLevel !== currentLevel;

          if (!changed) continue;

          const payload: Record<string, unknown> = {
            achievementId: def.id,
            userId: uid,
            unlocked: isUnlocked,
            currentProgress: value,
            currentLevel,
            updatedAt: serverTimestamp(),
          };
          const unlockedAt = prev?.unlockedAt ?? (isUnlocked ? new Date().toISOString() : undefined);
          if (unlockedAt) payload.unlockedAt = unlockedAt;

          if (prev) {
            batch.update(doc(db, 'users', uid, 'achievements', def.id), payload);
          } else {
            batch.set(doc(db, 'users', uid, 'achievements', def.id), payload);
          }
        }

        const lessonActId = generateActivityId();
        batch.set(doc(db, 'users', uid, 'activities', lessonActId), {
          activityId: lessonActId,
          userId: uid,
          kind: 'lesson',
          message: `Concluíste "${lesson.title}" (+${xpEarned} XP).`.slice(0, 200),
          createdAt: serverTimestamp(),
        });

        if (leveledUp) {
          const lvlActId = `${generateActivityId()}_lvl`;
          batch.set(doc(db, 'users', uid, 'activities', lvlActId), {
            activityId: lvlActId,
            userId: uid,
            kind: 'level',
            message: `Subiste para o Nível ${newLevel}!`,
            createdAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/summary`);
        }

        invalidateFbUserCache(uid);
        invalidateFbLeaderboardCache();

        const nowIso = new Date().toISOString();
        return {
          attempt: {
            id: `att_${Date.now()}`,
            userId: uid,
            lessonId,
            startedAt: new Date(Date.now() - durationSeconds * 1000).toISOString(),
            completedAt: nowIso,
            correctCount,
            totalQuestions,
            earnedXp: xpEarned,
            durationSeconds,
            answers,
          },
          stats: storedProgressToStats(nextProgress),
          xpEarned,
          leveledUp,
          streakIncreased: streakUpdate.streakIncreased,
          unlockedAchievements,
        };
      },

      async claimBonusNode(lessonId: string) {
        if (lessonId !== 'l-estrela-1' && lessonId !== 'l-estrela-2') {
          throw new Error('Desafio estrela não encontrado.');
        }
        const uid = requireUid();
        const [profile, progress] = await Promise.all([readProfile(uid), readProgress(uid)]);

        if (progress.claimedBonusIds.includes(lessonId)) {
          return { xpEarned: 0, stats: storedProgressToStats(progress) };
        }
        if (lessonId === 'l-estrela-1' && !progress.completedLessonIds.includes('l-consultas')) {
          throw new Error('Conclui primeiro o Nível 2 para desbloquear este desafio estrela.');
        }
        if (
          lessonId === 'l-estrela-2' &&
          !progress.completedLessonIds.includes('l-chefe-backtracking')
        ) {
          throw new Error('Derrota primeiro o Chefe de Backtracking para desbloquear este desafio estrela.');
        }

        const xpEarned = lessonId === 'l-estrela-2' ? 50 : 40;
        const newTotalXp = progress.totalXp + xpEarned;
        const nextProgress: StoredProgress = {
          ...progress,
          level: calculateLevelFromXp(newTotalXp),
          totalXp: newTotalXp,
          weeklyXp: progress.weeklyXp + xpEarned,
          todayXp: progress.todayXp + xpEarned,
          sessionXp: progress.sessionXp + xpEarned,
          claimedBonusIds: [...progress.claimedBonusIds, lessonId].slice(0, 20),
        };

        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'progress', 'summary'), {
          ...nextProgress,
          updatedAt: serverTimestamp(),
        });
        const lbIdentity = resolveLeaderboardIdentity(profile);
        const lbPayload: Record<string, unknown> = {
          userId: profile.userId,
          displayName: profile.displayName,
          username: profile.username,
          avatarKey: lbIdentity.avatarKey,
          showPhotoInRanking: lbIdentity.showPhotoInRanking,
          leagueId: nextProgress.leagueId,
          weeklyXp: Math.max(0, Math.round(nextProgress.weeklyXp)),
          totalXp: Math.max(0, Math.round(nextProgress.totalXp)),
          streakDays: Math.max(0, Math.round(nextProgress.streakDays)),
          updatedAt: serverTimestamp(),
        };
        if (lbIdentity.photoURL) lbPayload.photoURL = lbIdentity.photoURL;
        batch.set(doc(db, 'leaderboard', profile.userId), lbPayload);
        const bonusActId = generateActivityId();
        batch.set(doc(db, 'users', uid, 'activities', bonusActId), {
          activityId: bonusActId,
          userId: uid,
          kind: 'xp',
          message: `Resgataste o Desafio Estrela (+${xpEarned} XP).`,
          createdAt: serverTimestamp(),
        });

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/summary`);
        }

        invalidateFbUserCache(uid);
        invalidateFbLeaderboardCache();

        return { xpEarned, stats: storedProgressToStats(nextProgress) };
      },

      async restoreHeart() {
        const uid = requireUid();
        const progress = await readProgress(uid);
        const nextProgress: StoredProgress = {
          ...progress,
          hearts: progress.maxHearts,
        };
        try {
          await setDoc(doc(db, 'users', uid, 'progress', 'summary'), {
            ...nextProgress,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/progress/summary`);
        }
        invalidateFbUserCache(uid);
        return storedProgressToStats(nextProgress);
      },
    },

    missions: {
      async getMissions() {
        const uid = requireUid();
        const path = `users/${uid}/missions`;
        const [progress, snap] = await Promise.all([
          readProgress(uid),
          getDocs(
            query(collection(db, 'users', uid, 'missions'), where('userId', '==', uid), limit(30))
          ).catch((error) => handleFirestoreError(error, OperationType.LIST, path)),
        ]);

        const map = new Map<string, StoredMission>();
        for (const d of snap.docs) {
          map.set(d.id, d.data() as StoredMission);
        }

        const userMissions: UserMission[] = [];
        const syncBatch = writeBatch(db);
        let pendingMissionWrites = 0;

        for (const def of MISSION_DEFINITIONS) {
          const rec = map.get(def.id);
          if (rec?.status === 'claimed') {
            userMissions.push({
              missionId: def.id,
              progress: def.target,
              status: 'claimed',
              ...(rec.claimedAt ? { claimedAt: rec.claimedAt } : {}),
            });
            continue;
          }
          const prevProg = rec?.progress ?? 0;
          const prevStatus = rec?.status ?? 'not_started';
          const nextProg = Math.min(
            def.target,
            Math.max(prevProg, getMissionProgressSnapshot(def.id, progress, prevProg))
          );
          const nextStatus = computeMissionStatus(nextProg, def.target, prevStatus);
          userMissions.push({ missionId: def.id, progress: nextProg, status: nextStatus });

          if (!rec || rec.progress !== nextProg || rec.status !== nextStatus) {
            pendingMissionWrites += 1;
            if (rec) {
              syncBatch.update(doc(db, 'users', uid, 'missions', def.id), {
                progress: nextProg,
                status: nextStatus,
                updatedAt: serverTimestamp(),
              });
            } else {
              syncBatch.set(doc(db, 'users', uid, 'missions', def.id), {
                missionId: def.id,
                userId: uid,
                progress: nextProg,
                status: nextStatus,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        if (pendingMissionWrites > 0) {
          try {
            await syncBatch.commit();
          } catch (error) {
            handleFirestoreError(error, OperationType.WRITE, `users/${uid}/missions`);
          }
        }

        return { definitions: MISSION_DEFINITIONS, userMissions };
      },

      async claimMissionReward(missionId: string) {
        const uid = requireUid();
        const def = MISSION_DEFINITIONS.find((m) => m.id === missionId);
        if (!def) {
          throw new Error('Missão não encontrada.');
        }

        const missionRef = doc(db, 'users', uid, 'missions', missionId);
        const [missionSnap, profile, progress] = await Promise.all([
          getDoc(missionRef).catch((error) =>
            handleFirestoreError(error, OperationType.GET, `users/${uid}/missions/${missionId}`)
          ),
          readProfile(uid),
          readProgress(uid),
        ]);

        const existing = missionSnap.exists() ? (missionSnap.data() as StoredMission) : null;
        if (existing?.status === 'claimed') {
          throw new Error('Esta recompensa já foi resgatada.');
        }

        const liveProgress = Math.min(
          def.target,
          Math.max(
            existing?.progress ?? 0,
            getMissionProgressSnapshot(missionId, progress, existing?.progress ?? 0)
          )
        );

        if (liveProgress < def.target) {
          throw new Error('Completa primeiro o objetivo desta missão.');
        }

        const claimedAt = new Date().toISOString();
        const prevLevel = progress.level;
        const newTotalXp = progress.totalXp + def.xpReward;
        const newLevel = calculateLevelFromXp(newTotalXp);
        const leveledUp = newLevel > prevLevel;

        const nextProgress: StoredProgress = {
          ...progress,
          level: newLevel,
          totalXp: newTotalXp,
          weeklyXp: progress.weeklyXp + def.xpReward,
          todayXp: progress.todayXp + def.xpReward,
          sessionXp: progress.sessionXp + def.xpReward,
        };

        const batch = writeBatch(db);
        if (existing) {
          batch.update(missionRef, {
            progress: def.target,
            status: 'claimed',
            claimedAt,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(missionRef, {
            missionId,
            userId: uid,
            progress: def.target,
            status: 'claimed',
            claimedAt,
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'users', uid, 'progress', 'summary'), {
          ...nextProgress,
          updatedAt: serverTimestamp(),
        });
        const lbIdentity = resolveLeaderboardIdentity(profile);
        const lbPayload: Record<string, unknown> = {
          userId: profile.userId,
          displayName: profile.displayName,
          username: profile.username,
          avatarKey: lbIdentity.avatarKey,
          showPhotoInRanking: lbIdentity.showPhotoInRanking,
          leagueId: nextProgress.leagueId,
          weeklyXp: Math.max(0, Math.round(nextProgress.weeklyXp)),
          totalXp: Math.max(0, Math.round(nextProgress.totalXp)),
          streakDays: Math.max(0, Math.round(nextProgress.streakDays)),
          updatedAt: serverTimestamp(),
        };
        if (lbIdentity.photoURL) lbPayload.photoURL = lbIdentity.photoURL;
        batch.set(doc(db, 'leaderboard', profile.userId), lbPayload);

        const missionActId = generateActivityId();
        batch.set(doc(db, 'users', uid, 'activities', missionActId), {
          activityId: missionActId,
          userId: uid,
          kind: 'mission',
          message: `Missão "${def.title}" concluída (+${def.xpReward} XP).`.slice(0, 200),
          createdAt: serverTimestamp(),
        });
        if (leveledUp) {
          const lvlActId = `${generateActivityId()}_lvl`;
          batch.set(doc(db, 'users', uid, 'activities', lvlActId), {
            activityId: lvlActId,
            userId: uid,
            kind: 'level',
            message: `Subiste para o Nível ${newLevel}!`,
            createdAt: serverTimestamp(),
          });
        }

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/missions/${missionId}`);
        }

        invalidateFbUserCache(uid);
        invalidateFbLeaderboardCache();

        return {
          mission: {
            missionId,
            progress: def.target,
            status: 'claimed',
            claimedAt,
          },
          stats: storedProgressToStats(nextProgress),
          xpAwarded: def.xpReward,
          leveledUp,
        };
      },
    },

    achievements: {
      async getAchievements() {
        const uid = requireUid();
        const path = `users/${uid}/achievements`;
        let snap;
        try {
          snap = await getDocs(
            query(collection(db, 'users', uid, 'achievements'), where('userId', '==', uid), limit(30))
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, path);
        }

        const map = new Map<string, StoredAchievement>();
        for (const d of snap.docs) {
          map.set(d.id, d.data() as StoredAchievement);
        }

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

        return { definitions: ACHIEVEMENT_DEFINITIONS, userAchievements };
      },
    },

    competitions: {
      async getGlobalLeaderboard(sortBy: RankingMetric) {
        const uid = requireUid();
        const [profile, progress, realEntries] = await Promise.all([
          readProfile(uid),
          readProgress(uid),
          readOrderedLeaderboardEntries(sortBy),
        ]);

        const existingMine = realEntries.find((e) => e.userId === uid);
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
          await syncLeaderboardEntry(
            profile,
            progress.leagueId,
            progress.weeklyXp,
            progress.totalXp,
            progress.streakDays
          );
          invalidateFbLeaderboardCache();
        }

        const rawRows: RawLeaderboardRow[] = realEntries.map((entry) => ({
          userId: entry.userId,
          displayName: entry.displayName,
          username: entry.username,
          avatarKey: entry.avatarKey,
          ...(entry.photoURL ? { photoURL: entry.photoURL } : {}),
          showPhotoInRanking: Boolean(entry.showPhotoInRanking),
          weeklyXp: entry.weeklyXp,
          totalXp: entry.totalXp,
          streakDays: entry.streakDays,
          updatedAt: toIsoString(entry.updatedAt),
        }));

        rawRows.push({
          userId: uid,
          displayName: profile.displayName,
          username: profile.username,
          avatarKey: expectedMine.avatarKey,
          ...(expectedMine.photoURL ? { photoURL: expectedMine.photoURL } : {}),
          showPhotoInRanking: expectedMine.showPhotoInRanking,
          weeklyXp: progress.weeklyXp,
          totalXp: progress.totalXp,
          streakDays: progress.streakDays,
          updatedAt: new Date().toISOString(),
        });

        return buildRankedLeaderboard(rawRows, uid, sortBy);
      },

      async getActiveCompetition() {
        const uid = requireUid();
        const [profile, progress, realEntries] = await Promise.all([
          readProfile(uid),
          readProgress(uid),
          readOrderedLeaderboardEntries('xp'),
        ]);
        const leagueId = progress.leagueId;
        const _league = getLeagueById(leagueId);
        void _league;
        const competition = getCompetitionWindow();
        const myIdentity = resolveLeaderboardIdentity(profile);

        if (previewEmptyGroup) {
          const solo: CompetitionParticipant = {
            userId: uid,
            displayName: profile.displayName,
            username: `@${profile.username}`,
            avatarKey: myIdentity.avatarKey,
            ...(myIdentity.photoURL ? { photoURL: myIdentity.photoURL } : {}),
            weeklyXp: progress.weeklyXp,
            position: 1,
            previousPosition: 1,
            movement: 'same',
            zone: 'safe',
            lastActiveAt: new Date().toISOString(),
            joinedGroupAt: new Date().toISOString(),
            isCurrentUser: true,
          };
          return {
            competition,
            group: {
              id: `grp-${leagueId}-new`,
              competitionId: competition.id,
              leagueId,
              participants: [solo],
              isNewGroup: true,
            },
          };
        }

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
            lastActiveAt: toIsoString(entry.updatedAt),
            joinedGroupAt: '2025-01-01T10:00:00.000Z',
            isCurrentUser: entry.userId === uid,
          });
        }

        if (!participantMap.has(uid)) {
          participantMap.set(uid, {
            userId: uid,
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

        const ranked = rankParticipants(Array.from(participantMap.values()), leagueId);
        const group: CompetitionGroup = {
          id: 'grp-global',
          competitionId: competition.id,
          leagueId,
          participants: ranked,
          isNewGroup: false,
        };

        return { competition, group };
      },

      async assignNewGroup() {
        previewEmptyGroup = false;
        const { group } = await this.getActiveCompetition();
        return group;
      },

      async toggleNewGroupPreview(showEmpty: boolean) {
        previewEmptyGroup = showEmpty;
        const { group } = await this.getActiveCompetition();
        return group;
      },

      async simulateEndOfWeek() {
        const uid = requireUid();
        const [profile, progress, active] = await Promise.all([
          readProfile(uid),
          readProgress(uid),
          this.getActiveCompetition(),
        ]);
        const { competition, group } = active;
        const currentParticipant = group.participants.find((p) => p.isCurrentUser);

        if (!currentParticipant) {
          throw new Error('Participante atual não encontrado no grupo.');
        }

        const resolution = resolveWeeklyCompetition(progress.leagueId, currentParticipant);
        const nextProgress: StoredProgress = {
          ...progress,
          leagueId: resolution.nextLeagueId,
          weeklyXp: 0,
        };

        const batch = writeBatch(db);
        batch.set(doc(db, 'users', uid, 'progress', 'summary'), {
          ...nextProgress,
          updatedAt: serverTimestamp(),
        });

        const lbIdentity = resolveLeaderboardIdentity(profile);
        const lbPayload: Record<string, unknown> = {
          userId: profile.userId,
          displayName: profile.displayName,
          username: profile.username,
          avatarKey: lbIdentity.avatarKey,
          showPhotoInRanking: lbIdentity.showPhotoInRanking,
          leagueId: resolution.nextLeagueId,
          weeklyXp: 0,
          totalXp: Math.max(0, Math.round(nextProgress.totalXp)),
          streakDays: Math.max(0, Math.round(nextProgress.streakDays)),
          updatedAt: serverTimestamp(),
        };
        if (lbIdentity.photoURL) lbPayload.photoURL = lbIdentity.photoURL;
        batch.set(doc(db, 'leaderboard', profile.userId), lbPayload);

        const nextLeague = getLeagueById(resolution.nextLeagueId);
        const outcomeMessage =
          resolution.outcome === 'promoted'
            ? `Promovido para a Liga ${nextLeague.name}!`
            : resolution.outcome === 'demoted'
            ? `Desceste para a Liga ${nextLeague.name}. Nova semana começou.`
            : `Mantiveste-te na Liga ${nextLeague.name}.`;
        const leagueActId = generateActivityId();
        batch.set(doc(db, 'users', uid, 'activities', leagueActId), {
          activityId: leagueActId,
          userId: uid,
          kind: 'league',
          message: outcomeMessage,
          createdAt: serverTimestamp(),
        });

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/progress/summary`);
        }

        invalidateFbUserCache(uid);
        invalidateFbLeaderboardCache();

        const nextData = await this.getActiveCompetition();
        return {
          resolution,
          group: nextData.group,
          competition: { ...competition, status: 'settled' as const },
        };
      },

      async sendChallenge(targetUsername: string) {
        const cleanTarget = targetUsername.trim();
        if (!/^@?[a-zA-Z0-9_.-]{2,39}$/.test(cleanTarget)) {
          throw new Error('Nome de utilizador inválido.');
        }
        const uid = requireUid();
        await addActivity(uid, 'league', `Enviaste um desafio amigável a ${cleanTarget}.`);
        invalidateFbUserCache(uid);
        return {
          sent: true,
          message: `Desafio enviado para ${cleanTarget}!`,
        };
      },
    },

    editor: createFirebaseEditorRepository(),
  };
}
