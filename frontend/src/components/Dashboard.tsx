import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  goalsApi,
  notificationsApi,
  streakApi,
  tasksApi,
  trackerApi,
  waterApi,
} from '../api/client';
import type {
  AppNotification,
  GoalHorizon,
  TaskCategory,
  TaskPriority,
  TimerState,
  TrackerState,
  UserProfile,
  WaterUnit,
} from '../types/tracker';
import { playAlertChime, triggerDeviceNotification } from '../utils/notifications';
import {
  computeStreakSummary,
  createInitialTrackerState,
  formatReadableDate,
  formatWaterAmount,
  getTodayKey,
} from '../utils/trackerStorage';
import AiChatbot, { AiCoachButton } from './AiChatbot';
import AlfredDispatch from './AlfredDispatch';
import FitnessSquadPage from './FitnessSquadPage';
import GoalsPanel from './GoalsPanel';
import MissionCalendar from './MissionCalendar';
import NotificationTimer from './NotificationTimer';
import ProgressChart from './ProgressChart';
import StreakPanel from './StreakPanel';
import TaskPanel from './TaskPanel';
import WaterTracker from './WaterTracker';

type DashboardPage = 'tracker' | 'squad';

interface DashboardProps {
  user: UserProfile;
  onLogout: () => void;
}

