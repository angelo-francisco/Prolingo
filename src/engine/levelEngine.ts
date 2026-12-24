/**
 * Pure progression engine for XP, levels, and formatted numbers.
 */
export function calculateLevelFromXp(totalXp: number): number {
  if (totalXp < 0) return 1;
  return Math.max(1, Math.floor(totalXp / 350) + 1);
}

export function getXpProgressWithinLevel(totalXp: number): {
  level: number;
  currentLevelXp: number;
  xpForNextLevel: number;
  percent: number;
} {
  const level = calculateLevelFromXp(totalXp);
  const floor = (level - 1) * 350;
  const currentLevelXp = totalXp - floor;
  const xpForNextLevel = 350;
  const percent = Math.min(100, Math.round((currentLevelXp / xpForNextLevel) * 100));
  return { level, currentLevelXp, xpForNextLevel, percent };
}

export function formatLearningTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}min`;
}

export function formatNumberPt(value: number): string {
  return value.toLocaleString('pt-PT');
}
