import { useMemo, useState } from 'react';
import type { TrackerTask } from '../types/tracker';
import { getTodayKey, toDateKey } from '../utils/trackerStorage';

interface MissionCalendarProps {
  tasks: TrackerTask[];
  selectedDate: string;
  streakConsiderByDate: Record<string, boolean>;
  onSelectDate: (dateKey: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function MissionCalendar({
  tasks,
  selectedDate,
  streakConsiderByDate,
  onSelectDate,
}: MissionCalendarProps) {
  const todayKey = getTodayKey();
  const [viewMonth, setViewMonth] = useState(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, 1);
  });

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();

  const countsByDate = useMemo(() => {
    const map = new Map<string, { completed: number; pending: number }>();
    for (const task of tasks) {
      const current = map.get(task.date) ?? { completed: 0, pending: 0 };
      if (task.completed) {
        current.completed += 1;
      } else {
        current.pending += 1;
      }
      map.set(task.date, current);
    }
    return map;
  }, [tasks]);

  const monthStats = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    let completed = 0;
    let pending = 0;
    for (const task of tasks) {
      if (task.date.startsWith(prefix)) {
        if (task.completed) completed += 1;
        else pending += 1;
      }
    }
    const total = completed + pending;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { completed, pending, total, rate };
  }, [tasks, year, month]);

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  function goToPrevMonth() {
    setViewMonth(new Date(year, month - 1, 1));
  }

  function goToNextMonth() {
    setViewMonth(new Date(year, month + 1, 1));
  }

  function jumpToToday() {
    const [ty, tm] = todayKey.split('-').map(Number);
    setViewMonth(new Date(ty, tm - 1, 1));
    onSelectDate(todayKey);
  }

  const cells: Array<{ key: string; day: number | null; dateKey?: string }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ key: `pad-${i}`, day: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = toDateKey(new Date(year, month, day));
    cells.push({ key: dateKey, day, dateKey });
  }

  const selectedCounts = countsByDate.get(selectedDate) ?? { completed: 0, pending: 0 };

  return (
    <article className="dash-card calendar-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Calendar</span>
          <h2>{monthLabel}</h2>
        </div>

        <div className="cal-nav">
          <button type="button" onClick={goToPrevMonth} aria-label="Previous month">
            ‹
          </button>
          <button type="button" className="cal-today-btn" onClick={jumpToToday}>
            Today
          </button>
          <button type="button" onClick={goToNextMonth} aria-label="Next month">
            ›
          </button>
        </div>
      </div>

      <div className="cal-summary-strip">
        <div className="cal-summary-item">
          <span>Done</span>
          <strong className="text-gold">{monthStats.completed}</strong>
        </div>
        <div className="cal-summary-item">
          <span>Pending</span>
          <strong className="text-blue">{monthStats.pending}</strong>
        </div>
        <div className="cal-summary-item">
          <span>Rate</span>
          <strong>{monthStats.rate}%</strong>
        </div>
        <div className="cal-summary-item">
          <span>Selected</span>
          <strong>
            {selectedCounts.completed} / {selectedCounts.pending}
          </strong>
        </div>
      </div>

      <div className="cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="cal-grid">
        {cells.map((cell) => {
          if (!cell.day || !cell.dateKey) {
            return <div key={cell.key} className="cal-cell cal-cell-empty" />;
          }

          const counts = countsByDate.get(cell.dateKey) ?? { completed: 0, pending: 0 };
          const total = counts.completed + counts.pending;
          const pct = total > 0 ? Math.round((counts.completed / total) * 100) : 0;
          const isSelected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === todayKey;
          const isExcluded = streakConsiderByDate[cell.dateKey] === false;
          const isStreakLit = counts.completed >= 1 && !isExcluded;

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDate(cell.dateKey!)}
              className={[
                'cal-cell',
                isSelected ? 'cal-cell-selected' : '',
                isToday ? 'cal-cell-today' : '',
                isStreakLit ? 'cal-cell-streak' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={`${cell.dateKey}: ${counts.completed} completed, ${counts.pending} pending`}
            >
              <div className="cal-cell-top">
                <span className="cal-day-num">{cell.day}</span>
                {isExcluded ? (
                  <span className="cal-skip-dot" title="Streak excluded" />
                ) : isStreakLit ? (
                  <span className="cal-streak-dot" title="Streak qualified" />
                ) : null}
              </div>

              {total > 0 ? (
                <div className="cal-counts">
                  {counts.completed > 0 ? <span className="cal-done-pill">✓{counts.completed}</span> : null}
                  {counts.pending > 0 ? <span className="cal-pending-pill">•{counts.pending}</span> : null}
                </div>
              ) : (
                <span className="cal-no-tasks">—</span>
              )}

              {total > 0 ? (
                <div className="cal-mini-bar">
                  <span style={{ width: `${pct}%` }} />
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="cal-legend">
        <span><i className="legend-dot legend-done" /> Done</span>
        <span><i className="legend-dot legend-pending" /> Pending</span>
        <span><i className="legend-dot legend-streak" /> Streak</span>
      </div>
    </article>
  );
}
