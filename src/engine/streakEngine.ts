/**
 * Pure calendar-based streak and weekly activity engine.
 * Shared across Express API, Firestore repositories, and mock mode.
 * Week days are indexed Monday (0) through Sunday (6).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function toUtcDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekdayIndexMondayFirst(date: Date): number {
  const jsDay = date.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function getStartOfCurrentWeekUtc(now: Date): Date {
  const weekdayIdx = getWeekdayIndexMondayFirst(now);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - weekdayIdx));
}

function parseTimestamp(iso: string | undefined): Date | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms);
}

function diffCalendarDaysUtc(earlierKey: string, laterKey: string): number {
  const [ey, em, ed] = earlierKey.split('-').map(Number);
  const [ly, lm, ld] = laterKey.split('-').map(Number);
  const earlierMs = Date.UTC(ey, em - 1, ed);
  const laterMs = Date.UTC(ly, lm - 1, ld);
  return Math.round((laterMs - earlierMs) / DAY_MS);
}

export interface StreakSnapshotInput {
  lessonTimestamps: string[];
  storedStreakDays: number;
  storedLongestStreakDays: number;
  now?: Date;
}

export interface StreakSnapshotResult {
  effectiveStreakDays: number;
  longestStreakDays: number;
  weekDaysCompleted: boolean[];
  studiedToday: boolean;
  lastLessonDayKey: string | null;
}

/**
 * Computes the true current streak and Monday-to-Sunday completion strip
 * from completed lesson activity timestamps (no stale days from previous weeks).
 */
export function computeStreakSnapshot({
  lessonTimestamps,
  storedStreakDays,
  storedLongestStreakDays,
  now = new Date(),
}: StreakSnapshotInput): StreakSnapshotResult {
  const todayKey = toUtcDayKey(now);
  const weekStart = getStartOfCurrentWeekUtc(now);
  const weekStartMs = weekStart.getTime();
  const weekEndMs = weekStartMs + 7 * DAY_MS;

  const weekDaysCompleted: boolean[] = [false, false, false, false, false, false, false];
  const dayKeys = new Set<string>();

  for (const ts of lessonTimestamps) {
    const parsed = parseTimestamp(ts);
    if (!parsed) continue;
    dayKeys.add(toUtcDayKey(parsed));
    const ms = parsed.getTime();
    if (ms >= weekStartMs && ms < weekEndMs) {
      weekDaysCompleted[getWeekdayIndexMondayFirst(parsed)] = true;
    }
  }

  const sortedKeys = Array.from(dayKeys).sort();
  const lastLessonDayKey = sortedKeys.length > 0 ? sortedKeys[sortedKeys.length - 1] : null;
  const studiedToday = dayKeys.has(todayKey);

  // Count consecutive days ending at today (or yesterday if not studied yet today)
  let computedStreak = 0;
  if (lastLessonDayKey) {
    const gapToToday = diffCalendarDaysUtc(lastLessonDayKey, todayKey);
    if (gapToToday <= 1) {
      let cursor = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (studiedToday ? 0 : 1))
      );
      while (dayKeys.has(toUtcDayKey(cursor))) {
        computedStreak += 1;
        cursor = new Date(cursor.getTime() - DAY_MS);
      }
    }
  }

  // If the user has an active stored streak older than the 50-activity window, preserve it
  // strictly when lastLessonDayKey proves they studied today or yesterday.
  let effectiveStreakDays = 0;
  if (lastLessonDayKey) {
    const gapToToday = diffCalendarDaysUtc(lastLessonDayKey, todayKey);
    if (gapToToday <= 1) {
      effectiveStreakDays = Math.max(computedStreak, storedStreakDays);
    }
  } else {
    // No lesson timestamps yet: trust 0 (fresh user or reset)
    effectiveStreakDays = 0;
  }

  const longestStreakDays = Math.max(storedLongestStreakDays, effectiveStreakDays);

  return {
    effectiveStreakDays,
    longestStreakDays,
    weekDaysCompleted,
    studiedToday,
    lastLessonDayKey,
  };
}

export interface StreakUpdateResult {
  streakDays: number;
  longestStreakDays: number;
  weekDaysCompleted: boolean[];
  streakIncreased: boolean;
}

/**
 * Computes updated streak values upon completing a lesson right now.
 * streakIncreased is TRUE ONLY on the first completed lesson of the day.
 */
export function computeStreakOnLessonComplete(input: StreakSnapshotInput): StreakUpdateResult {
  const now = input.now ?? new Date();
  const before = computeStreakSnapshot({ ...input, now });
  const todayIdx = getWeekdayIndexMondayFirst(now);
  const weekDaysCompleted = [...before.weekDaysCompleted];
  weekDaysCompleted[todayIdx] = true;

  if (before.studiedToday) {
    const streakDays = Math.max(1, before.effectiveStreakDays);
    return {
      streakDays,
      longestStreakDays: Math.max(before.longestStreakDays, streakDays),
      weekDaysCompleted,
      streakIncreased: false,
    };
  }

  const streakDays = before.effectiveStreakDays + 1;
  return {
    streakDays,
    longestStreakDays: Math.max(before.longestStreakDays, streakDays),
    weekDaysCompleted,
    streakIncreased: true,
  };
}
