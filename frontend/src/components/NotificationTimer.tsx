import { type FormEvent, useEffect, useState } from 'react';
import type { TimerState } from '../types/tracker';
import {
  type DevicePermissionState,
  getNotificationPermission,
  requestDeviceNotificationPermission,
} from '../utils/notifications';

interface NotificationTimerProps {
  userEmail: string;
  unreadCount: number;
  onTriggerAlert: (title: string, message: string) => void;
}

const TIMER_STORAGE_PREFIX = 'dailytracker_timer_v1_';
const PRESET_MINUTES = [15, 25, 45, 60];

function loadTimer(email: string): TimerState {
  try {
    const raw = localStorage.getItem(`${TIMER_STORAGE_PREFIX}${email.trim().toLowerCase()}`);
    if (raw) {
      const parsed = JSON.parse(raw) as TimerState;
      if (parsed && typeof parsed.durationMinutes === 'number') {
        if (parsed.running && parsed.endTimeMs) {
          const left = Math.max(0, parsed.endTimeMs - Date.now());
          return {
            ...parsed,
            remainingMs: left,
            running: left > 0,
            endTimeMs: left > 0 ? parsed.endTimeMs : null,
          };
        }
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }

  return {
    label: 'Complete daily task',
    durationMinutes: 25,
    endTimeMs: null,
    remainingMs: 25 * 60 * 1000,
    running: false,
  };
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function NotificationTimer({
  userEmail,
  unreadCount,
  onTriggerAlert,
}: NotificationTimerProps) {
  const [timer, setTimer] = useState<TimerState>(() => loadTimer(userEmail));
  const [customMinutes, setCustomMinutes] = useState(() => String(timer.durationMinutes));
  const [permission, setPermission] = useState<DevicePermissionState>(() => getNotificationPermission());

  useEffect(() => {
    try {
      localStorage.setItem(
        `${TIMER_STORAGE_PREFIX}${userEmail.trim().toLowerCase()}`,
        JSON.stringify(timer),
      );
    } catch {
      // Ignore storage errors
    }
  }, [userEmail, timer]);

  useEffect(() => {
    if (!timer.running || !timer.endTimeMs) return;

    const intervalId = window.setInterval(() => {
      const left = Math.max(0, (timer.endTimeMs ?? 0) - Date.now());
      if (left <= 0) {
        window.clearInterval(intervalId);
        setTimer((prev) => ({
          ...prev,
          running: false,
          endTimeMs: null,
          remainingMs: prev.durationMinutes * 60 * 1000,
        }));
        onTriggerAlert(
          'Batcomputer Reminder',
          timer.label.trim() || 'Time to check your mission or hydration goal!',
        );
      } else {
        setTimer((prev) => ({ ...prev, remainingMs: left }));
      }
    }, 500);

    return () => window.clearInterval(intervalId);
  }, [timer.running, timer.endTimeMs, timer.label, onTriggerAlert]);

  async function handleEnableDeviceAlerts() {
    const result = await requestDeviceNotificationPermission();
    setPermission(result);
  }

  async function handleStartPause() {
    if (timer.running) {
      const left = timer.endTimeMs ? Math.max(0, timer.endTimeMs - Date.now()) : timer.remainingMs;
      setTimer((prev) => ({
        ...prev,
        running: false,
        endTimeMs: null,
        remainingMs: left,
      }));
      return;
    }

    if (permission === 'default') {
      const nextPerm = await requestDeviceNotificationPermission();
      setPermission(nextPerm);
    }

    const baseMs = timer.remainingMs > 0 ? timer.remainingMs : timer.durationMinutes * 60 * 1000;
    setTimer((prev) => ({
      ...prev,
      running: true,
      remainingMs: baseMs,
      endTimeMs: Date.now() + baseMs,
    }));
  }

  function handleReset() {
    setTimer((prev) => ({
      ...prev,
      running: false,
      endTimeMs: null,
      remainingMs: prev.durationMinutes * 60 * 1000,
    }));
  }

  function handleSelectPreset(minutes: number) {
    setCustomMinutes(String(minutes));
    setTimer((prev) => ({
      ...prev,
      durationMinutes: minutes,
      running: false,
      endTimeMs: null,
      remainingMs: minutes * 60 * 1000,
    }));
  }

  function handleSetCustomMinutes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(customMinutes);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clamped = Math.max(1, Math.min(240, Math.round(parsed)));
    handleSelectPreset(clamped);
  }

  return (
    <article className="dash-card timer-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Alerts & Focus</span>
          <h2>Reminder Timer</h2>
        </div>

        {permission === 'granted' ? (
          <span className="timer-perm-pill timer-perm-on">
            Alerts On{unreadCount > 0 ? ` · ${unreadCount}` : ''}
          </span>
        ) : (
          <button
            type="button"
            className="timer-perm-btn"
            onClick={handleEnableDeviceAlerts}
            title="Enable desktop & mobile browser notifications"
          >
            {permission === 'denied' ? 'Web Alerts Only' : 'Enable Alerts'}
          </button>
        )}
      </div>

      <div className="timer-display-row">
        <strong className="timer-clock">{formatClock(timer.remainingMs)}</strong>
        <div className="timer-main-actions">
          <button
            type="button"
            className={timer.running ? 'timer-btn timer-btn-pause' : 'timer-btn timer-btn-start'}
            onClick={handleStartPause}
          >
            {timer.running ? 'Pause' : 'Start'}
          </button>
          <button type="button" className="timer-btn" onClick={handleReset}>
            Reset
          </button>
        </div>
      </div>

      <div className="timer-presets" role="group" aria-label="Timer presets">
        {PRESET_MINUTES.map((mins) => (
          <button
            key={mins}
            type="button"
            className={timer.durationMinutes === mins ? 'preset-btn preset-btn-active' : 'preset-btn'}
            onClick={() => handleSelectPreset(mins)}
          >
            {mins}m
          </button>
        ))}
      </div>

      <div className="timer-inputs-grid">
        <label className="timer-field">
          <span>Reminder Note</span>
          <input
            type="text"
            placeholder="Drink water / Complete task"
            value={timer.label}
            onChange={(event) => setTimer((prev) => ({ ...prev, label: event.target.value }))}
          />
        </label>

        <form className="timer-field" onSubmit={handleSetCustomMinutes}>
          <span>Minutes</span>
          <div className="water-input-group">
            <input
              type="number"
              min={1}
              max={240}
              value={customMinutes}
              onChange={(event) => setCustomMinutes(event.target.value)}
              aria-label="Custom timer minutes"
            />
            <button type="submit">Set</button>
          </div>
        </form>
      </div>

      <button
        type="button"
        className="timer-test-btn"
        onClick={() =>
          onTriggerAlert(
            'Batcomputer Alert',
            timer.label.trim() || 'Stay sharp — check your tasks and hydration.',
          )
        }
      >
        Send Test Notification
      </button>
    </article>
  );
}
