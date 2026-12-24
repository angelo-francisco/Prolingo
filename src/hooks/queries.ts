import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repositories } from '@/src/services/repositories';
import type {
  LessonAnswerRecord,
  OnboardingPreferences,
  RankingMetric,
  UpdateProfilePayload,
} from '@/src/types/domain';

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
} as const;

export function useUserProfile() {
  return useQuery({
    queryKey: QUERY_KEYS.profile,
    queryFn: () => repositories.user.getProfile(),
  });
}

export function useUserStats() {
  return useQuery({
    queryKey: QUERY_KEYS.stats,
    queryFn: () => repositories.user.getStats(),
  });
}

export function useRecentActivity() {
  return useQuery({
    queryKey: QUERY_KEYS.activity,
    queryFn: () => repositories.user.getRecentActivity(),
  });
}

export function useCourse() {
  return useQuery({
    queryKey: QUERY_KEYS.course,
    queryFn: () => repositories.learning.getCourse(),
  });
}

export function useLesson(lessonId: string | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.lesson(lessonId ?? ''),
    queryFn: () => repositories.learning.getLessonById(lessonId ?? ''),
    enabled: Boolean(lessonId),
  });
}

export function useMissions() {
  return useQuery({
    queryKey: QUERY_KEYS.missions,
    queryFn: () => repositories.missions.getMissions(),
  });
}

export function useAchievements() {
  return useQuery({
    queryKey: QUERY_KEYS.achievements,
    queryFn: () => repositories.achievements.getAchievements(),
  });
}

export function useActiveCompetition() {
  return useQuery({
    queryKey: QUERY_KEYS.competition,
    queryFn: () => repositories.competitions.getActiveCompetition(),
  });
}

export function useGlobalLeaderboard(sortBy: RankingMetric) {
  return useQuery({
    queryKey: QUERY_KEYS.globalLeaderboard(sortBy),
    queryFn: () => repositories.competitions.getGlobalLeaderboard(sortBy),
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
    onSuccess: () => {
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.course });
      void qc.invalidateQueries({ queryKey: QUERY_KEYS.stats });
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
