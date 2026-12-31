import type { AppRepositories } from './interfaces';
import {
  USERNAME_PATTERN,
  UsernameTakenError,
  sanitizeUsername,
} from '@/src/lib/username';
import {
  ACHIEVEMENT_DEFINITIONS,
  COURSE_CATALOG,
  MISSION_DEFINITIONS,
  createInitialMockDatabase,
  type MockDatabaseState,
} from './mockDatabase';
import { getStorageAdapter } from '@/src/services/storage';
import { calculateLessonXp } from '@/src/engine/questionEngine';
import { calculateLevelFromXp } from '@/src/engine/levelEngine';
import {
  computeStreakOnLessonComplete,
  computeStreakSnapshot,
} from '@/src/engine/streakEngine';
import {
  getLeagueById,
  rankParticipants,
  resolveWeeklyCompetition,
} from '@/src/engine/competitionEngine';
import type {
  Course,
  GlobalLeaderboardEntry,
  Lesson,
  LessonStatus,
  MissionStatus,
  RankingMetric,
} from '@/src/types/domain';
import {
  loadLocalCompilerSettings,
  saveLocalCompilerSettings,
} from '@/src/lib/editor/compilerSettings';

const STORAGE_KEY = 'prolingo_state_v1';

function delay(ms = 30): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLessonTimestamps(state: MockDatabaseState): string[] {
  return state.activities
    .filter((a) => a.kind === 'lesson' && typeof a.createdAt === 'string')
    .map((a) => a.createdAt);
}

function loadState(): MockDatabaseState {
  const storage = getStorageAdapter();
  const raw = storage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as MockDatabaseState;
      if (parsed && parsed.user && parsed.stats && parsed.groupParticipants) {
        return parsed;
      }
    } catch {
      // Fallback to fresh seed
    }
  }
  const initial = createInitialMockDatabase();
  storage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

function saveState(state: MockDatabaseState): void {
  getStorageAdapter().setItem(STORAGE_KEY, JSON.stringify(state));
}

function computeCourseWithProgress(state: MockDatabaseState): Course {
  const orderedIds = COURSE_CATALOG.chapters.flatMap((ch) =>
    ch.units.flatMap((u) => u.lessons.filter((l) => l.kind !== 'special').map((l) => l.id))
  );

  const firstUncompletedId = orderedIds.find((id) => !state.completedLessonIds.includes(id));

  return {
    ...COURSE_CATALOG,
    chapters: COURSE_CATALOG.chapters.map((chapter) => ({
      ...chapter,
      units: chapter.units.map((unit) => ({
        ...unit,
        lessons: unit.lessons.map((lesson) => {
          let status: LessonStatus;
          if (lesson.kind === 'special') {
            if (state.claimedBonusIds.includes(lesson.id)) {
              status = 'completed';
            } else if (lesson.id === 'l-estrela-2') {
              status = state.completedLessonIds.includes('l-chefe-backtracking')
                ? 'current'
                : 'locked';
            } else {
              status = state.completedLessonIds.includes('l-consultas') ? 'current' : 'locked';
            }
          } else if (state.completedLessonIds.includes(lesson.id)) {
            status = 'completed';
          } else if (lesson.id === firstUncompletedId) {
            status = 'current';
          } else {
            status = 'locked';
          }
          return { ...lesson, status };
        }),
      })),
    })),
  };
}

function findLesson(course: Course, lessonId: string): Lesson | null {
  for (const ch of course.chapters) {
    for (const unit of ch.units) {
      const found = unit.lessons.find((l) => l.id === lessonId);
      if (found) return found;
    }
  }
  return null;
}

function updateMissionProgress(
  state: MockDatabaseState,
  missionId: string,
  delta: number
): void {
  const def = MISSION_DEFINITIONS.find((m) => m.id === missionId);
  if (!def) return;
  const entry = state.userMissions.find((m) => m.missionId === missionId);
  if (!entry || entry.status === 'claimed') return;

  entry.progress = Math.min(def.target, entry.progress + delta);
  const nextStatus: MissionStatus =
    entry.progress >= def.target ? 'claimable' : entry.progress > 0 ? 'in_progress' : 'not_started';
  entry.status = nextStatus;
}

