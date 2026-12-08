import type {
  AiChatMessage,
  AppNotification,
  FitnessGroup,
  FitnessPost,
  FitnessPostType,
  GoalHorizon,
  SquadChatMessage,
  SquadMemberRole,
  TaskCategory,
  TaskPriority,
  TimerState,
  TrackerGoal,
  TrackerState,
  TrackerTask,
  UserProfile,
  WaterUnit,
} from '../types/tracker';

const TOKEN_KEY = 'dailytracker_token_v1';
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_KEY);
      return;
    }
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new Error('Cannot reach backend server. Ensure the backend and MongoDB are running.');
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export const authApi = {
  signup(input: { name: string; email: string; password: string }) {
    return apiRequest<{ token: string; user: UserProfile & { id: string } }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<{ token: string; user: UserProfile & { id: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  googleLogin(payload: { credential?: string; code?: string }) {
    return apiRequest<{ token: string; user: UserProfile & { id: string } }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me() {
    return apiRequest<{ user: UserProfile & { id: string } }>('/api/auth/me');
  },
};

export const trackerApi = {
  bootstrap() {
    return apiRequest<{
      trackerState: TrackerState;
      notifications: AppNotification[];
      timer: TimerState;
      squadStreak: number;
    }>('/api/tracker/bootstrap');
  },
};

export const tasksApi = {
  create(input: { title: string; date: string; priority: TaskPriority; category: TaskCategory }) {
    return apiRequest<{ task: TrackerTask }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  toggle(taskId: string, completed: boolean) {
    return apiRequest<{ task: TrackerTask }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    });
  },
  remove(taskId: string) {
    return apiRequest<{ deletedId: string }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
  },
};

export const goalsApi = {
  create(input: { title: string; horizon: GoalHorizon; targetDate?: string }) {
    return apiRequest<{ goal: TrackerGoal }>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  update(goalId: string, patch: { progress?: number; completed?: boolean }) {
    return apiRequest<{ goal: TrackerGoal }>(`/api/goals/${encodeURIComponent(goalId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  remove(goalId: string) {
    return apiRequest<{ deletedId: string }>(`/api/goals/${encodeURIComponent(goalId)}`, {
      method: 'DELETE',
    });
  },
};

export const waterApi = {
  updateSettings(patch: { goalMl?: number; unit?: WaterUnit }) {
    return apiRequest<{ goalMl: number; unit: WaterUnit }>('/api/water/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },
  logDate(date: string, payload: { deltaMl?: number; intakeMl?: number }) {
    return apiRequest<{ date: string; intakeMl: number }>(`/api/water/log/${date}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};

export const streakApi = {
  setDecision(date: string, consider: boolean) {
    return apiRequest(`/api/streak/decision/${date}`, {
      method: 'PUT',
      body: JSON.stringify({ consider }),
    });
  },
};

export const notificationsApi = {
  create(title: string, message: string) {
    return apiRequest<{ notification: AppNotification }>('/api/notifications', {
      method: 'POST',
      body: JSON.stringify({ title, message }),
    });
  },
  dismiss(id: string) {
    return apiRequest<{ deletedId: string }>(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  clearAll() {
    return apiRequest<{ cleared: boolean }>('/api/notifications', {
      method: 'DELETE',
    });
  },
  saveTimer(timer: TimerState) {
    return apiRequest<{ timer: TimerState }>('/api/notifications/timer', {
      method: 'PUT',
      body: JSON.stringify(timer),
    });
  },
};

export const squadsApi = {
  list() {
    return apiRequest<{ groups: FitnessGroup[] }>('/api/squads');
  },
  myHistory() {
    return apiRequest<{ posts: FitnessPost[] }>('/api/squads/my-history');
  },
  create(name: string) {
    return apiRequest<{ group: FitnessGroup }>('/api/squads', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },
  join(code: string) {
    return apiRequest<{ group: FitnessGroup; alreadyMember: boolean }>('/api/squads/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },
  setMemberRole(groupId: string, memberId: string, role: SquadMemberRole) {
    return apiRequest<{ group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}/role`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      },
    );
  },
  removeMember(groupId: string, memberId: string) {
    return apiRequest<{ group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
      { method: 'DELETE' },
    );
  },
  createPost(
    groupId: string,
    input: {
      type: FitnessPostType;
      title: string;
      details: string;
      calories?: number;
      proteinG?: number;
      carbsG?: number;
      fatG?: number;
      durationMin?: number;
      date?: string;
      photoDataUrl?: string;
    },
  ) {
    return apiRequest<{ post: FitnessPost; group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/posts`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  approvePost(groupId: string, postId: string) {
    return apiRequest<{ post: FitnessPost; verified: boolean; group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/posts/${encodeURIComponent(postId)}/approve`,
      { method: 'POST' },
    );
  },
  sendMessage(groupId: string, text: string) {
    return apiRequest<{ message: SquadChatMessage; group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
    );
  },
  editMessage(groupId: string, messageId: string, text: string) {
    return apiRequest<{ message: SquadChatMessage; group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ text }),
      },
    );
  },
  deleteMessage(groupId: string, messageId: string) {
    return apiRequest<{ deletedId: string; group: FitnessGroup }>(
      `/api/squads/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' },
    );
  },
};

export const aiApi = {
  listMessages() {
    return apiRequest<{ messages: AiChatMessage[] }>('/api/ai/messages');
  },
  sendMessage(input: { message?: string; imageDataUrl?: string }) {
    return apiRequest<{ userMessage: AiChatMessage; assistantMessage: AiChatMessage }>(
      '/api/ai/chat',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  clearMessages() {
    return apiRequest<{ cleared: boolean }>('/api/ai/messages', {
      method: 'DELETE',
    });
  },
};
