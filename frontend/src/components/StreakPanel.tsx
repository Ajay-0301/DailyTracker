import type { StreakSummary } from '../types/tracker';
import { STREAK_GOALS } from '../utils/trackerStorage';

interface StreakPanelProps {
  streak: StreakSummary;
  onToggleTodayConsidered: (consider: boolean) => void;
}

export default function StreakPanel({ streak, onToggleTodayConsidered }: StreakPanelProps) {
  const statusLabel = !streak.todayConsidered
    ? 'Skipped'
    : streak.todayTaskRequirementMet
      ? 'Counted (+1)'
      : 'Needs 1 Task';

  const statusTone = !streak.todayConsidered
    ? 'streak-pill-muted'
    : streak.todayTaskRequirementMet
      ? 'streak-pill-active'
      : 'streak-pill-pending';

  return (
    <article className="dash-card streak-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Consistency</span>
          <h2>Daily Streak</h2>
        </div>
        <span className={`streak-pill ${statusTone}`}>{statusLabel}</span>
      </div>

      <div className="streak-hero">
        <div className="streak-count-box">
          <strong>{streak.currentStreak}</strong>
          <span>{streak.currentStreak === 1 ? 'Day' : 'Days'}</span>
        </div>

        <div className="streak-meta">
          <div className="streak-rank-row">
            <span className="meta-label">Streak Goal</span>
            <strong className="rank-value">{streak.rankTitle}</strong>
          </div>
          <div className="streak-rank-row">
            <span className="meta-label">Best</span>
            <strong>{streak.bestStreak}d</strong>
          </div>
          {streak.nextRankTitle ? (
            <p className="streak-next-rank">
              {streak.daysToNextRank}d to <span>{streak.nextRankTitle}</span>
            </p>
          ) : (
            <p className="streak-next-rank">Premium tier reached</p>
          )}
        </div>
      </div>

      <div className="streak-tiers" aria-label="Streak goal tiers">
        {[...STREAK_GOALS].reverse().map((tier) => {
          const isUnlocked = streak.currentStreak >= tier.minDays;
          const isCurrent = streak.rankTitle === tier.title;
          return (
            <div
              key={tier.title}
              className={[
                'streak-tier-pill',
                isUnlocked ? 'streak-tier-unlocked' : '',
                isCurrent ? 'streak-tier-current' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <strong>{tier.title}</strong>
              <span>{tier.minDays}d+</span>
            </div>
          );
        })}
      </div>

      <div className="streak-rule-box">
        <div className="streak-rule-line">
          <span className={streak.todayTaskRequirementMet ? 'rule-check rule-check-done' : 'rule-check'}>
            {streak.todayTaskRequirementMet ? '✓' : '•'}
          </span>
          <span>
            1 task/day required · <strong>{streak.todayCompletedCount}</strong> done today
          </span>
        </div>

        <div className="streak-decision">
          <div className="decision-toggle" role="group" aria-label="Today streak consideration">
            <button
              type="button"
              className={streak.todayConsidered ? 'decision-btn decision-btn-active' : 'decision-btn'}
              onClick={() => onToggleTodayConsidered(true)}
            >
              Count Today
            </button>
            <button
              type="button"
              className={!streak.todayConsidered ? 'decision-btn decision-btn-skip' : 'decision-btn'}
              onClick={() => onToggleTodayConsidered(false)}
            >
              Skip Today
            </button>
          </div>
          <p className="decision-hint">
            {streak.todayConsidered
              ? streak.todayTaskRequirementMet
                ? 'Today counts toward your streak.'
                : 'Complete 1 task to count today.'
              : 'Today skipped — prior streak stays intact.'}
          </p>
        </div>
      </div>
    </article>
  );
}
