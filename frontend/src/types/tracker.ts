export type TaskPriority = 'standard' | 'tactical' | 'critical';

export type TaskCategory = 'Mission' | 'Training' | 'Work' | 'Personal';

export type WaterUnit = 'ml' | 'L';

export type GoalHorizon = 'short' | 'long';

export interface TrackerGoal {
  id: string;
  title: string;
  horizon: GoalHorizon;
  targetDate?: string;
  progress: number; // 0..100
  completed: boolean;
  createdAt: string;
}

export interface TrackerTask {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  priority: TaskPriority;
  category: TaskCategory;
  completed: boolean;
  createdAt: string;
}

export interface UserProfile {
  name: string;
  email: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface TimerState {
  label: string;
  durationMinutes: number;
  endTimeMs: number | null;
  remainingMs: number;
  running: boolean;
}

export interface TrackerState {
  tasks: TrackerTask[];
  goals: TrackerGoal[];
  waterGoalMl: number;
  waterUnit: WaterUnit;
  waterByDateMl: Record<string, number>;
  /**
   * Per-date user decision on whether to consider that day's streak.
   * Defaults to true when undefined; false means the user opted out of counting that day.
   */
  streakConsiderByDate: Record<string, boolean>;
}

export interface StreakSummary {
  currentStreak: number;
  bestStreak: number;
  todayCompletedCount: number;
  todayTaskRequirementMet: boolean;
  todayConsidered: boolean;
  todayCounted: boolean;
  rankTitle: string;
  nextRankTitle: string | null;
  daysToNextRank: number;
}
