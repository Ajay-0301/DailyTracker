import type { StreakSummary, TrackerGoal, TrackerState, TrackerTask, UserProfile } from '../types/tracker';

const SESSION_KEY = 'dailytracker_session_v1';
const DATA_KEY_PREFIX = 'dailytracker_data_v1_';

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(y, m - 1, d + delta);
  return toDateKey(next);
}

export function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function loadSession(): UserProfile | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && typeof parsed.email === 'string' && parsed.email.trim()) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(user: UserProfile | null): void {
  try {
    if (!user) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function getStorageKeyForUser(email: string): string {
  return `${DATA_KEY_PREFIX}${email.trim().toLowerCase()}`;
}

export function createInitialTrackerState(): TrackerState {
  const today = getTodayKey();
  const yesterday = addDays(today, -1);

  const seedTasks: TrackerTask[] = [
    {
      id: 'seed-1',
      title: 'Review daily priority objectives',
      date: today,
      priority: 'critical',
      category: 'Mission',
      completed: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-2',
      title: '30-minute physical conditioning',
      date: today,
      priority: 'tactical',
      category: 'Training',
      completed: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-3',
      title: 'Night patrol systems check',
      date: yesterday,
      priority: 'standard',
      category: 'Work',
      completed: true,
      createdAt: new Date().toISOString(),
    },
  ];

  const seedGoals: TrackerGoal[] = [
    {
      id: 'goal-short-1',
      title: 'Maintain a 7-day task streak',
      horizon: 'short',
      targetDate: addDays(today, 7),
      progress: 25,
      completed: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'goal-long-1',
      title: 'Complete quarterly personal mastery target',
      horizon: 'long',
      targetDate: addDays(today, 90),
      progress: 25,
      completed: false,
      createdAt: new Date().toISOString(),
    },
  ];

  return {
    tasks: seedTasks,
    goals: seedGoals,
    waterGoalMl: 2500,
    waterUnit: 'ml',
    waterByDateMl: {
      [today]: 500,
    },
    streakConsiderByDate: {
      [today]: true,
    },
  };
}

export function loadTrackerState(email: string): TrackerState {
  try {
    const raw = localStorage.getItem(getStorageKeyForUser(email));
    if (!raw) return createInitialTrackerState();
    const parsed = JSON.parse(raw) as Partial<TrackerState>;
    return {
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      waterGoalMl: typeof parsed.waterGoalMl === 'number' && parsed.waterGoalMl > 0 ? parsed.waterGoalMl : 2500,
      waterUnit: parsed.waterUnit === 'L' ? 'L' : 'ml',
      waterByDateMl: parsed.waterByDateMl && typeof parsed.waterByDateMl === 'object' ? parsed.waterByDateMl : {},
      streakConsiderByDate:
        parsed.streakConsiderByDate && typeof parsed.streakConsiderByDate === 'object'
          ? parsed.streakConsiderByDate
          : {},
    };
  } catch {
    return createInitialTrackerState();
  }
}

export function saveTrackerState(email: string, state: TrackerState): void {
  try {
    localStorage.setItem(getStorageKeyForUser(email), JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

const RANK_TIERS: Array<{ minDays: number; title: string }> = [
  { minDays: 30, title: 'Batcomputer Prime' },
  { minDays: 15, title: 'Dark Knight' },
  { minDays: 8, title: 'Shadow Detective' },
  { minDays: 4, title: 'Night Patroller' },
  { minDays: 0, title: 'Gotham Watch' },
];

function getRankInfo(streakDays: number): {
  rankTitle: string;
  nextRankTitle: string | null;
  daysToNextRank: number;
} {
  for (let i = 0; i < RANK_TIERS.length; i += 1) {
    const tier = RANK_TIERS[i];
    if (streakDays >= tier.minDays) {
      const nextTier = i > 0 ? RANK_TIERS[i - 1] : null;
      return {
        rankTitle: tier.title,
        nextRankTitle: nextTier ? nextTier.title : null,
        daysToNextRank: nextTier ? Math.max(0, nextTier.minDays - streakDays) : 0,
      };
    }
  }
  return { rankTitle: 'Gotham Watch', nextRankTitle: 'Night Patroller', daysToNextRank: 4 };
}

/**
 * Computes current & best streak using the mandatory 1-completed-task rule
 * and per-day user opt-in/opt-out (`streakConsiderByDate`).
 * Days explicitly marked `false` are skipped (excluded) without breaking prior consecutive days.
 */
export function computeStreakSummary(state: TrackerState, todayKey = getTodayKey()): StreakSummary {
  const completedByDate = new Map<string, number>();
  for (const task of state.tasks) {
    if (task.completed) {
      completedByDate.set(task.date, (completedByDate.get(task.date) ?? 0) + 1);
    }
  }

  const isConsidered = (dateKey: string): boolean => state.streakConsiderByDate[dateKey] !== false;
  const isQualified = (dateKey: string): boolean => (completedByDate.get(dateKey) ?? 0) >= 1 && isConsidered(dateKey);

  const todayCompletedCount = completedByDate.get(todayKey) ?? 0;
  const todayTaskRequirementMet = todayCompletedCount >= 1;
  const todayConsidered = isConsidered(todayKey);
  const todayCounted = todayTaskRequirementMet && todayConsidered;

  // Compute current streak walking backwards from today (up to 365 days).
  // Today doesn't break yesterday's streak if still pending or excluded by the user.
  let currentStreak = 0;
  if (todayCounted) {
    currentStreak += 1;
  }

  let cursor = addDays(todayKey, -1);
  for (let step = 0; step < 365; step += 1) {
    if (!isConsidered(cursor)) {
      // User opted out of considering this day; skip over it without breaking streak.
      cursor = addDays(cursor, -1);
      continue;
    }
    if (isQualified(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  // Compute best streak across all recorded dates (plus today)
  const allDates = new Set<string>([todayKey, ...completedByDate.keys(), ...Object.keys(state.streakConsiderByDate)]);
  const sortedDates = Array.from(allDates).sort();
  let bestStreak = currentStreak;

  if (sortedDates.length > 0) {
    const startKey = sortedDates[0];
    let run = 0;
    let scanKey = startKey;
    const maxSpan = 730;
    for (let i = 0; i < maxSpan; i += 1) {
      if (scanKey > todayKey) break;
      if (!isConsidered(scanKey)) {
        scanKey = addDays(scanKey, 1);
        continue;
      }
      if (isQualified(scanKey)) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else if (scanKey !== todayKey) {
        run = 0;
      }
      scanKey = addDays(scanKey, 1);
    }
  }

  const rank = getRankInfo(currentStreak);

  return {
    currentStreak,
    bestStreak,
    todayCompletedCount,
    todayTaskRequirementMet,
    todayConsidered,
    todayCounted,
    ...rank,
  };
}

export function formatWaterAmount(ml: number, unit: 'ml' | 'L'): string {
  if (unit === 'L') {
    const liters = Math.round((ml / 1000) * 100) / 100;
    return `${liters} L`;
  }
  return `${Math.round(ml)} ml`;
}
