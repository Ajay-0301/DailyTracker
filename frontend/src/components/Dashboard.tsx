import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AppNotification,
  GoalHorizon,
  TaskCategory,
  TaskPriority,
  TrackerGoal,
  TrackerState,
  TrackerTask,
  UserProfile,
  WaterUnit,
} from '../types/tracker';
import { playAlertChime, triggerDeviceNotification } from '../utils/notifications';
import { computeOverallSquadStreak, loadFitnessGroups, normalizeMemberId } from '../utils/squadStorage';
import {
  computeStreakSummary,
  formatReadableDate,
  formatWaterAmount,
  getTodayKey,
  loadTrackerState,
  saveTrackerState,
} from '../utils/trackerStorage';
import AlfredDispatch from './AlfredDispatch';
import FitnessSquadPage from './FitnessSquadPage';
import GoalsPanel from './GoalsPanel';
import MissionCalendar from './MissionCalendar';
import NotificationTimer from './NotificationTimer';
import StreakPanel from './StreakPanel';
import TaskPanel from './TaskPanel';
import WaterTracker from './WaterTracker';

type DashboardPage = 'tracker' | 'squad';

const NOTIF_KEY_PREFIX = 'dailytracker_notifs_v1_';

function loadNotifications(email: string): AppNotification[] {
  try {
    const raw = localStorage.getItem(`${NOTIF_KEY_PREFIX}${email.trim().toLowerCase()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface DashboardProps {
  user: UserProfile;
  onLogout: () => void;
}

export default function Dashboard({ user, onLogout }: DashboardProps) {
  const todayKey = getTodayKey();
  const [activePage, setActivePage] = useState<DashboardPage>('tracker');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [state, setState] = useState<TrackerState>(() => loadTrackerState(user.email));
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadNotifications(user.email));
  const [squadStreak, setSquadStreak] = useState<number>(() => {
    const memberId = normalizeMemberId(user.email);
    const groups = loadFitnessGroups({ id: memberId, name: user.name });
    return computeOverallSquadStreak(groups, memberId);
  });

  function switchPage(page: DashboardPage) {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  useEffect(() => {
    saveTrackerState(user.email, state);
  }, [user.email, state]);

  useEffect(() => {
    try {
      localStorage.setItem(
        `${NOTIF_KEY_PREFIX}${user.email.trim().toLowerCase()}`,
        JSON.stringify(notifications),
      );
    } catch {
      // Ignore storage errors
    }
  }, [user.email, notifications]);

  const handleTriggerAlert = useCallback((title: string, message: string) => {
    const nextItem: AppNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    setNotifications((prev) => [nextItem, ...prev].slice(0, 8));
    triggerDeviceNotification(title, message);
    playAlertChime();
  }, []);

  function handleDismissNotification(id: string) {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }

  function handleClearNotifications() {
    setNotifications([]);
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

  function handleCreateTask(input: {
    title: string;
    date: string;
    priority: TaskPriority;
    category: TaskCategory;
  }) {
    const newTask: TrackerTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: input.title,
      date: input.date,
      priority: input.priority,
      category: input.category,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
    }));
    setSelectedDate(input.date);
  }

  function handleToggleTask(taskId: string) {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) =>
        task.id === taskId ? { ...task, completed: !task.completed } : task,
      ),
    }));
  }

  function handleDeleteTask(taskId: string) {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((task) => task.id !== taskId),
    }));
    if (highlightedTaskId === taskId) {
      setHighlightedTaskId(null);
    }
  }

  function handleToggleTodayConsidered(consider: boolean) {
    setState((prev) => ({
      ...prev,
      streakConsiderByDate: {
        ...prev.streakConsiderByDate,
        [todayKey]: consider,
      },
    }));
  }

  function handleChangeWaterUnit(unit: WaterUnit) {
    setState((prev) => ({
      ...prev,
      waterUnit: unit,
    }));
  }

  function handleUpdateWaterGoalMl(goalMl: number) {
    setState((prev) => ({
      ...prev,
      waterGoalMl: goalMl,
    }));
  }

  function handleAdjustWaterMl(deltaMl: number) {
    setState((prev) => {
      const current = prev.waterByDateMl[selectedDate] ?? 0;
      const next = Math.max(0, current + deltaMl);
      return {
        ...prev,
        waterByDateMl: {
          ...prev.waterByDateMl,
          [selectedDate]: next,
        },
      };
    });
  }

  function handleResetWaterForSelected() {
    setState((prev) => ({
      ...prev,
      waterByDateMl: {
        ...prev.waterByDateMl,
        [selectedDate]: 0,
      },
    }));
  }

  function handleCreateGoal(input: { title: string; horizon: GoalHorizon; targetDate?: string }) {
    const newGoal: TrackerGoal = {
      id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: input.title,
      horizon: input.horizon,
      targetDate: input.targetDate,
      progress: 0,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      goals: [newGoal, ...prev.goals],
    }));
  }

  function handleToggleGoal(goalId: string) {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((goal) => {
        if (goal.id !== goalId) return goal;
        const nextCompleted = !goal.completed;
        return {
          ...goal,
          completed: nextCompleted,
          progress: nextCompleted ? 100 : Math.min(goal.progress, 75),
        };
      }),
    }));
  }

  function handleStepGoalProgress(goalId: string, delta: number) {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((goal) => {
        if (goal.id !== goalId) return goal;
        const nextProgress = Math.max(0, Math.min(100, goal.progress + delta));
        return {
          ...goal,
          progress: nextProgress,
          completed: nextProgress >= 100,
        };
      }),
    }));
  }

  function handleDeleteGoal(goalId: string) {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((goal) => goal.id !== goalId),
    }));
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

      {activePage === 'squad' ? (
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
                userEmail={user.email}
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
    </section>
  );
}
