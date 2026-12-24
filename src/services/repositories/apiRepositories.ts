import { signInWithPopup, signOut } from 'firebase/auth';
import {
  auth,
  githubProvider,
  googleProvider,
  microsoftProvider,
} from '@/src/services/firebase';
import { buildFirebaseSession } from './firebaseRepositories';
import type {
  Achievement,
  ActivityItem,
  ClaimMissionResult,
  Competition,
  CompetitionGroup,
  CompetitionResolution,
  Course,
  GlobalLeaderboardResponse,
  Lesson,
  Mission,
  SubmitLessonResult,
  User,
  UserAchievement,
  UserMission,
  UserStats,
} from '@/src/types/domain';
import type { AppRepositories } from './interfaces';

const API_PREFIX = '/api/v1';

let previewEmptyGroup = false;

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Inicia sessão com o Google para continuar.');
  }
  return user.getIdToken();
}

async function apiRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {}
): Promise<T> {
  const token = await getIdToken();
  const response = await fetch(`${API_PREFIX}${path}`, {
    method: options.method ?? 'GET',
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
        throw new Error('Início de sessão por email não está ativo. Usa "Continuar com o Google".');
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

        const data = (await response.json()) as { user: User };
        return {
          session: buildFirebaseSession(result.user),
          user: data.user,
        };
      },

      async register() {
        throw new Error('Cria a tua conta rapidamente usando "Continuar com o Google".');
      },

      async logout() {
        await signOut(auth);
      },
    },

    user: {
      getProfile: () => apiRequest<User>('/users/me'),
      getStats: () => apiRequest<UserStats>('/users/me/stats'),
      getRecentActivity: () => apiRequest<ActivityItem[]>('/users/me/activity'),
      updateProfile: (payload) =>
        apiRequest<User>('/users/me', { method: 'PATCH', body: payload }),
      completeOnboarding: (preferences) =>
        apiRequest<User>('/users/me/onboarding', { method: 'POST', body: preferences }),
      resetDemoData: async () => {
        await apiRequest<{ ok: boolean }>('/users/me/reset', { method: 'POST' });
      },
    },

    learning: {
      getCourse: () => apiRequest<Course>('/course'),
      getLessonById: async (lessonId) => {
        try {
          return await apiRequest<Lesson>(`/lessons/${encodeURIComponent(lessonId)}`);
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
        apiRequest<{ definitions: Mission[]; userMissions: UserMission[] }>('/missions'),
      claimMissionReward: (missionId) =>
        apiRequest<ClaimMissionResult>(`/missions/${encodeURIComponent(missionId)}/claim`, {
          method: 'POST',
        }),
    },

    achievements: {
      getAchievements: () =>
        apiRequest<{ definitions: Achievement[]; userAchievements: UserAchievement[] }>(
          '/achievements'
        ),
    },

    competitions: {
      getGlobalLeaderboard: (sortBy) =>
        apiRequest<GlobalLeaderboardResponse>(
          `/leaderboard/global?sortBy=${encodeURIComponent(sortBy)}`
        ),
      async getActiveCompetition() {
        const data = await apiRequest<{ competition: Competition; group: CompetitionGroup }>(
          '/competitions/active'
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
  };
}
