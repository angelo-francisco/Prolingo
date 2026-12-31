import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repositories } from '@/src/services/repositories';
import { useAuthStore } from '@/src/stores/authStore';
import type {
  EditorWorkspace,
  LessonAnswerRecord,
  OnboardingPreferences,
  RankingMetric,
  UpdateProfilePayload,
} from '@/src/types/domain';
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';

export const QUERY_KEYS = {
  profile: ['user', 'profile'] as const,
  stats: ['user', 'stats'] as const,
  activity: ['user', 'activity'] as const,
  course: ['learning', 'course'] as const,
  lesson: (lessonId: string) => ['learning', 'lesson', lessonId] as const,
  missions: ['missions'] as const,
  achievements: ['achievements'] as const,
  competition: ['competition', 'active'] as const,
  globalLeaderboardRoot: ['leaderboard'] as const,
  globalLeaderboard: (sortBy: RankingMetric) => ['leaderboard', 'global', sortBy] as const,
  editorWorkspace: ['editor', 'workspace'] as const,
  editorSettings: ['editor', 'settings'] as const,
} as const;

export function useUserProfile() {
  return useQuery({
    queryKey: QUERY_KEYS.profile,
    queryFn: () => repositories.user.getProfile(),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });
}

export function useUserStats() {
  return useQuery({
    queryKey: QUERY_KEYS.stats,
    queryFn: () => repositories.user.getStats(),
    staleTime: 25_000,
    gcTime: 10 * 60_000,
  });
}

export function useRecentActivity() {
  return useQuery({
    queryKey: QUERY_KEYS.activity,
    queryFn: () => repositories.user.getRecentActivity(),
    staleTime: 30_000,
    gcTime: 10 * 60_000,
  });
}

export function useCourse() {
  return useQuery({
    queryKey: QUERY_KEYS.course,
    queryFn: () => repositories.learning.getCourse(),
    staleTime: 45_000,
    gcTime: 10 * 60_000,
  });
}

export function useLesson(lessonId: string | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.lesson(lessonId ?? ''),
    queryFn: () => repositories.learning.getLessonById(lessonId ?? ''),
    enabled: Boolean(lessonId),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });
}

export function useMissions() {
  return useQuery({
    queryKey: QUERY_KEYS.missions,
    queryFn: () => repositories.missions.getMissions(),
    staleTime: 30_000,
    gcTime: 10 * 60_000,
  });
}

export function useAchievements() {
  return useQuery({
    queryKey: QUERY_KEYS.achievements,
    queryFn: () => repositories.achievements.getAchievements(),
    staleTime: 45_000,
    gcTime: 10 * 60_000,
  });
}

export function useActiveCompetition() {
  return useQuery({
    queryKey: QUERY_KEYS.competition,
    queryFn: () => repositories.competitions.getActiveCompetition(),
    staleTime: 30_000,
    gcTime: 10 * 60_000,
  });
}

export function useGlobalLeaderboard(sortBy: RankingMetric) {
  return useQuery({
    queryKey: QUERY_KEYS.globalLeaderboard(sortBy),
    queryFn: () => repositories.competitions.getGlobalLeaderboard(sortBy),
    staleTime: 25_000,
    gcTime: 10 * 60_000,
    placeholderData: (previousData) => previousData,
  });
}

export function useUpdateProfileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => repositories.user.updateProfile(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.profile });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.globalLeaderboardRoot });
    },
  });
}

export function useCompleteOnboardingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prefs: OnboardingPreferences) => repositories.user.completeOnboarding(prefs),
    onSuccess: (updatedUser) => {
      if (updatedUser) {
        qc.setQueryData(QUERY_KEYS.profile, updatedUser);
      }
      useAuthStore.getState().setOnboardingCompletedHint(true);
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.profile });
    },
  });
}

export function useSubmitLessonMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      lessonId: string;
      answers: LessonAnswerRecord[];
      durationSeconds: number;
    }) => repositories.learning.submitLessonAttempt(params),
    onSuccess: (data) => {
      qc.setQueryData(QUERY_KEYS.stats, data.stats);
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.course });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.missions });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.achievements });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.globalLeaderboardRoot });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.activity });
    },
  });
}