export default function Dashboard({ user, onLogout }: DashboardProps) {
  const todayKey = getTodayKey();
  const [activePage, setActivePage] = useState<DashboardPage>('tracker');
  const [aiOpen, setAiOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [state, setState] = useState<TrackerState>(() => createInitialTrackerState());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [timerState, setTimerState] = useState<TimerState | undefined>(undefined);
  const [squadStreak, setSquadStreak] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    trackerApi
      .bootstrap()
      .then((res) => {
        if (!active) return;
        setState(res.trackerState);
        setNotifications(res.notifications);
        setTimerState(res.timer);
        setSquadStreak(res.squadStreak);
        setApiError('');
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : 'Failed to load data from server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user.email]);

  // Refresh tracker & squad data on window focus and periodically so multiple devices stay synced
  useEffect(() => {
    const syncAll = () => {
      void trackerApi
        .bootstrap()
        .then((res) => {
          setState(res.trackerState);
          setNotifications(res.notifications);
          setSquadStreak(res.squadStreak);
        })
        .catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncAll();
      }
    };

    window.addEventListener('focus', syncAll);
    document.addEventListener('visibilitychange', onVisibility);
    const id = window.setInterval(syncAll, 15000);

    return () => {
      window.removeEventListener('focus', syncAll);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(id);
    };
  }, [user.email]);

  function switchPage(page: DashboardPage) {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const handleTriggerAlert = useCallback((title: string, message: string) => {
    triggerDeviceNotification(title, message);
    playAlertChime();
    void notificationsApi
      .create(title, message)
      .then((res) => {
        setNotifications((prev) => [res.notification, ...prev].slice(0, 12));
      })
      .catch(() => {
        const fallback: AppNotification = {
          id: `notif-${Date.now()}`,
          title,
          message,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          read: false,
        };
        setNotifications((prev) => [fallback, ...prev].slice(0, 12));
      });
  }, []);

  function handleDismissNotification(id: string) {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
    void notificationsApi.dismiss(id).catch(() => {});
  }

  function handleClearNotifications() {
    setNotifications([]);
    void notificationsApi.clearAll().catch(() => {});
  }

  const streak = useMemo(() => computeStreakSummary(state, todayKey), [state, todayKey]);

  const tasksForSelectedDate = useMemo(
    () => state.tasks.filter((task) => task.date === selectedDate),
    [state.tasks, selectedDate],
  );

  const todayTasks = useMemo(
    () => state.tasks.filter((task) => task.date === todayKey),
    [state.tasks, todayKey],
  );

  const todayCompleted = todayTasks.filter((t) => t.completed).length;
  const todayPending = todayTasks.length - todayCompleted;
  const selectedWaterMl = state.waterByDateMl[selectedDate] ?? 0;
  const todayWaterMl = state.waterByDateMl[todayKey] ?? 0;

  async function handleCreateTask(input: {
    title: string;
    date: string;
    priority: TaskPriority;
    category: TaskCategory;
  }) {
    try {
      const { task } = await tasksApi.create(input);
      setState((prev) => ({
        ...prev,
        tasks: [task, ...prev.tasks],
      }));
      setSelectedDate(input.date);
      setApiError('');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create task.');
    }
  }

  async function handleToggleTask(taskId: string) {
    const target = state.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextCompleted = !target.completed;

    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: nextCompleted } : t)),
    }));

    try {
      await tasksApi.toggle(taskId, nextCompleted);
    } catch (err) {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: target.completed } : t)),
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to update task.');
    }
  }

  async function handleDeleteTask(taskId: string) {
    const prevTasks = state.tasks;
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((task) => task.id !== taskId),
    }));
    if (highlightedTaskId === taskId) {
      setHighlightedTaskId(null);
    }

    try {
      await tasksApi.remove(taskId);
    } catch (err) {
      setState((prev) => ({ ...prev, tasks: prevTasks }));
      setApiError(err instanceof Error ? err.message : 'Failed to delete task.');
    }
  }

  async function handleToggleTodayConsidered(consider: boolean) {
    const prevVal = state.streakConsiderByDate[todayKey];
    setState((prev) => ({
      ...prev,
      streakConsiderByDate: { ...prev.streakConsiderByDate, [todayKey]: consider },
    }));

    try {
      await streakApi.setDecision(todayKey, consider);
    } catch (err) {
      setState((prev) => ({
        ...prev,
        streakConsiderByDate: { ...prev.streakConsiderByDate, [todayKey]: prevVal ?? true },
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to save streak preference.');
    }
  }

  async function handleChangeWaterUnit(unit: WaterUnit) {
    const prevUnit = state.waterUnit;
    setState((prev) => ({ ...prev, waterUnit: unit }));
    try {
      await waterApi.updateSettings({ unit });
    } catch (err) {
      setState((prev) => ({ ...prev, waterUnit: prevUnit }));
      setApiError(err instanceof Error ? err.message : 'Failed to save water unit.');
    }
  }

  async function handleUpdateWaterGoalMl(goalMl: number) {
    const prevGoal = state.waterGoalMl;
    setState((prev) => ({ ...prev, waterGoalMl: goalMl }));
    try {
      await waterApi.updateSettings({ goalMl });
    } catch (err) {
      setState((prev) => ({ ...prev, waterGoalMl: prevGoal }));
      setApiError(err instanceof Error ? err.message : 'Failed to save water goal.');
    }
  }

  async function handleAdjustWaterMl(deltaMl: number) {
    const current = state.waterByDateMl[selectedDate] ?? 0;
    const optimisticNext = Math.max(0, current + deltaMl);
    setState((prev) => ({
      ...prev,
      waterByDateMl: { ...prev.waterByDateMl, [selectedDate]: optimisticNext },
    }));

    try {
      const res = await waterApi.logDate(selectedDate, { deltaMl });
      setState((prev) => ({
        ...prev,
        waterByDateMl: { ...prev.waterByDateMl, [selectedDate]: res.intakeMl },
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        waterByDateMl: { ...prev.waterByDateMl, [selectedDate]: current },
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to update water log.');
    }
  }

  async function handleResetWaterForSelected() {
    const current = state.waterByDateMl[selectedDate] ?? 0;
    setState((prev) => ({
      ...prev,
      waterByDateMl: { ...prev.waterByDateMl, [selectedDate]: 0 },
    }));

    try {
      await waterApi.logDate(selectedDate, { intakeMl: 0 });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        waterByDateMl: { ...prev.waterByDateMl, [selectedDate]: current },
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to reset water log.');
    }
  }

  async function handleCreateGoal(input: {
    title: string;
    horizon: GoalHorizon;
    targetDate?: string;
  }) {
    try {
      const { goal } = await goalsApi.create(input);
      setState((prev) => ({
        ...prev,
        goals: [goal, ...prev.goals],
      }));
      setApiError('');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create goal.');
    }
  }

  async function handleToggleGoal(goalId: string) {
    const target = state.goals.find((g) => g.id === goalId);
    if (!target) return;
    const nextCompleted = !target.completed;
    const nextProgress = nextCompleted ? 100 : Math.min(target.progress, 75);

    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === goalId ? { ...g, completed: nextCompleted, progress: nextProgress } : g,
      ),
    }));

    try {
      await goalsApi.update(goalId, { completed: nextCompleted, progress: nextProgress });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === goalId ? target : g)),
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to update goal.');
    }
  }

  async function handleStepGoalProgress(goalId: string, delta: number) {
    const target = state.goals.find((g) => g.id === goalId);
    if (!target) return;
    const nextProgress = Math.max(0, Math.min(100, target.progress + delta));
    const nextCompleted = nextProgress >= 100;

    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === goalId ? { ...g, progress: nextProgress, completed: nextCompleted } : g,
      ),
    }));

    try {
      await goalsApi.update(goalId, { progress: nextProgress, completed: nextCompleted });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === goalId ? target : g)),
      }));
      setApiError(err instanceof Error ? err.message : 'Failed to update goal.');
    }
  }

  async function handleDeleteGoal(goalId: string) {
    const prevGoals = state.goals;
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((goal) => goal.id !== goalId),
    }));

    try {
      await goalsApi.remove(goalId);
    } catch (err) {
      setState((prev) => ({ ...prev, goals: prevGoals }));
      setApiError(err instanceof Error ? err.message : 'Failed to delete goal.');
    }
  }

  return (
    <section className="dashboard-shell">
      <header className="dash-header">
        <div className="dash-header-top">
          <div className="dash-brand">
            <h1>Welcome, {user.name}</h1>
            <p>
              {streak.rankTitle} · {formatReadableDate(todayKey)}
            </p>
          </div>

          <div className="dash-header-controls">
            <AiCoachButton open={aiOpen} onToggle={() => setAiOpen((prev) => !prev)} />

            <nav className="page-nav" role="tablist" aria-label="Workspace pages">
              <button
                type="button"
                role="tab"
                aria-selected={activePage === 'tracker'}
                className={activePage === 'tracker' ? 'page-nav-btn page-nav-active' : 'page-nav-btn'}
                onClick={() => switchPage('tracker')}
              >
                Daily Tracker
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePage === 'squad'}
                className={activePage === 'squad' ? 'page-nav-btn page-nav-active' : 'page-nav-btn'}
                onClick={() => switchPage('squad')}
              >
                Fitness Squad
              </button>
            </nav>

            <button type="button" className="logout-btn" onClick={onLogout}>
              Sign Out
            </button>
          </div>
        </div>

        <div className="dash-kpi-strip">
          <div className="header-stat-pill">
            <span>Task Streak</span>
            <strong>{streak.currentStreak}d</strong>
          </div>
          <div className="header-stat-pill">
            <span>Fitness Streak</span>
            <strong>{squadStreak}d</strong>
          </div>
          <div className="header-stat-pill">
            <span>Today&apos;s Tasks</span>
            <strong>
              {todayCompleted}/{todayTasks.length}
            </strong>
          </div>
          <div className="header-stat-pill">
            <span>Water</span>
            <strong>{formatWaterAmount(todayWaterMl, state.waterUnit)}</strong>
          </div>
          {notifications.length > 0 ? (
            <div className="header-stat-pill header-stat-alert">
              <span>Alerts</span>
              <strong>{notifications.length}</strong>
            </div>
          ) : null}
        </div>
      </header>

      {apiError ? (
        <div className="login-error" role="alert">
          {apiError}
        </div>
      ) : null}

      {notifications.length > 0 ? (
        <section className="notif-banner-stack" aria-live="polite" aria-label="Active notifications">
          {notifications.map((item) => (
            <div key={item.id} className="notif-banner">
              <div className="notif-banner-copy">
                <span className="notif-badge">Alert · {item.createdAt}</span>
                <strong>{item.title}</strong>
                <p>{item.message}</p>
              </div>
              <div className="notif-banner-actions">
                <button
                  type="button"
                  className="notif-dismiss-btn"
                  onClick={() => handleDismissNotification(item.id)}
                >
                  Dismiss
                </button>
                {notifications.length > 1 ? (
                  <button
                    type="button"
                    className="notif-clear-btn"
                    onClick={handleClearNotifications}
                  >
                    Clear All
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {loading ? (
        <article className="dash-card">
          <p className="task-empty">Syncing your data with MongoDB...</p>
        </article>
      ) : activePage === 'squad' ? (
        <FitnessSquadPage
          user={user}
          onNotify={handleTriggerAlert}
          onSquadStreakChange={setSquadStreak}
        />
      ) : (
        <>
          <AlfredDispatch
            userName={user.name}
            streak={streak}
            todayCompleted={todayCompleted}
            todayPending={todayPending}
            waterMl={todayWaterMl}
            waterGoalMl={state.waterGoalMl}
            waterUnit={state.waterUnit}
            pendingTasksForSelected={tasksForSelectedDate.filter((t) => !t.completed)}
            onOracleFocus={(taskId) => setHighlightedTaskId(taskId)}
          />

          <div className="dash-row">
            <TaskPanel
              selectedDate={selectedDate}
              tasksForDate={tasksForSelectedDate}
              highlightedTaskId={highlightedTaskId}
              onCreateTask={handleCreateTask}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
            />

            <StreakPanel
              streak={streak}
              onToggleTodayConsidered={handleToggleTodayConsidered}
            />
          </div>

          <div className="dash-row dash-row-calendar">
            <MissionCalendar
              tasks={state.tasks}
              selectedDate={selectedDate}
              streakConsiderByDate={state.streakConsiderByDate}
              onSelectDate={(dateKey) => {
                setSelectedDate(dateKey);
                setHighlightedTaskId(null);
              }}
            />

            <div className="dash-stack">
              <WaterTracker
                unit={state.waterUnit}
                goalMl={state.waterGoalMl}
                intakeMl={selectedWaterMl}
                selectedDateLabel={selectedDate === todayKey ? 'Today' : formatReadableDate(selectedDate)}
                onChangeUnit={handleChangeWaterUnit}
                onUpdateGoalMl={handleUpdateWaterGoalMl}
                onAdjustIntakeMl={handleAdjustWaterMl}
                onResetToday={handleResetWaterForSelected}
              />

              <NotificationTimer
                initialTimer={timerState}
                unreadCount={notifications.length}
                onTriggerAlert={handleTriggerAlert}
              />
            </div>
          </div>

          <GoalsPanel
            goals={state.goals}
            onCreateGoal={handleCreateGoal}
            onToggleGoal={handleToggleGoal}
            onStepGoalProgress={handleStepGoalProgress}
            onDeleteGoal={handleDeleteGoal}
          />

          <ProgressChart
            tasks={state.tasks}
            waterByDateMl={state.waterByDateMl}
            waterGoalMl={state.waterGoalMl}
            waterUnit={state.waterUnit}
          />
        </>
      )}

      <aside className="side-nav-rail" aria-label="Quick side navigation and scroll">
        <button
          type="button"
          className={activePage === 'tracker' ? 'side-rail-btn side-rail-active' : 'side-rail-btn'}
          onClick={() => switchPage('tracker')}
          title="Open Daily Tracker"
        >
          Tracker
        </button>
        <button
          type="button"
          className={activePage === 'squad' ? 'side-rail-btn side-rail-active' : 'side-rail-btn'}
          onClick={() => switchPage('squad')}
          title="Open Fitness Squad"
        >
          Squad
        </button>
        <span className="side-rail-divider" aria-hidden="true" />
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          title="Scroll to top"
        >
          ↑ Top
        </button>
        <button
          type="button"
          className="side-rail-btn"
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
          aria-label="Scroll to bottom"
          title="Scroll to bottom"
        >
          ↓ End
        </button>
      </aside>

      <AiChatbot open={aiOpen} onClose={() => setAiOpen(false)} />
    </section>
  );
}
