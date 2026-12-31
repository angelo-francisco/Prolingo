/**
 * Pure platform-independent domain interfaces for Prolingo.
 * Designed for direct reuse in React Native (Expo) and alignment with Django REST Framework serializers.
 */

export type AvatarKey = 'lucas' | 'karenm' | 'owl' | 'morcela' | 'google';

export interface User {
  id: string;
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
  showPhotoInRanking: boolean;
}

export interface MasterySkill {
  id: string;
  label: string;
  percent: number;
}

export interface UserStats {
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
  weekDaysCompleted: boolean[]; // Mon (0) .. Sun (6)
  masterySkills: MasterySkill[];
}

export interface ActivityItem {
  id: string;
  kind: 'lesson' | 'xp' | 'level' | 'achievement' | 'mission' | 'league';
  message: string;
  timestampLabel: string;
  createdAt: string;
}

export type LessonNodeKind = 'lesson' | 'special' | 'boss';

export type LessonStatus = 'completed' | 'current' | 'locked';

export interface ConceptLessonStep {
  id: string;
  type: 'concept_lesson';
  prompt: string;
  description: string;
  highlightToken?: string;
  fileName: string;
  languageLabel: string;
  codeSnippet: string;
  steps: { title: string; body: string }[];
  conceptTag?: string;
  explanation: string;
}

