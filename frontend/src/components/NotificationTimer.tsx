import { type FormEvent, useEffect, useState } from 'react';
import { notificationsApi } from '../api/client';
import type { TimerState } from '../types/tracker';
import {
  type DevicePermissionState,
  getNotificationPermission,
  requestDeviceNotificationPermission,
} from '../utils/notifications';

interface NotificationTimerProps {
  initialTimer?: TimerState;
  unreadCount: number;
  onTriggerAlert: (title: string, message: string) => void;
}

const PRESET_MINUTES = [15, 25, 45, 60];

function normalizeInitialTimer(input?: TimerState): TimerState {
  if (!input) {
    return {
      label: '',
      durationMinutes: 25,
      endTimeMs: null,
      remainingMs: 25 * 60 * 1000,
      running: false,
    };
  }
  if (input.running && input.endTimeMs) {
    const left = Math.max(0, input.endTimeMs - Date.now());
    return {
      ...input,
      remainingMs: left,
      running: left > 0,
      endTimeMs: left > 0 ? input.endTimeMs : null,
    };
  }
  return input;
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function NotificationTimer({
  initialTimer,
  unreadCount,
  onTriggerAlert,
}: NotificationTimerProps) {
  const [timer, setTimer] = useState<TimerState>(() => normalizeInitialTimer(initialTimer));
  const [customMinutes, setCustomMinutes] = useState(() => String(timer.durationMinutes));
  const [permission, setPermission] = useState<DevicePermissionState>(() => getNotificationPermission());

  useEffect(() => {
    if (!initialTimer) return;
    const normalized = normalizeInitialTimer(initialTimer);
    setTimer(normalized);
    setCustomMinutes(String(normalized.durationMinutes));
  }, [initialTimer]);

  function persistTimer(next: TimerState) {
    void notificationsApi.saveTimer(next).catch(() => {});
  }

  useEffect(() => {
    if (!timer.running || !timer.endTimeMs) return;

    const intervalId = window.setInterval(() => {
      const left = Math.max(0, (timer.endTimeMs ?? 0) - Date.now());
      if (left <= 0) {
        window.clearInterval(intervalId);
        const resetTimer: TimerState = {
          ...timer,
          running: false,
          endTimeMs: null,
          remainingMs: timer.durationMinutes * 60 * 1000,
        };
        setTimer(resetTimer);
        persistTimer(resetTimer);
        onTriggerAlert(
          'Reminder Alert',
          timer.label.trim() || 'Time to check your tasks or hydration goal.',
        );
      } else {
        setTimer((prev) => ({ ...prev, remainingMs: left }));
      }
    }, 500);

    return () => window.clearInterval(intervalId);
  }, [timer.running, timer.endTimeMs, timer.label, timer.durationMinutes, onTriggerAlert]);

  async function handleEnableDeviceAlerts() {
    const result = await requestDeviceNotificationPermission();
    setPermission(result);
  }

  async function handleStartPause() {
    if (timer.running) {
      const left = timer.endTimeMs ? Math.max(0, timer.endTimeMs - Date.now()) : timer.remainingMs;
      const next: TimerState = {
        ...timer,
        running: false,
        endTimeMs: null,
        remainingMs: left,
      };
      setTimer(next);
      persistTimer(next);
      return;
    }

    if (permission === 'default') {
      const nextPerm = await requestDeviceNotificationPermission();
      setPermission(nextPerm);
    }

    const baseMs = timer.remainingMs > 0 ? timer.remainingMs : timer.durationMinutes * 60 * 1000;
    const next: TimerState = {
      ...timer,
      running: true,
      remainingMs: baseMs,
      endTimeMs: Date.now() + baseMs,
    };
    setTimer(next);
    persistTimer(next);
  }

  function handleReset() {
    const next: TimerState = {
      ...timer,
      running: false,
      endTimeMs: null,
      remainingMs: timer.durationMinutes * 60 * 1000,
    };
    setTimer(next);
    persistTimer(next);
  }

  function handleSelectPreset(minutes: number) {
    setCustomMinutes(String(minutes));
    const next: TimerState = {
      ...timer,
      durationMinutes: minutes,
      running: false,
      endTimeMs: null,
      remainingMs: minutes * 60 * 1000,
    };
    setTimer(next);
    persistTimer(next);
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
          <span className="dash-eyebrow">Alerts &amp; Focus</span>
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
            onChange={(event) => {
              const next = { ...timer, label: event.target.value };
              setTimer(next);
            }}
            onBlur={() => persistTimer(timer)}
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
            'Reminder Alert',
            timer.label.trim() || 'Stay sharp — check your tasks and hydration.',
          )
        }
      >
        Send Test Notification
      </button>
    </article>
  );
}
