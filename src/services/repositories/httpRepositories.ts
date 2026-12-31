import type { AppRepositories, UsernameAvailabilityResult } from './interfaces';
import { createApiClient } from '@/src/services/apiClient';
import type {
  Achievement,
  ActivityItem,
  AuthSession,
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
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';

/**
 * Django REST Framework HTTP repository adapter.
 * Switch VITE_DATA_SOURCE="http" once the Django backend is deployed to use these endpoints directly.
 */
export function createHttpRepositories(): AppRepositories {
  const api = createApiClient();

  return {
    auth: {
      getSession: () => api.get<AuthSession | null>('/auth/session/'),
      login: (payload) => api.post<{ session: AuthSession; user: User }>('/auth/token/', payload),
      loginWithProvider: (provider) =>
        api.post<{ session: AuthSession; user: User }>(`/auth/oauth/${provider}/`),
      register: (payload) =>
        api.post<{ session: AuthSession; user: User }>('/auth/register/', payload),
      logout: () => api.post<void>('/auth/logout/'),
    },

    user: {
      getProfile: () => api.get<User>('/users/me/'),
      getStats: () => api.get<UserStats>('/users/me/stats/'),
      getRecentActivity: () => api.get<ActivityItem[]>('/users/me/activity/'),
      checkUsernameAvailability: (username: string) =>
        api.get<UsernameAvailabilityResult>(
          `/users/username-availability/?username=${encodeURIComponent(username)}`
        ),
      updateProfile: (payload) => api.patch<User>('/users/me/', payload),
      completeOnboarding: (preferences) => api.post<User>('/users/me/onboarding/', preferences),
      resetDemoData: async () => undefined,
    },

    learning: {
      getCourse: () => api.get<Course>('/courses/prolog-essencial/'),
      getLessonById: (lessonId) => api.get<Lesson | null>(`/lessons/${lessonId}/`),
      submitLessonAttempt: (params) =>
        api.post<SubmitLessonResult>(`/lessons/${params.lessonId}/attempts/`, params),
      claimBonusNode: (lessonId) =>
        api.post<{ xpEarned: number; stats: UserStats }>(`/lessons/${lessonId}/claim-bonus/`),
      restoreHeart: () => api.post<UserStats>('/users/me/hearts/restore/'),
    },

    missions: {
      getMissions: () =>
        api.get<{ definitions: Mission[]; userMissions: UserMission[] }>('/missions/'),
      claimMissionReward: (missionId) =>
        api.post<ClaimMissionResult>(`/missions/${missionId}/claim/`),
    },

    achievements: {
      getAchievements: () =>
        api.get<{ definitions: Achievement[]; userAchievements: UserAchievement[] }>(
          '/achievements/'
        ),
    },

    competitions: {
      getGlobalLeaderboard: (sortBy) =>
        api.get<GlobalLeaderboardResponse>(
          `/leaderboard/global/?sortBy=${encodeURIComponent(sortBy)}`
        ),
      getActiveCompetition: () =>
        api.get<{ competition: Competition; group: CompetitionGroup }>('/competitions/active/'),
      assignNewGroup: () => api.post<CompetitionGroup>('/competitions/assign-group/'),
      toggleNewGroupPreview: () => api.get<CompetitionGroup>('/competitions/active/group/'),
      simulateEndOfWeek: () =>
        api.post<{
          resolution: CompetitionResolution;
          group: CompetitionGroup;
          competition: Competition;
        }>('/competitions/active/settle/'),
      sendChallenge: (targetUsername) =>
        api.post<{ sent: boolean; message: string }>('/competitions/challenges/', {
          target_username: targetUsername,
        }),
    },

    editor: {
      getWorkspace: () => api.get<EditorWorkspace>('/editor/workspace/'),
      createFolder: (name) => api.post<EditorFolder>('/editor/folders/', { name }),
      renameFolder: (folderId, name) =>
        api.patch<EditorFolder>(`/editor/folders/${folderId}/`, { name }),
      deleteFolder: (folderId) =>
        api.delete<{ deletedFolderId: string; deletedFileIds: string[] }>(
          `/editor/folders/${folderId}/`
        ),
      createFile: (params) => api.post<EditorFile>('/editor/files/', params),
      updateFile: (fileId, payload) =>
        api.patch<EditorFile>(`/editor/files/${fileId}/`, payload),
      deleteFile: (fileId) =>
        api.delete<{ deletedFileId: string }>(`/editor/files/${fileId}/`),
      getCompilerSettings: () => api.get<CompilerSettings>('/editor/settings/'),
      updateCompilerSettings: (settings) =>
        api.patch<CompilerSettings>('/editor/settings/', settings),
    },
  };
}