export function useClaimBonusMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lessonId: string) => repositories.learning.claimBonusNode(lessonId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.course });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.stats });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.missions });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.globalLeaderboardRoot });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.activity });
    },
  });
}

export function useClaimMissionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (missionId: string) => repositories.missions.claimMissionReward(missionId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.missions });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.stats });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.achievements });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.globalLeaderboardRoot });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.activity });
    },
  });
}

export function useToggleNewGroupMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (showEmpty: boolean) => repositories.competitions.toggleNewGroupPreview(showEmpty),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
    },
  });
}

export function useSimulateWeekEndMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => repositories.competitions.simulateEndOfWeek(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.competition });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.stats });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.activity });
    },
  });
}

export function useSendChallengeMutation() {
  return useMutation({
    mutationFn: (targetUsername: string) => repositories.competitions.sendChallenge(targetUsername),
  });
}

export function useResetDemoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => repositories.user.resetDemoData(),
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}

export function useEditorWorkspace() {
  return useQuery({
    queryKey: QUERY_KEYS.editorWorkspace,
    queryFn: () => repositories.editor.getWorkspace(),
    staleTime: 60_000,
    gcTime: 10 * 60_000,
  });
}

export function useCreateEditorFolderMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => repositories.editor.createFolder(name),
    onSuccess: (created) => {
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old ? { ...old, folders: [...old.folders, created] } : { folders: [created], files: [] }
      );
    },
  });
}

export function useRenameEditorFolderMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ folderId, name }: { folderId: string; name: string }) =>
      repositories.editor.renameFolder(folderId, name),
    onSuccess: (updated) => {
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old
          ? {
              ...old,
              folders: old.folders.map((f) => (f.id === updated.id ? updated : f)),
            }
          : old
      );
    },
  });
}

export function useDeleteEditorFolderMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (folderId: string) => repositories.editor.deleteFolder(folderId),
    onSuccess: ({ deletedFolderId, deletedFileIds }) => {
      const removed = new Set(deletedFileIds);
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old
          ? {
              folders: old.folders.filter((f) => f.id !== deletedFolderId),
              files: old.files.filter((f) => !removed.has(f.id)),
            }
          : old
      );
    },
  });
}

export function useCreateEditorFileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { folderId: string; name: string; content?: string }) =>
      repositories.editor.createFile(params),
    onSuccess: (created) => {
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old
          ? {
              ...old,
              files: [...old.files, created].sort((a, b) => a.name.localeCompare(b.name)),
            }
          : { folders: [], files: [created] }
      );
    },
  });
}

export function useUpdateEditorFileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      fileId,
      payload,
    }: {
      fileId: string;
      payload: { folderId?: string; name?: string; content?: string };
    }) => repositories.editor.updateFile(fileId, payload),
    onSuccess: (updated) => {
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old
          ? {
              ...old,
              files: old.files
                .map((f) => (f.id === updated.id ? updated : f))
                .sort((a, b) => a.name.localeCompare(b.name)),
            }
          : old
      );
    },
  });
}

export function useDeleteEditorFileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => repositories.editor.deleteFile(fileId),
    onSuccess: ({ deletedFileId }) => {
      qc.setQueryData<EditorWorkspace>(QUERY_KEYS.editorWorkspace, (old) =>
        old
          ? {
              ...old,
              files: old.files.filter((f) => f.id !== deletedFileId),
            }
          : old
      );
    },
  });
}

export function useEditorCompilerSettings() {
  const isSignedIn = useAuthStore((s) => Boolean(s.session));
  return useQuery({
    queryKey: QUERY_KEYS.editorSettings,
    queryFn: () => repositories.editor.getCompilerSettings(),
    enabled: isSignedIn,
    staleTime: 60_000,
    gcTime: 15 * 60_000,
  });
}

export function useUpdateEditorCompilerSettingsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: CompilerSettings) =>
      repositories.editor.updateCompilerSettings(settings),
    onSuccess: (saved) => {
      qc.setQueryData<CompilerSettings>(QUERY_KEYS.editorSettings, saved);
    },
  });
}
