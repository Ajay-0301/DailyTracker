import { useState } from 'react';
import type { StreakSummary, TrackerTask } from '../types/tracker';
import { formatWaterAmount } from '../utils/trackerStorage';

interface AlfredDispatchProps {
  userName: string;
  streak: StreakSummary;
  todayCompleted: number;
  todayPending: number;
  waterMl: number;
  waterGoalMl: number;
  waterUnit: 'ml' | 'L';
  pendingTasksForSelected: TrackerTask[];
  onOracleFocus: (taskId: string) => void;
}

function buildDispatches(props: AlfredDispatchProps): string[] {
  const { userName, streak, todayCompleted, todayPending, waterMl, waterGoalMl, waterUnit } = props;
  const firstName = userName.split(' ')[0] || 'Bruce';
  const lines: string[] = [];

  if (!streak.todayConsidered) {
    lines.push(
      `Understood, ${firstName}. Today is off the streak ledger — recover deliberately, and resume the Night Watch when ready.`,
    );
  } else if (!streak.todayTaskRequirementMet) {
    lines.push(
      `Good evening, ${firstName}. Complete at least 1 mission today to ignite the Bat-Signal and extend your ${streak.currentStreak}-day streak.`,
    );
  } else if (todayPending === 0 && todayCompleted > 0) {
    lines.push(
      `Every objective on today's docket is neutralized, ${firstName}. Gotham rests easier — and your ${streak.currentStreak}-day streak stands tall.`,
    );
  } else {
    lines.push(
      `${todayCompleted} objective${todayCompleted === 1 ? '' : 's'} cleared, ${todayPending} remaining. Disciplined nights forge the ${streak.rankTitle} standard.`,
    );
  }

  const waterPct = waterGoalMl > 0 ? Math.round((waterMl / waterGoalMl) * 100) : 0;
  if (waterPct < 50) {
    lines.push(
      `Suit telemetry reports ${formatWaterAmount(waterMl, waterUnit)} of ${formatWaterAmount(waterGoalMl, waterUnit)} hydration. Take a glass before the next patrol.`,
    );
  } else if (waterPct >= 100) {
    lines.push(
      `Hydration protocol at ${waterPct}% (${formatWaterAmount(waterMl, waterUnit)}). Peak operational readiness maintained.`,
    );
  } else {
    lines.push(
      `Hydration stands at ${waterPct}% of your ${formatWaterAmount(waterGoalMl, waterUnit)} goal. Steady progress, ${firstName}.`,
    );
  }

  lines.push(
    `Remember: why do we fall? So we can learn to pick ourselves back up. One focused mission changes the whole night.`,
  );

  return lines;
}

export default function AlfredDispatch(props: AlfredDispatchProps) {
  const [dispatchIndex, setDispatchIndex] = useState(0);
  const dispatches = buildDispatches(props);
  const activeQuote = dispatches[dispatchIndex % dispatches.length];

  function handleNextDispatch() {
    setDispatchIndex((prev) => (prev + 1) % dispatches.length);
  }

  function handleOraclePing() {
    const priorityOrder = { critical: 0, tactical: 1, standard: 2 };
    const sorted = [...props.pendingTasksForSelected].sort(
      (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority],
    );
    if (sorted.length > 0) {
      props.onOracleFocus(sorted[0].id);
    }
  }

  return (
    <article className="dash-card alfred-card">
      <div className="alfred-body">
        <div className="alfred-copy">
          <span className="dash-eyebrow">Alfred&apos;s Note</span>
          <p className="alfred-quote">“{activeQuote}”</p>
        </div>

        <div className="alfred-actions">
          <button type="button" className="alfred-btn" onClick={handleNextDispatch}>
            New Tip
          </button>
          <button
            type="button"
            className="alfred-btn alfred-btn-gold"
            onClick={handleOraclePing}
            disabled={props.pendingTasksForSelected.length === 0}
          >
            Focus Next
          </button>
        </div>
      </div>
    </article>
  );
}
