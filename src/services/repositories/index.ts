import { APP_CONFIG } from '@/src/config/env';
import type { AppRepositories } from './interfaces';

function createLazyRepositories(loader: () => Promise<AppRepositories>): AppRepositories {
  let instancePromise: Promise<AppRepositories> | null = null;
  const resolveRepo = () => {
    if (!instancePromise) {
      instancePromise = loader();
    }
    return instancePromise;
  };

  return {
    auth: {
      getSession: async () => (await resolveRepo()).auth.getSession(),
      login: async (p) => (await resolveRepo()).auth.login(p),
      loginWithProvider: async (p) => (await resolveRepo()).auth.loginWithProvider(p),
      register: async (p) => (await resolveRepo()).auth.register(p),
      logout: async () => (await resolveRepo()).auth.logout(),
    },
    user: {
      getProfile: async () => (await resolveRepo()).user.getProfile(),
      getStats: async () => (await resolveRepo()).user.getStats(),
      getRecentActivity: async () => (await resolveRepo()).user.getRecentActivity(),
      checkUsernameAvailability: async (username) =>
        (await resolveRepo()).user.checkUsernameAvailability(username),
      updateProfile: async (p) => (await resolveRepo()).user.updateProfile(p),
      completeOnboarding: async (p) => (await resolveRepo()).user.completeOnboarding(p),
      resetDemoData: async () => (await resolveRepo()).user.resetDemoData(),
    },
    learning: {
      getCourse: async () => (await resolveRepo()).learning.getCourse(),
      getLessonById: async (id) => (await resolveRepo()).learning.getLessonById(id),
      submitLessonAttempt: async (p) => (await resolveRepo()).learning.submitLessonAttempt(p),
      claimBonusNode: async (id) => (await resolveRepo()).learning.claimBonusNode(id),
      restoreHeart: async () => (await resolveRepo()).learning.restoreHeart(),
    },
    missions: {
      getMissions: async () => (await resolveRepo()).missions.getMissions(),
      claimMissionReward: async (id) => (await resolveRepo()).missions.claimMissionReward(id),
    },
    achievements: {
      getAchievements: async () => (await resolveRepo()).achievements.getAchievements(),
    },
    competitions: {
      getGlobalLeaderboard: async (s) => (await resolveRepo()).competitions.getGlobalLeaderboard(s),
      getActiveCompetition: async () => (await resolveRepo()).competitions.getActiveCompetition(),
      assignNewGroup: async () => (await resolveRepo()).competitions.assignNewGroup(),
      toggleNewGroupPreview: async (b) =>
        (await resolveRepo()).competitions.toggleNewGroupPreview(b),
      simulateEndOfWeek: async () => (await resolveRepo()).competitions.simulateEndOfWeek(),
      sendChallenge: async (u) => (await resolveRepo()).competitions.sendChallenge(u),
    },
  };
}

export const repositories: AppRepositories =
  APP_CONFIG.dataSource === 'http'
    ? createLazyRepositories(() =>
        import('./httpRepositories').then((m) => m.createHttpRepositories())
      )
    : APP_CONFIG.dataSource === 'mock'
      ? createLazyRepositories(() =>
          import('./mockRepositories').then((m) => m.createMockRepositories())
        )
      : APP_CONFIG.dataSource === 'firebase'
        ? createLazyRepositories(() =>
            import('./firebaseRepositories').then((m) => m.createFirebaseRepositories())
          )
        : createLazyRepositories(() =>
            import('./apiRepositories').then((m) => m.createApiRepositories())
          );
