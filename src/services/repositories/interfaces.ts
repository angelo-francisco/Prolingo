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
  LessonAnswerRecord,
  LoginPayload,
  Mission,
  OnboardingPreferences,
  RankingMetric,
  RegisterPayload,
  SubmitLessonResult,
  UpdateProfilePayload,
  User,
  UserAchievement,
  UserMission,
  UserStats,
} from '@/src/types/domain';
import type { CompilerSettings } from '@/src/lib/editor/compilerSettings';

/**
 * Repository contracts isolating business logic and UI from mock data vs HTTP DRF backend.
 */
export interface AuthRepository {
  getSession(): Promise<AuthSession | null>;
  login(payload: LoginPayload): Promise<{ session: AuthSession; user: User }>;
  loginWithProvider(
    provider: 'apple' | 'google' | 'github' | 'microsoft'
  ): Promise<{ session: AuthSession; user: User }>;
  register(payload: RegisterPayload): Promise<{ session: AuthSession; user: User }>;
  logout(): Promise<void>;
}

export interface UsernameAvailabilityResult {
  username: string;
  available: boolean;
  isCurrent: boolean;
  reason?: 'invalid' | 'taken';
}

export interface UserRepository {
  getProfile(): Promise<User>;
  getStats(): Promise<UserStats>;
  getRecentActivity(): Promise<ActivityItem[]>;
  checkUsernameAvailability(username: string): Promise<UsernameAvailabilityResult>;
  updateProfile(payload: UpdateProfilePayload): Promise<User>;
  completeOnboarding(preferences: OnboardingPreferences): Promise<User>;
  resetDemoData(): Promise<void>;
}

export interface LearningRepository {
  getCourse(): Promise<Course>;
  getLessonById(lessonId: string): Promise<Lesson | null>;
  submitLessonAttempt(params: {
    lessonId: string;
    answers: LessonAnswerRecord[];
    durationSeconds: number;
  }): Promise<SubmitLessonResult>;
  claimBonusNode(lessonId: string): Promise<{ xpEarned: number; stats: UserStats }>;
  restoreHeart(): Promise<UserStats>;
}

export interface MissionRepository {
  getMissions(): Promise<{ definitions: Mission[]; userMissions: UserMission[] }>;
  claimMissionReward(missionId: string): Promise<ClaimMissionResult>;
}

export interface AchievementRepository {
  getAchievements(): Promise<{ definitions: Achievement[]; userAchievements: UserAchievement[] }>;
}

export interface CompetitionRepository {
  getGlobalLeaderboard(sortBy: RankingMetric): Promise<GlobalLeaderboardResponse>;
  getActiveCompetition(): Promise<{ competition: Competition; group: CompetitionGroup }>;
  assignNewGroup(): Promise<CompetitionGroup>;
  toggleNewGroupPreview(showEmpty: boolean): Promise<CompetitionGroup>;
  simulateEndOfWeek(): Promise<{ resolution: CompetitionResolution; group: CompetitionGroup; competition: Competition }>;
  sendChallenge(targetUsername: string): Promise<{ sent: boolean; message: string }>;
}

export interface EditorRepository {
  getWorkspace(): Promise<EditorWorkspace>;
  createFolder(name: string): Promise<EditorFolder>;
  renameFolder(folderId: string, name: string): Promise<EditorFolder>;
  deleteFolder(folderId: string): Promise<{ deletedFolderId: string; deletedFileIds: string[] }>;
  createFile(params: { folderId: string; name: string; content?: string }): Promise<EditorFile>;
  updateFile(
    fileId: string,
    payload: { folderId?: string; name?: string; content?: string }
  ): Promise<EditorFile>;
  deleteFile(fileId: string): Promise<{ deletedFileId: string }>;
  getCompilerSettings(): Promise<CompilerSettings>;
  updateCompilerSettings(settings: CompilerSettings): Promise<CompilerSettings>;
}

export interface AppRepositories {
  auth: AuthRepository;
  user: UserRepository;
  learning: LearningRepository;
  missions: MissionRepository;
  achievements: AchievementRepository;
  competitions: CompetitionRepository;
  editor: EditorRepository;
}