export interface MultipleChoiceQuestion {
  id: string;
  type: 'multiple_choice';
  prompt: string;
  highlightToken?: string;
  codeSnippet?: string;
  options: { id: string; label: string }[];
  correctOptionId: string;
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface TrueFalseQuestion {
  id: string;
  type: 'true_false';
  prompt: string;
  statement?: string;
  codeSnippet?: string;
  correctValue: boolean;
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface FillBlankQuestion {
  id: string;
  type: 'fill_blank';
  prompt: string;
  codeTemplate: string; // Use "___" to represent the blank
  acceptedAnswers: string[];
  chips?: string[];
  hint: string;
  conceptTag?: string;
  explanation: string;
}

export interface MatchingPairItem {
  id: string;
  left: string;
  right: string;
}

export interface MatchingPairsQuestion {
  id: string;
  type: 'matching_pairs';
  prompt: string;
  pairs: MatchingPairItem[];
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface OrderingQuestion {
  id: string;
  type: 'ordering';
  prompt: string;
  subtitle?: string;
  items: { id: string; label: string }[];
  correctOrder: string[];
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface PredictOutputQuestion {
  id: string;
  type: 'predict_output';
  prompt: string;
  fileName: string;
  codeSnippet: string;
  highlightedLine?: number;
  options: { id: string; label: string }[];
  correctOptionId: string;
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface CodeTestCase {
  id: string;
  label: string;
  mustIncludeAll: string[];
}

export interface WriteCodeQuestion {
  id: string;
  type: 'write_code';
  prompt: string;
  subtitle?: string;
  fileName: string;
  starterCode: string;
  solutionExample: string;
  quickTokens: string[];
  tests: CodeTestCase[];
  isFinalChallenge?: boolean;
  hint?: string;
  conceptTag?: string;
  explanation: string;
}

export interface FixCodeQuestion {
  id: string;
  type: 'fix_code';
  prompt: string;
  fileName: string;
  buggyCode: string;
  errorLine: number;
  bugHint: string;
  solutionExample: string;
  quickTokens: string[];
  tests: CodeTestCase[];
  conceptTag?: string;
  explanation: string;
}

export interface JustifyAnswerQuestion {
  id: string;
  type: 'justify_answer';
  prompt: string;
  highlightToken?: string;
  placeholder?: string;
  requiredKeywords: string[];
  strengthMessage: string;
  improveMessage: string;
  conceptTag?: string;
  explanation: string;
}

export type Question =
  | ConceptLessonStep
  | MultipleChoiceQuestion
  | TrueFalseQuestion
  | FillBlankQuestion
  | MatchingPairsQuestion
  | OrderingQuestion
  | PredictOutputQuestion
  | WriteCodeQuestion
  | FixCodeQuestion
  | JustifyAnswerQuestion;

export interface Lesson {
  id: string;
  unitId: string;
  chapterId: string;
  order: number;
  title: string;
  shortLabel: string;
  description: string;
  codePreview: string;
  xpReward: number;
  kind: LessonNodeKind;
  estimatedMinutes: number;
  offset: 'center' | 'left' | 'right';
  learningObjectives?: string[];
  questions: Question[];
  status: LessonStatus;
}

export interface Unit {
  id: string;
  chapterId: string;
  order: number;
  title: string;
  lessons: Lesson[];
}

export interface Chapter {
  id: string;
  courseId: string;
  order: number;
  kicker: string;
  title: string;
  subtitle: string;
  queryTag: string;
  units: Unit[];
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  description: string;
  chapters: Chapter[];
}

export interface LessonAnswerRecord {
  questionId: string;
  isCorrect: boolean;
  attempts: number;
}

export interface LessonAttempt {
  id: string;
  userId: string;
  lessonId: string;
  startedAt: string;
  completedAt: string;
  correctCount: number;
  totalQuestions: number;
  earnedXp: number;
  durationSeconds: number;
  answers: LessonAnswerRecord[];
}

export type AchievementCategory = 'progresso' | 'ofensiva' | 'maestria' | 'competicao';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  icon: 'footprint' | 'flame' | 'network' | 'zap' | 'swords' | 'graduation' | 'scissors' | 'bug' | 'trophy';
  codeBadge: string;
  maxLevel: number;
  target: number;
}

export interface UserAchievement {
  achievementId: string;
  unlocked: boolean;
  currentProgress: number;
  currentLevel: number;
  unlockedAt?: string;
}

export type MissionCategory = 'daily' | 'weekly' | 'special';

export type MissionStatus = 'not_started' | 'in_progress' | 'claimable' | 'claimed';

export interface Mission {
  id: string;
  category: MissionCategory;
  title: string;
  description: string;
  xpReward: number;
  target: number;
  unitLabel: string;
  icon: 'footprint' | 'brain' | 'zap' | 'flame' | 'book' | 'network' | 'puzzle' | 'compass';
  badgeLabel?: string;
  expiresLabel?: string;
}

export interface UserMission {
  missionId: string;
  progress: number;
  status: MissionStatus;
  claimedAt?: string;
}

export type LeagueDivisionId =
  | 'bronze'
  | 'prata'
  | 'ouro'
  | 'platina'
  | 'esmeralda'
  | 'diamante'
  | 'mestre'
  | 'lenda';

export interface League {
  id: LeagueDivisionId;
  order: number;
  name: string;
  promotionCount: number;
  demotionCount: number;
  icon: 'shield' | 'award' | 'verified' | 'diamond' | 'hexagon' | 'medal' | 'flame';
}

export type MovementDirection = 'up' | 'down' | 'same';

export type CompetitiveZone = 'promotion' | 'safe' | 'demotion';

export interface CompetitionParticipant {
  userId: string;
  displayName: string;
  username: string;
  avatarKey: AvatarKey;
  photoURL?: string;
  weeklyXp: number;
  position: number;
  previousPosition: number;
  movement: MovementDirection;
  zone: CompetitiveZone;
  lastActiveAt: string; // Used for deterministic tie-breaking
  joinedGroupAt: string; // Secondary deterministic tie-breaker
  isCurrentUser: boolean;
}

export interface Competition {
  id: string;
  seasonLabel: string;
  startsAt: string;
  endsAt: string;
  status: 'active' | 'settled';
}

export interface CompetitionGroup {
  id: string;
  competitionId: string;
  leagueId: LeagueDivisionId;
  participants: CompetitionParticipant[];
  isNewGroup: boolean;
}

export interface CompetitionResolution {
  previousLeagueId: LeagueDivisionId;
  nextLeagueId: LeagueDivisionId;
  outcome: 'promoted' | 'maintained' | 'demoted';
  finalPosition: number;
  weeklyXpEarned: number;
}

export type RankingMetric = 'xp' | 'streak';

export interface GlobalLeaderboardEntry {
  userId: string;
  displayName: string;
  username: string;
  avatarKey: AvatarKey;
  photoURL?: string;
  totalXp: number;
  streakDays: number;
  position: number;
  isCurrentUser: boolean;
  updatedAt: string;
}

export interface GlobalLeaderboardResponse {
  sortBy: RankingMetric;
  entries: GlobalLeaderboardEntry[];
  totalUsers: number;
  currentUserEntry: GlobalLeaderboardEntry | null;
}

export interface OnboardingPreferences {
  dailyXpGoal: number;
  experienceLevel: 'beginner' | 'intermediate' | 'advanced';
  focusTrack: 'fundamentals' | 'logic_puzzles' | 'academic';
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthSession {
  userId: string;
  provider: 'email' | 'apple' | 'google' | 'github' | 'microsoft';
  tokens: AuthTokens;
  signedInAt: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  displayName: string;
  username: string;
  email: string;
  password: string;
}

export interface UpdateProfilePayload {
  displayName?: string;
  username?: string;
  avatarKey?: AvatarKey;
  photoURL?: string;
  dailyXpGoal?: number;
  notificationsEnabled?: boolean;
  soundEnabled?: boolean;
  showPhotoInRanking?: boolean;
}

export interface SubmitLessonResult {
  attempt: LessonAttempt;
  stats: UserStats;
  xpEarned: number;
  leveledUp: boolean;
  streakIncreased?: boolean;
  unlockedAchievements: string[];
  newlyClaimableMissions?: { id: string; title: string; xpReward: number }[];
}

export interface ClaimMissionResult {
  mission: UserMission;
  stats: UserStats;
  xpAwarded: number;
  leveledUp?: boolean;
  unlockedAchievements?: string[];
  newlyClaimableMissions?: { id: string; title: string; xpReward: number }[];
}

export interface EditorFolder {
  id: string;
  name: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface EditorFile {
  id: string;
  folderId: string;
  name: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface EditorWorkspace {
  folders: EditorFolder[];
  files: EditorFile[];
}

