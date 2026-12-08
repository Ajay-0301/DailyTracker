import { useMemo, useState } from 'react';
import type { FitnessPost } from '../types/tracker';
import { addDays, formatReadableDate, getTodayKey, toDateKey } from '../utils/trackerStorage';

interface FitnessCalendarProps {
  posts: FitnessPost[];
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DayTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  meals: FitnessPost[];
  workouts: FitnessPost[];
}

export default function FitnessCalendar({
  posts,
  selectedDate,
  onSelectDate,
}: FitnessCalendarProps) {
  const todayKey = getTodayKey();
  const yesterdayKey = addDays(todayKey, -1);

  const [viewMonth, setViewMonth] = useState(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, 1);
  });

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();

  const byDate = useMemo(() => {
    const map = new Map<string, DayTotals>();
    for (const post of posts) {
      const current = map.get(post.date) ?? {
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        meals: [],
        workouts: [],
      };

      if (post.type === 'meal') {
        current.meals.push(post);
        current.calories += post.calories ?? 0;
        current.proteinG += post.proteinG ?? 0;
        current.carbsG += post.carbsG ?? 0;
        current.fatG += post.fatG ?? 0;
      } else {
        current.workouts.push(post);
      }
      map.set(post.date, current);
    }
    return map;
  }, [posts]);

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const cells: Array<{ key: string; day: number | null; dateKey?: string }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ key: `pad-${i}`, day: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = toDateKey(new Date(year, month, day));
    cells.push({ key: dateKey, day, dateKey });
  }

  function jumpToDate(dateKey: string) {
    const [y, m] = dateKey.split('-').map(Number);
    setViewMonth(new Date(y, m - 1, 1));
    onSelectDate(dateKey);
  }

  const selectedDay = byDate.get(selectedDate) ?? {
    calories: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    meals: [],
    workouts: [],
  };

  const selectedLabel =
    selectedDate === todayKey
      ? `Today · ${formatReadableDate(selectedDate)}`
      : selectedDate === yesterdayKey
        ? `Yesterday · ${formatReadableDate(selectedDate)}`
        : formatReadableDate(selectedDate);

  return (
    <article className="dash-card fitness-cal-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Nutrition &amp; Workout History</span>
          <h2>Fitness Calendar · {monthLabel}</h2>
        </div>

        <div className="cal-nav">
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month - 1, 1))}
            aria-label="Previous month"
          >
            ‹
          </button>
          <button
            type="button"
            className="cal-today-btn"
            onClick={() => jumpToDate(yesterdayKey)}
          >
            Yesterday
          </button>
          <button
            type="button"
            className="cal-today-btn"
            onClick={() => jumpToDate(todayKey)}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month + 1, 1))}
            aria-label="Next month"
          >
            ›
          </button>
        </div>
      </div>

      <div className="cal-summary-strip">
        <div className="cal-summary-item">
          <span>Calories</span>
          <strong className="text-gold">{Math.round(selectedDay.calories)} kcal</strong>
        </div>
        <div className="cal-summary-item">
          <span>Protein</span>
          <strong className="text-blue">{Math.round(selectedDay.proteinG)} g</strong>
        </div>
        <div className="cal-summary-item">
          <span>Carbs</span>
          <strong>{Math.round(selectedDay.carbsG)} g</strong>
        </div>
        <div className="cal-summary-item">
          <span>Fat</span>
          <strong>{Math.round(selectedDay.fatG)} g</strong>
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

          const info = byDate.get(cell.dateKey);
          const isSelected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === todayKey;
          const hasActivity = Boolean(info && (info.meals.length > 0 || info.workouts.length > 0));

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDate(cell.dateKey!)}
              className={[
                'cal-cell',
                isSelected ? 'cal-cell-selected' : '',
                isToday ? 'cal-cell-today' : '',
                hasActivity ? 'cal-cell-streak' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={`${cell.dateKey}: ${Math.round(info?.calories ?? 0)} kcal, ${info?.workouts.length ?? 0} workouts`}
            >
              <div className="cal-cell-top">
                <span className="cal-day-num">{cell.day}</span>
                {info && info.workouts.length > 0 ? (
                  <span className="cal-streak-dot" title="Workout logged" />
                ) : null}
              </div>

              {info && (info.meals.length > 0 || info.workouts.length > 0) ? (
                <div className="cal-counts">
                  {info.calories > 0 ? (
                    <span className="cal-done-pill">{Math.round(info.calories)}k</span>
                  ) : null}
                  {info.workouts.length > 0 ? (
                    <span className="cal-pending-pill">{info.workouts.length}W</span>
                  ) : null}
                </div>
              ) : (
                <span className="cal-no-tasks">—</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="fitness-day-detail">
        <div className="fitness-day-head">
          <h3>{selectedLabel}</h3>
          <span>
            {selectedDay.meals.length} {selectedDay.meals.length === 1 ? 'Meal' : 'Meals'} ·{' '}
            {selectedDay.workouts.length}{' '}
            {selectedDay.workouts.length === 1 ? 'Workout' : 'Workouts'}
          </span>
        </div>

        <div className="fitness-history-columns">
          <div className="history-box">
            <h4>Meals Eaten</h4>
            {selectedDay.meals.length === 0 ? (
              <p className="history-empty">No meals logged on this date.</p>
            ) : (
              <ul className="history-list">
                {selectedDay.meals.map((meal) => (
                  <li key={meal.id} className="history-item">
                    <div className="history-item-head">
                      <strong>{meal.title}</strong>
                      {meal.groupName ? <span className="history-group-tag">{meal.groupName}</span> : null}
                    </div>
                    <div className="macro-chips">
                      {typeof meal.calories === 'number' ? (
                        <span className="macro-chip macro-kcal">{meal.calories} kcal</span>
                      ) : null}
                      {typeof meal.proteinG === 'number' ? (
                        <span className="macro-chip macro-protein">{meal.proteinG}g Protein</span>
                      ) : null}
                      {typeof meal.carbsG === 'number' ? (
                        <span className="macro-chip">{meal.carbsG}g Carbs</span>
                      ) : null}
                      {typeof meal.fatG === 'number' ? (
                        <span className="macro-chip">{meal.fatG}g Fat</span>
                      ) : null}
                    </div>
                    {meal.details ? <p className="history-notes">{meal.details}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="history-box">
            <h4>Workouts Completed</h4>
            {selectedDay.workouts.length === 0 ? (
              <p className="history-empty">No workouts logged on this date.</p>
            ) : (
              <ul className="history-list">
                {selectedDay.workouts.map((workout) => (
                  <li key={workout.id} className="history-item">
                    <div className="history-item-head">
                      <strong>{workout.title}</strong>
                      <span className={workout.verified ? 'verify-pill verify-done' : 'verify-pill verify-wait'}>
                        {workout.verified ? 'Verified' : 'Pending'}
                      </span>
                    </div>
                    <div className="macro-chips">
                      {typeof workout.durationMin === 'number' ? (
                        <span className="macro-chip macro-protein">{workout.durationMin} min</span>
                      ) : null}
                      {workout.groupName ? (
                        <span className="macro-chip">{workout.groupName}</span>
                      ) : null}
                    </div>
                    {workout.details ? <p className="history-notes">{workout.details}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
