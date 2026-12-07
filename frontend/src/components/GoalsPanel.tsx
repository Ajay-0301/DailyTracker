import { type FormEvent, useRef, useState } from 'react';
import type { GoalHorizon, TrackerGoal } from '../types/tracker';
import { formatReadableDate } from '../utils/trackerStorage';

interface GoalsPanelProps {
  goals: TrackerGoal[];
  onCreateGoal: (input: { title: string; horizon: GoalHorizon; targetDate?: string }) => void;
  onToggleGoal: (goalId: string) => void;
  onStepGoalProgress: (goalId: string, delta: number) => void;
  onDeleteGoal: (goalId: string) => void;
}

interface GoalCardProps {
  horizon: GoalHorizon;
  eyebrow: string;
  heading: string;
  placeholder: string;
  goals: TrackerGoal[];
  onCreateGoal: (input: { title: string; horizon: GoalHorizon; targetDate?: string }) => void;
  onToggleGoal: (goalId: string) => void;
  onStepGoalProgress: (goalId: string, delta: number) => void;
  onDeleteGoal: (goalId: string) => void;
}

function GoalCard({
  horizon,
  eyebrow,
  heading,
  placeholder,
  goals,
  onCreateGoal,
  onToggleGoal,
  onStepGoalProgress,
  onDeleteGoal,
}: GoalCardProps) {
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [hint, setHint] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const doneCount = goals.filter((goal) => goal.completed).length;
  const activeCount = goals.length - doneCount;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setHint('Enter a goal title first.');
      inputRef.current?.focus();
      return;
    }

    onCreateGoal({
      title: trimmed,
      horizon,
      targetDate: targetDate || undefined,
    });
    setTitle('');
    setTargetDate('');
    setHint('');
  }

  return (
    <article className="dash-card goal-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">{eyebrow}</span>
          <h2>{heading}</h2>
        </div>

        <div className="task-counters">
          <span className="counter-pill counter-done">{doneCount} Done</span>
          <span className="counter-pill counter-pending">{activeCount} Active</span>
        </div>
      </div>

      <form className="goal-form" onSubmit={handleSubmit} noValidate>
        <input
          ref={inputRef}
          type="text"
          className="goal-title-input"
          placeholder={placeholder}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (hint) setHint('');
          }}
          aria-label={`${heading} title`}
        />

        <div className="goal-form-row">
          <input
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
            aria-label={`${heading} target date`}
          />
          <button type="submit" className="goal-add-btn">
            + Add Goal
          </button>
        </div>

        {hint ? (
          <p className="task-form-hint" role="alert">
            {hint}
          </p>
        ) : null}
      </form>

      <ul className="goal-list">
        {goals.length === 0 ? (
          <li className="task-empty">No {heading.toLowerCase()} added yet.</li>
        ) : (
          goals.map((goal) => (
            <li key={goal.id} className={goal.completed ? 'goal-item goal-item-done' : 'goal-item'}>
              <div className="goal-item-top">
                <button
                  type="button"
                  className={goal.completed ? 'task-check task-check-done' : 'task-check'}
                  onClick={() => onToggleGoal(goal.id)}
                  aria-label={goal.completed ? `Reopen "${goal.title}"` : `Complete "${goal.title}"`}
                >
                  {goal.completed ? '✓' : ''}
                </button>

                <div className="goal-copy">
                  <span className="goal-title">{goal.title}</span>
                  {goal.targetDate ? (
                    <span className="goal-date">Target: {formatReadableDate(goal.targetDate)}</span>
                  ) : null}
                </div>

                <button
                  type="button"
                  className="task-delete-btn"
                  onClick={() => onDeleteGoal(goal.id)}
                  aria-label={`Delete "${goal.title}"`}
                  title="Delete goal"
                >
                  ✕
                </button>
              </div>

              <div className="goal-progress-row">
                <div className="goal-bar-track" aria-label={`Progress ${goal.progress}%`}>
                  <div className="goal-bar-fill" style={{ width: `${goal.progress}%` }} />
                </div>

                <div className="goal-step-controls">
                  <button
                    type="button"
                    className="goal-step-btn"
                    onClick={() => onStepGoalProgress(goal.id, -25)}
                    aria-label={`Decrease progress on "${goal.title}"`}
                  >
                    -25%
                  </button>
                  <span className="goal-pct">{goal.progress}%</span>
                  <button
                    type="button"
                    className="goal-step-btn"
                    onClick={() => onStepGoalProgress(goal.id, 25)}
                    aria-label={`Increase progress on "${goal.title}"`}
                  >
                    +25%
                  </button>
                </div>
              </div>
            </li>
          ))
        )}
      </ul>
    </article>
  );
}

export default function GoalsPanel({
  goals,
  onCreateGoal,
  onToggleGoal,
  onStepGoalProgress,
  onDeleteGoal,
}: GoalsPanelProps) {
  const shortGoals = goals.filter((goal) => goal.horizon === 'short');
  const longGoals = goals.filter((goal) => goal.horizon === 'long');

  return (
    <section className="goals-grid" aria-label="Short-term and long-term goals">
      <GoalCard
        horizon="short"
        eyebrow="Near Horizon · Days / Weeks"
        heading="Short-Term Goals"
        placeholder="Add a short-term goal..."
        goals={shortGoals}
        onCreateGoal={onCreateGoal}
        onToggleGoal={onToggleGoal}
        onStepGoalProgress={onStepGoalProgress}
        onDeleteGoal={onDeleteGoal}
      />

      <GoalCard
        horizon="long"
        eyebrow="Big Picture · Months / Year"
        heading="Long-Term Goals"
        placeholder="Add a long-term goal..."
        goals={longGoals}
        onCreateGoal={onCreateGoal}
        onToggleGoal={onToggleGoal}
        onStepGoalProgress={onStepGoalProgress}
        onDeleteGoal={onDeleteGoal}
      />
    </section>
  );
}
