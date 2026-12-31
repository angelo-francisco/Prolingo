import { signInWithPopup, signOut } from 'firebase/auth';
import { CoalescedTtlCache } from '@/src/lib/perf/readCache';
import {
  auth,
  githubProvider,
  googleProvider,
  microsoftProvider,
} from '@/src/services/firebaseAuth';
import { buildFirebaseSession } from './firebaseSession';
import type {
  Achievement,
  ActivityItem,
  ClaimMissionResult,
  Competition,
  CompetitionGroup,
  CompetitionResolution,
  Course,
  EditorFile,
  EditorFolder,
  EditorWorkspace,
  GlobalLeaderboardResponse,
  Lesson,
  Mission,
  SubmitLessonResult,
  User,
  UserAchievement,
  UserMission,
  UserStats,
} from '@/src/types/domain';
import type { AppRepositories, UsernameAvailabilityResult } from './interfaces';
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';

const API_PREFIX = '/api/v1';

const apiReadCache = new CoalescedTtlCache({
  defaultTtlMs: 8_000,
  maxEntries: 120,
});

let previewEmptyGroup = false;

async function getAuthContext(): Promise<{ uid: string; token: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Inicia sessão para continuar.');
  }
  const token = await user.getIdToken();
  return { uid: user.uid, token };
}