function pushActivity(
  state: MockDatabaseState,
  kind: 'lesson' | 'xp' | 'level' | 'achievement' | 'mission' | 'league',
  message: string
): void {
  state.activities = [
    {
      id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      kind,
      message,
      timestampLabel: 'Agora',
      createdAt: new Date().toISOString(),
    },
    ...state.activities.slice(0, 9),
  ];
}

function syncCurrentUserLeaderboard(state: MockDatabaseState): void {
  const updated = state.groupParticipants.map((p) =>
    p.isCurrentUser
      ? {
          ...p,
          displayName: state.user.displayName,
          username: `@${state.user.username}`,
          avatarKey: state.user.avatarKey,
          weeklyXp: state.stats.weeklyXp,
          lastActiveAt: new Date().toISOString(),
        }
      : p
  );
  state.groupParticipants = rankParticipants(updated, state.leagueId);
}

export function createMockRepositories(): AppRepositories {
  return {
    auth: {
      async getSession() {
        await delay(80);
        return loadState().session;
      },

      async login(payload) {
        await delay(220);
        const state = loadState();
        const session = {
          userId: state.user.id,
          provider: 'email' as const,
          tokens: {
            accessToken: `mock_access_${Date.now()}`,
            refreshToken: `mock_refresh_${Date.now()}`,
          },
          signedInAt: new Date().toISOString(),
        };
        state.session = session;
        state.user.email = payload.email;
        saveState(state);
        return { session, user: state.user };
      },

      async loginWithProvider(provider) {
        await delay(220);
        const state = loadState();
        const session = {
          userId: state.user.id,
          provider,
          tokens: {
            accessToken: `mock_${provider}_${Date.now()}`,
            refreshToken: `mock_refresh_${Date.now()}`,
          },
          signedInAt: new Date().toISOString(),
        };
        state.session = session;
        saveState(state);
        return { session, user: state.user };
      },

      async register(payload) {
        await delay(250);
        const state = createInitialMockDatabase();
        state.user = {
          ...state.user,
          displayName: payload.displayName,
          username: payload.username,
          email: payload.email,
          onboardingCompleted: false,
          joinedAt: new Date().toISOString(),
        };
        state.stats = {
          ...state.stats,
          level: 1,
          totalXp: 0,
          weeklyXp: 0,
          todayXp: 0,
          sessionXp: 0,
          streakDays: 1,
          completedLessonsCount: 0,
          learningMinutes: 0,
          questionsCorrectTotal: 0,
          weekDaysCompleted: [true, false, false, false, false, false, false],
        };
        state.completedLessonIds = [];
        state.session = {
          userId: state.user.id,
          provider: 'email',
          tokens: {
            accessToken: `mock_access_${Date.now()}`,
            refreshToken: `mock_refresh_${Date.now()}`,
          },
          signedInAt: new Date().toISOString(),
        };
        syncCurrentUserLeaderboard(state);
        saveState(state);
        return { session: state.session, user: state.user };
      },

      async logout() {
        await delay(100);
        const state = loadState();
        state.session = null;
        saveState(state);
      },
    },

    user: {
      async getProfile() {
        await delay(90);
        return loadState().user;
      },

      async getStats() {
        await delay(20);
        const state = loadState();
        const streak = computeStreakSnapshot({
          lessonTimestamps: getLessonTimestamps(state),
          storedStreakDays: state.stats.streakDays,
          storedLongestStreakDays: state.stats.longestStreakDays,
        });
        return {
          ...state.stats,
          streakDays: streak.effectiveStreakDays,
          longestStreakDays: streak.longestStreakDays,
          weekDaysCompleted: streak.weekDaysCompleted,
        };
      },

      async getRecentActivity() {
        await delay(90);
        return loadState().activities;
      },

      async checkUsernameAvailability(username: string) {
        await delay(80);
        const clean = username.trim().toLowerCase().replace(/^@+/, '');
        if (!USERNAME_PATTERN.test(clean)) {
          return { username: clean, available: false, isCurrent: false, reason: 'invalid' as const };
        }
        const state = loadState();
        if (clean === sanitizeUsername(state.user.username)) {
          return { username: clean, available: true, isCurrent: true };
        }
        const taken = state.groupParticipants.some(
          (p) =>
            p.userId !== state.user.id &&
            sanitizeUsername(p.username ?? '') === clean
        );
        return taken
          ? { username: clean, available: false, isCurrent: false, reason: 'taken' as const }
          : { username: clean, available: true, isCurrent: false };
      },

      async updateProfile(payload) {
        await delay(160);
        const state = loadState();
        if (payload.username !== undefined) {
          const clean = sanitizeUsername(payload.username);
          const taken = state.groupParticipants.some(
            (p) =>
              p.userId !== state.user.id &&
              sanitizeUsername(p.username ?? '') === clean
          );
          if (taken) {
            throw new UsernameTakenError();
          }
          payload = { ...payload, username: clean };
        }
        state.user = {
          ...state.user,
          ...payload,
        };
        syncCurrentUserLeaderboard(state);
        saveState(state);
        return state.user;
      },

      async completeOnboarding(preferences) {
        await delay(180);
        const state = loadState();
        state.user = {
          ...state.user,
          ...preferences,
          onboardingCompleted: true,
        };
        saveState(state);
        return state.user;
      },

      async resetDemoData() {
        await delay(140);
        const fresh = createInitialMockDatabase();
        saveState(fresh);
      },
    },

    learning: {
      async getCourse() {
        await delay(100);
        return computeCourseWithProgress(loadState());
      },

      async getLessonById(lessonId) {
        await delay(80);
        const course = computeCourseWithProgress(loadState());
        return findLesson(course, lessonId);
      },

      async submitLessonAttempt({ lessonId, answers, durationSeconds }) {
        await delay(20);
        const state = loadState();
        const course = computeCourseWithProgress(state);
        const lesson = findLesson(course, lessonId);
        if (!lesson) {
          throw new Error('Lição não encontrada.');
        }

        const correctCount = answers.filter((a) => a.isCorrect).length;
        const totalQuestions = Math.max(1, lesson.questions.length);
        const xpEarned = calculateLessonXp(lesson.xpReward, correctCount, totalQuestions);
        const previousLevel = state.stats.level;

        const isFirstCompletion = !state.completedLessonIds.includes(lessonId);
        if (isFirstCompletion) {
          state.completedLessonIds.push(lessonId);
          state.stats.completedLessonsCount += 1;
        }

        const streakUpdate = computeStreakOnLessonComplete({
          lessonTimestamps: getLessonTimestamps(state),
          storedStreakDays: state.stats.streakDays,
          storedLongestStreakDays: state.stats.longestStreakDays,
        });

        state.stats.totalXp += xpEarned;
        state.stats.weeklyXp += xpEarned;
        state.stats.todayXp += xpEarned;
        state.stats.sessionXp += xpEarned;
        state.stats.questionsCorrectTotal += correctCount;
        state.stats.learningMinutes += Math.max(1, Math.round(durationSeconds / 60));
        state.stats.level = calculateLevelFromXp(state.stats.totalXp);
        state.stats.streakDays = streakUpdate.streakDays;
        state.stats.longestStreakDays = streakUpdate.longestStreakDays;
        state.stats.weekDaysCompleted = streakUpdate.weekDaysCompleted;

        // Update Prolog mastery bar slightly for realism
        const skillIdx =
          lesson.id === 'l-unificacao'
            ? 1
            : lesson.id === 'l-listas' || lesson.id === 'l-regras'
            ? 2
            : lesson.id === 'l-chefe-backtracking'
            ? 3
            : 0;
        if (state.stats.masterySkills[skillIdx]) {
          state.stats.masterySkills[skillIdx].percent = Math.min(
            100,
            state.stats.masterySkills[skillIdx].percent + 5
          );
        }

        updateMissionProgress(state, 'm-daily-lessons', 1);
        updateMissionProgress(state, 'm-daily-questions', correctCount);
        updateMissionProgress(state, 'm-daily-xp', xpEarned);
        updateMissionProgress(state, 'm-weekly-lessons', 1);
        updateMissionProgress(state, 'm-weekly-xp', xpEarned);
        if (lesson.id === 'l-unificacao') {
          updateMissionProgress(state, 'm-special-unification', 1);
        }

        const unlockedAchievements: string[] = [];
        for (const achDef of ACHIEVEMENT_DEFINITIONS) {
          const ua = state.userAchievements.find((x) => x.achievementId === achDef.id);
          if (!ua || ua.unlocked) continue;
          if (achDef.id === 'ach-primeiro-passo' && state.stats.completedLessonsCount >= 1) {
            ua.unlocked = true;
            ua.currentProgress = 1;
            ua.unlockedAt = new Date().toISOString();
            unlockedAchievements.push(achDef.title);
          } else if (achDef.id === 'ach-aprendiz-dedicado') {
            ua.currentProgress = Math.min(achDef.target, state.stats.completedLessonsCount);
            if (ua.currentProgress >= achDef.target) {
              ua.unlocked = true;
              ua.unlockedAt = new Date().toISOString();
              unlockedAchievements.push(achDef.title);
            }
          }
        }

        const leveledUp = state.stats.level > previousLevel;
        pushActivity(state, 'lesson', `Concluíste "${lesson.shortLabel}" (+${xpEarned} XP)`);
        if (leveledUp) {
          pushActivity(state, 'level', `Subiste para o nível ${state.stats.level}`);
        }

        syncCurrentUserLeaderboard(state);
        saveState(state);

        return {
          attempt: {
            id: `att-${Date.now()}`,
            userId: state.user.id,
            lessonId,
            startedAt: new Date(Date.now() - durationSeconds * 1000).toISOString(),
            completedAt: new Date().toISOString(),
            correctCount,
            totalQuestions,
            earnedXp: xpEarned,
            durationSeconds,
            answers,
          },
          stats: state.stats,
          xpEarned,
          leveledUp,
          streakIncreased: streakUpdate.streakIncreased,
          unlockedAchievements,
        };
      },

      async claimBonusNode(lessonId) {
        await delay(30);
        if (lessonId !== 'l-estrela-1' && lessonId !== 'l-estrela-2') {
          throw new Error('Desafio estrela não encontrado.');
        }
        const state = loadState();
        if (state.claimedBonusIds.includes(lessonId)) {
          return { xpEarned: 0, stats: state.stats };
        }
        const xpEarned = lessonId === 'l-estrela-2' ? 50 : 40;
        state.claimedBonusIds.push(lessonId);
        state.stats.totalXp += xpEarned;
        state.stats.weeklyXp += xpEarned;
        state.stats.todayXp += xpEarned;
        state.stats.sessionXp += xpEarned;
        state.stats.level = calculateLevelFromXp(state.stats.totalXp);
        updateMissionProgress(state, 'm-daily-xp', xpEarned);
        updateMissionProgress(state, 'm-weekly-xp', xpEarned);
        pushActivity(state, 'xp', `Abriste o Desafio Estrela (+${xpEarned} XP)`);
        syncCurrentUserLeaderboard(state);
        saveState(state);
        return { xpEarned, stats: state.stats };
      },

      async restoreHeart() {
        await delay(120);
        const state = loadState();
        state.stats.hearts = state.stats.maxHearts;
        saveState(state);
        return state.stats;
      },
    },

    missions: {
      async getMissions() {
        await delay(90);
        const state = loadState();
        return {
          definitions: MISSION_DEFINITIONS,
          userMissions: state.userMissions,
        };
      },

      async claimMissionReward(missionId) {
        await delay(160);
        const state = loadState();
        const def = MISSION_DEFINITIONS.find((m) => m.id === missionId);
        const entry = state.userMissions.find((m) => m.missionId === missionId);

        if (!def || !entry) {
          throw new Error('Missão não encontrada.');
        }
        if (entry.status === 'claimed') {
          throw new Error('Esta recompensa já foi recolhida.');
        }
        if (entry.status !== 'claimable') {
          throw new Error('Esta missão ainda não está concluída.');
        }

        entry.status = 'claimed';
        entry.claimedAt = new Date().toISOString();

        state.stats.totalXp += def.xpReward;
        state.stats.weeklyXp += def.xpReward;
        state.stats.todayXp += def.xpReward;
        state.stats.sessionXp += def.xpReward;
        state.stats.level = calculateLevelFromXp(state.stats.totalXp);

        pushActivity(state, 'mission', `Recolheste "${def.title}" (+${def.xpReward} XP)`);
        syncCurrentUserLeaderboard(state);
        saveState(state);

        return {
          mission: { ...entry },
          stats: state.stats,
          xpAwarded: def.xpReward,
        };
      },
    },

    achievements: {
      async getAchievements() {
        await delay(90);
        return {
          definitions: ACHIEVEMENT_DEFINITIONS,
          userAchievements: loadState().userAchievements,
        };
      },
    },

    competitions: {
      async getGlobalLeaderboard(sortBy: RankingMetric) {
        await delay(100);
        const state = loadState();
        const me: GlobalLeaderboardEntry = {
          userId: state.user.id,
          displayName: state.user.displayName,
          username: state.user.username.startsWith('@')
            ? state.user.username
            : `@${state.user.username}`,
          avatarKey: state.user.avatarKey,
          ...(state.user.photoURL ? { photoURL: state.user.photoURL } : {}),
          totalXp: state.stats.totalXp,
          streakDays: state.stats.streakDays,
          position: 1,
          isCurrentUser: true,
          updatedAt: new Date().toISOString(),
        };
        return {
          sortBy,
          entries: [me],
          totalUsers: 1,
          currentUserEntry: me,
        };
      },

      async getActiveCompetition() {
        await delay(110);
        const state = loadState();
        const ranked = rankParticipants(state.groupParticipants, state.leagueId);
        state.groupParticipants = ranked;
        saveState(state);

        return {
          competition: state.competition,
          group: {
            id: `group-${state.competition.id}-${state.leagueId}`,
            competitionId: state.competition.id,
            leagueId: state.leagueId,
            participants: ranked,
            isNewGroup: state.isNewGroupPreview,
          },
        };
      },

      async assignNewGroup() {
        await delay(180);
        const state = loadState();
        state.isNewGroupPreview = false;
        const ranked = rankParticipants(state.groupParticipants, state.leagueId);
        saveState(state);
        return {
          id: `group-${state.competition.id}-${state.leagueId}`,
          competitionId: state.competition.id,
          leagueId: state.leagueId,
          participants: ranked,
          isNewGroup: false,
        };
      },

      async toggleNewGroupPreview(showEmpty) {
        await delay(60);
        const state = loadState();
        state.isNewGroupPreview = showEmpty;
        saveState(state);
        return {
          id: `group-${state.competition.id}-${state.leagueId}`,
          competitionId: state.competition.id,
          leagueId: state.leagueId,
          participants: state.groupParticipants,
          isNewGroup: showEmpty,
        };
      },

      async simulateEndOfWeek() {
        await delay(240);
        const state = loadState();
        const ranked = rankParticipants(state.groupParticipants, state.leagueId);
        const me = ranked.find((p) => p.isCurrentUser) ?? ranked[0];
        const resolution = resolveWeeklyCompetition(state.leagueId, me);

        state.leagueId = resolution.nextLeagueId;
        state.stats.weeklyXp = 0;

        const resetParticipants = ranked.map((p, idx) => ({
          ...p,
          weeklyXp: p.isCurrentUser ? 0 : Math.max(40, Math.round(p.weeklyXp * 0.45)),
          previousPosition: idx + 1,
          movement: 'same' as const,
        }));
        state.groupParticipants = rankParticipants(resetParticipants, state.leagueId);

        const nextLeague = getLeagueById(state.leagueId);
        const outcomeMessage =
          resolution.outcome === 'promoted'
            ? `Foste promovido para a divisão ${nextLeague.name}!`
            : resolution.outcome === 'demoted'
            ? `Desceste para a divisão ${nextLeague.name}.`
            : `Mantiveste o lugar na divisão ${nextLeague.name}.`;

        pushActivity(state, 'league', outcomeMessage);

        const nextCompNumber = Number(state.competition.seasonLabel.replace(/\D+/g, '') || '42') + 1;
        state.competition = {
          id: `comp-week-${nextCompNumber}`,
          seasonLabel: `Semana ${nextCompNumber}`,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          status: 'active',
        };

        saveState(state);

        return {
          resolution,
          competition: state.competition,
          group: {
            id: `group-${state.competition.id}-${state.leagueId}`,
            competitionId: state.competition.id,
            leagueId: state.leagueId,
            participants: state.groupParticipants,
            isNewGroup: false,
          },
        };
      },

      async sendChallenge(targetUsername) {
        await delay(120);
        return {
          sent: true,
          message: `Desafio de lógica enviado para ${targetUsername}!`,
        };
      },
    },

    editor: {
      async getWorkspace() {
        await delay(60);
        const key = 'prolingo.mock_workspace.v1';
        try {
          const raw = localStorage.getItem(key);
          if (raw) return JSON.parse(raw);
        } catch {
          // Ignore
        }
        const now = new Date().toISOString();
        const seeded = {
          folders: [{ id: 'fld_exemplos', name: 'Exemplos', order: 0, createdAt: now, updatedAt: now }],
          files: [
            {
              id: 'fil_familia',
              folderId: 'fld_exemplos',
              name: 'familia.pl',
              content: '% Exemplo\nprogenitor(joao, maria).\n',
              createdAt: now,
              updatedAt: now,
            },
          ],
        };
        try {
          localStorage.setItem(key, JSON.stringify(seeded));
        } catch {
          // Ignore
        }
        return seeded;
      },
      async createFolder(name) {
        const ws = await this.getWorkspace();
        const now = new Date().toISOString();
        const folder = { id: `fld_${Date.now().toString(36)}`, name: name.trim(), order: ws.folders.length, createdAt: now, updatedAt: now };
        ws.folders.push(folder);
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return folder;
      },
      async renameFolder(folderId, name) {
        const ws = await this.getWorkspace();
        const target = ws.folders.find((f) => f.id === folderId);
        if (!target) throw new Error('Pasta não encontrada.');
        target.name = name.trim();
        target.updatedAt = new Date().toISOString();
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return target;
      },
      async deleteFolder(folderId) {
        const ws = await this.getWorkspace();
        const deletedFileIds = ws.files.filter((f) => f.folderId === folderId).map((f) => f.id);
        ws.folders = ws.folders.filter((f) => f.id !== folderId);
        ws.files = ws.files.filter((f) => f.folderId !== folderId);
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return { deletedFolderId: folderId, deletedFileIds };
      },
      async createFile({ folderId, name, content }) {
        const ws = await this.getWorkspace();
        const now = new Date().toISOString();
        const file = {
          id: `fil_${Date.now().toString(36)}`,
          folderId,
          name: name.endsWith('.pl') ? name : `${name}.pl`,
          content: content ?? '',
          createdAt: now,
          updatedAt: now,
        };
        ws.files.push(file);
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return file;
      },
      async updateFile(fileId, payload) {
        const ws = await this.getWorkspace();
        const target = ws.files.find((f) => f.id === fileId);
        if (!target) throw new Error('Ficheiro não encontrado.');
        if (payload.folderId !== undefined) target.folderId = payload.folderId;
        if (payload.name !== undefined) target.name = payload.name;
        if (payload.content !== undefined) target.content = payload.content;
        target.updatedAt = new Date().toISOString();
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return target;
      },
      async deleteFile(fileId) {
        const ws = await this.getWorkspace();
        ws.files = ws.files.filter((f) => f.id !== fileId);
        localStorage.setItem('prolingo.mock_workspace.v1', JSON.stringify(ws));
        return { deletedFileId: fileId };
      },
      async getCompilerSettings() {
        await delay(30);
        return loadLocalCompilerSettings(typeof window !== 'undefined' ? window.localStorage : null);
      },
      async updateCompilerSettings(settings) {
        await delay(30);
        saveLocalCompilerSettings(typeof window !== 'undefined' ? window.localStorage : null, settings);
        return settings;
      },
    },
  };
}
