import { useMemo } from 'react';
import type { TrackerTask, WaterUnit } from '../types/tracker';
import { addDays, formatWaterAmount, getTodayKey } from '../utils/trackerStorage';

interface ProgressChartProps {
  tasks: TrackerTask[];
  waterByDateMl: Record<string, number>;
  waterGoalMl: number;
  waterUnit: WaterUnit;
}

interface DayMetric {
  dateKey: string;
  shortLabel: string;
  completedTasks: number;
  pendingTasks: number;
  waterMl: number;
  waterPct: number;
}

export default function ProgressChart({
  tasks,
  waterByDateMl,
  waterGoalMl,
  waterUnit,
}: ProgressChartProps) {
  const days = useMemo<DayMetric[]>(() => {
    const today = getTodayKey();
    const result: DayMetric[] = [];

    for (let offset = -6; offset <= 0; offset += 1) {
      const dateKey = addDays(today, offset);
      const [y, m, d] = dateKey.split('-').map(Number);
      const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });

      let completedTasks = 0;
      let pendingTasks = 0;
      for (const task of tasks) {
        if (task.date === dateKey) {
          if (task.completed) completedTasks += 1;
          else pendingTasks += 1;
        }
      }

      const waterMl = waterByDateMl[dateKey] ?? 0;
      const waterPct = waterGoalMl > 0 ? Math.min(100, Math.round((waterMl / waterGoalMl) * 100)) : 0;

      result.push({
        dateKey,
        shortLabel: offset === 0 ? 'Today' : label,
        completedTasks,
        pendingTasks,
        waterMl,
        waterPct,
      });
    }
    return result;
  }, [tasks, waterByDateMl, waterGoalMl]);

  const maxTasksInDay = useMemo(
    () => Math.max(1, ...days.map((d) => d.completedTasks + d.pendingTasks)),
    [days],
  );

  const weeklyDone = days.reduce((acc, d) => acc + d.completedTasks, 0);
  const avgWaterMl = Math.round(days.reduce((acc, d) => acc + d.waterMl, 0) / days.length);

  return (
    <article className="dash-card chart-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Synced Analytics · Last 7 Days</span>
          <h2>Weekly Progress Charts</h2>
        </div>

        <div className="task-counters">
          <span className="counter-pill counter-done">{weeklyDone} Tasks Done</span>
          <span className="counter-pill counter-pending">
            Avg {formatWaterAmount(avgWaterMl, waterUnit)}/day
          </span>
        </div>
      </div>

      <div className="charts-split">
        <div className="chart-panel">
          <div className="chart-panel-head">
            <strong>Tasks (Done vs Pending)</strong>
            <span>7-day activity</span>
          </div>

          <div className="chart-bars-grid" role="img" aria-label="7 day tasks completed and pending chart">
            {days.map((day) => {
              const total = day.completedTasks + day.pendingTasks;
              const totalPct = Math.round((total / maxTasksInDay) * 100);
              const doneRatio = total > 0 ? Math.round((day.completedTasks / total) * 100) : 0;
              return (
                <div key={day.dateKey} className="chart-col">
                  <span className="chart-val">
                    {day.completedTasks}/{total}
                  </span>
                  <div className="chart-track">
                    <div
                      className="chart-bar-total"
                      style={{ height: `${total > 0 ? Math.max(12, totalPct) : 0}%` }}
                    >
                      <div className="chart-bar-done" style={{ height: `${doneRatio}%` }} />
                    </div>
                  </div>
                  <span className="chart-day">{day.shortLabel}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="chart-panel">
          <div className="chart-panel-head">
            <strong>Water Intake (%)</strong>
            <span>Goal: {formatWaterAmount(waterGoalMl, waterUnit)}</span>
          </div>

          <div className="chart-bars-grid" role="img" aria-label="7 day hydration percentage chart">
            {days.map((day) => (
              <div key={day.dateKey} className="chart-col">
                <span className="chart-val">{day.waterPct}%</span>
                <div className="chart-track">
                  <div
                    className="chart-bar-water"
                    style={{ height: `${day.waterPct > 0 ? Math.max(8, day.waterPct) : 0}%` }}
                  />
                </div>
                <span className="chart-day">{day.shortLabel}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