async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; ttlMs?: number } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const { uid, token } = await getAuthContext();

  const execute = async (): Promise<T> => {
    const response = await fetch(`${API_PREFIX}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });

    if (!response.ok) {
      let message = 'Não foi possível comunicar com o servidor.';
      try {
        const errBody = (await response.json()) as { error?: string };
        if (typeof errBody.error === 'string' && errBody.error.trim().length > 0) {
          message = errBody.error;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new Error(message);
    }

    return (await response.json()) as T;
  };

  if (method === 'GET') {
    return apiReadCache.getOrFetch<T>(
      `api:${uid}:${path}`,
      execute,
      options.ttlMs
    );
  }

  const result = await execute();
  apiReadCache.invalidatePrefix(`api:${uid}:`);
  return result;
}

/**
 * Full-stack Express API repository adapter.
 * Every request sends the caller's Firebase ID Token to /api/v1/*,
 * where the server verifies authentication and persists via Firestore REST API.
 */
export function createApiRepositories(): AppRepositories {
  return {
    auth: {
      async getSession() {
        const current = auth.currentUser;
        if (!current) return null;
        return buildFirebaseSession(current);
      },

      async login() {
        throw new Error('Início de sessão por email não está ativo. Usa Google, GitHub ou Microsoft.');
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
        const token = await result.user.getIdToken(true);
        const response = await fetch(`${API_PREFIX}/auth/bootstrap`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        if (!response.ok) {
          let message = 'Não foi possível inicializar a tua conta no servidor.';
          try {
            const errBody = (await response.json()) as { error?: string };
            if (errBody.error) message = errBody.error;
          } catch {
            // Keep default message
          }
          throw new Error(message);
        }

        apiReadCache.clear();
        const data = (await response.json()) as { user: User };
        return {
          session: buildFirebaseSession(result.user, provider),
          user: data.user,
        };
      },

      async register() {
        throw new Error('Cria a tua conta rapidamente usando Google, GitHub ou Microsoft.');
      },

      async logout() {
        apiReadCache.clear();
        await signOut(auth);
      },
    },

    user: {
      getProfile: () => apiRequest<User>('/users/me', { ttlMs: 12_000 }),
      getStats: () => apiRequest<UserStats>('/users/me/stats', { ttlMs: 8_000 }),
      getRecentActivity: () => apiRequest<ActivityItem[]>('/users/me/activity', { ttlMs: 8_000 }),
      checkUsernameAvailability: (username: string) =>
        apiRequest<UsernameAvailabilityResult>(
          `/users/username-availability?username=${encodeURIComponent(username)}`,
          { ttlMs: 4_000 }
        ),
      updateProfile: (payload) =>
        apiRequest<User>('/users/me', { method: 'PATCH', body: payload }),
      completeOnboarding: (preferences) =>
        apiRequest<User>('/users/me/onboarding', { method: 'POST', body: preferences }),
      resetDemoData: async () => {
        await apiRequest<{ ok: boolean }>('/users/me/reset', { method: 'POST' });
      },
    },

    learning: {
      getCourse: () => apiRequest<Course>('/course', { ttlMs: 12_000 }),
      getLessonById: async (lessonId) => {
        try {
          return await apiRequest<Lesson>(`/lessons/${encodeURIComponent(lessonId)}`, {
            ttlMs: 15_000,
          });
        } catch {
          return null;
        }
      },
      submitLessonAttempt: ({ lessonId, answers, durationSeconds }) =>
        apiRequest<SubmitLessonResult>(`/lessons/${encodeURIComponent(lessonId)}/attempts`, {
          method: 'POST',
          body: { answers, durationSeconds },
        }),
      claimBonusNode: (lessonId) =>
        apiRequest<{ xpEarned: number; stats: UserStats }>(
          `/lessons/${encodeURIComponent(lessonId)}/claim-bonus`,
          { method: 'POST' }
        ),
      restoreHeart: () => apiRequest<UserStats>('/users/me/hearts/restore', { method: 'POST' }),
    },

    missions: {
      getMissions: () =>
        apiRequest<{ definitions: Mission[]; userMissions: UserMission[] }>('/missions', {
          ttlMs: 8_000,
        }),
      claimMissionReward: (missionId) =>
        apiRequest<ClaimMissionResult>(`/missions/${encodeURIComponent(missionId)}/claim`, {
          method: 'POST',
        }),
    },

    achievements: {
      getAchievements: () =>
        apiRequest<{ definitions: Achievement[]; userAchievements: UserAchievement[] }>(
          '/achievements',
          { ttlMs: 15_000 }
        ),
    },

    competitions: {
      getGlobalLeaderboard: (sortBy) =>
        apiRequest<GlobalLeaderboardResponse>(
          `/leaderboard/global?sortBy=${encodeURIComponent(sortBy)}`,
          { ttlMs: 10_000 }
        ),
      async getActiveCompetition() {
        const data = await apiRequest<{ competition: Competition; group: CompetitionGroup }>(
          '/competitions/active',
          { ttlMs: 10_000 }
        );
        if (previewEmptyGroup) {
          const me = data.group.participants.find((p) => p.isCurrentUser);
          return {
            competition: data.competition,
            group: {
              ...data.group,
              id: `${data.group.id}-new`,
              participants: me ? [{ ...me, position: 1, zone: 'safe' }] : [],
              isNewGroup: true,
            },
          };
        }
        return data;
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
      simulateEndOfWeek: () =>
        apiRequest<{
          resolution: CompetitionResolution;
          group: CompetitionGroup;
          competition: Competition;
        }>('/competitions/active/settle', { method: 'POST' }),
      sendChallenge: (targetUsername) =>
        apiRequest<{ sent: boolean; message: string }>('/competitions/challenges', {
          method: 'POST',
          body: { targetUsername },
        }),
    },

    editor: {
      getWorkspace: () => apiRequest<EditorWorkspace>('/editor/workspace', { ttlMs: 10_000 }),
      createFolder: (name) =>
        apiRequest<EditorFolder>('/editor/folders', { method: 'POST', body: { name } }),
      renameFolder: (folderId, name) =>
        apiRequest<EditorFolder>(`/editor/folders/${encodeURIComponent(folderId)}`, {
          method: 'PATCH',
          body: { name },
        }),
      deleteFolder: (folderId) =>
        apiRequest<{ deletedFolderId: string; deletedFileIds: string[] }>(
          `/editor/folders/${encodeURIComponent(folderId)}`,
          { method: 'DELETE' }
        ),
      createFile: (params) =>
        apiRequest<EditorFile>('/editor/files', { method: 'POST', body: params }),
      updateFile: (fileId, payload) =>
        apiRequest<EditorFile>(`/editor/files/${encodeURIComponent(fileId)}`, {
          method: 'PATCH',
          body: payload,
        }),
      deleteFile: (fileId) =>
        apiRequest<{ deletedFileId: string }>(`/editor/files/${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
        }),
      getCompilerSettings: () =>
        apiRequest<CompilerSettings>('/editor/settings', { ttlMs: 15_000 }),
      updateCompilerSettings: (settings) =>
        apiRequest<CompilerSettings>('/editor/settings', { method: 'PATCH', body: settings }),
    },
  };
}
