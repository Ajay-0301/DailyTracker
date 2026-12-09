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

export type FitnessPostType = 'workout' | 'meal';

export type SquadMemberRole = 'admin' | 'member';

export interface SquadMember {
  id: string; // normalized lowercase email or member id
  name: string;
  role?: SquadMemberRole;
}

export interface FitnessPost {
  id: string;
  groupId?: string;
  groupName?: string;
  verified?: boolean;
  type: FitnessPostType;
  title: string;
  details: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  durationMin?: number;
  date: string; // YYYY-MM-DD
  createdAt: string;
  authorId: string;
  authorName: string;
  photoDataUrl?: string;
  approvals: string[]; // member ids (excluding author) who approved this proof
}

export interface SquadChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  edited?: boolean;
}

export interface FitnessGroup {
  id: string;
  code: string;
  name: string;
  createdAt: string;
  members: SquadMember[];
  posts: FitnessPost[];
  messages: SquadChatMessage[];
}

export interface AiMealSuggestion {
  title: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  details?: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageDataUrl?: string;
  mealSuggestion?: AiMealSuggestion;
  createdAt: string;
}
