import { type FormEvent, useEffect, useState } from 'react';
import type { WaterUnit } from '../types/tracker';
import { formatWaterAmount } from '../utils/trackerStorage';

interface WaterTrackerProps {
  unit: WaterUnit;
  goalMl: number;
  intakeMl: number;
  selectedDateLabel: string;
  onChangeUnit: (unit: WaterUnit) => void;
  onUpdateGoalMl: (goalMl: number) => void;
  onAdjustIntakeMl: (deltaMl: number) => void;
  onResetToday: () => void;
}

function toDisplayValue(ml: number, unit: WaterUnit): string {
  if (unit === 'L') {
    return String(Math.round((ml / 1000) * 100) / 100);
  }
  return String(Math.round(ml));
}

function toMl(rawValue: number, unit: WaterUnit): number {
  return unit === 'L' ? Math.round(rawValue * 1000) : Math.round(rawValue);
}

export default function WaterTracker({
  unit,
  goalMl,
  intakeMl,
  selectedDateLabel,
  onChangeUnit,
  onUpdateGoalMl,
  onAdjustIntakeMl,
  onResetToday,
}: WaterTrackerProps) {
  const [goalInput, setGoalInput] = useState(() => toDisplayValue(goalMl, unit));
  const [customInput, setCustomInput] = useState('');

  useEffect(() => {
    setGoalInput(toDisplayValue(goalMl, unit));
  }, [goalMl, unit]);

  const percentage = goalMl > 0 ? Math.min(100, Math.round((intakeMl / goalMl) * 100)) : 0;
  const remainingMl = Math.max(0, goalMl - intakeMl);
  const goalReached = goalMl > 0 && intakeMl >= goalMl;

  const quickSteps =
    unit === 'L'
      ? [
          { label: '-0.25 L', deltaMl: -250 },
          { label: '+0.25 L', deltaMl: 250 },
          { label: '+0.5 L', deltaMl: 500 },
        ]
      : [
          { label: '-250 ml', deltaMl: -250 },
          { label: '+250 ml', deltaMl: 250 },
          { label: '+500 ml', deltaMl: 500 },
        ];

  function handleGoalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numeric = Number(goalInput);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    const nextMl = Math.max(100, Math.min(15000, toMl(numeric, unit)));
    onUpdateGoalMl(nextMl);
  }

  function handleCustomAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numeric = Number(customInput);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    onAdjustIntakeMl(toMl(numeric, unit));
    setCustomInput('');
  }

  return (
    <article className="dash-card water-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">Hydration</span>
          <h2>Water Intake</h2>
        </div>

        <div className="unit-switch" role="group" aria-label="Water unit">
          <button
            type="button"
            className={unit === 'ml' ? 'unit-btn unit-btn-active' : 'unit-btn'}
            onClick={() => onChangeUnit('ml')}
          >
            ml
          </button>
          <button
            type="button"
            className={unit === 'L' ? 'unit-btn unit-btn-active' : 'unit-btn'}
            onClick={() => onChangeUnit('L')}
          >
            L
          </button>
        </div>
      </div>

      <div className="water-readout">
        <div>
          <strong className="water-current">{formatWaterAmount(intakeMl, unit)}</strong>
          <span className="water-target">
            of {formatWaterAmount(goalMl, unit)} · {selectedDateLabel}
          </span>
        </div>
        <span className={goalReached ? 'water-badge water-badge-done' : 'water-badge'}>
          {goalReached ? 'Goal Hit' : `${percentage}%`}
        </span>
      </div>

      <div className="water-bar-track" role="progressbar" aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}>
        <div className="water-bar-fill" style={{ width: `${percentage}%` }} />
      </div>

      <p className="water-remaining">
        {goalReached ? 'Daily goal complete.' : `${formatWaterAmount(remainingMl, unit)} left today.`}
      </p>

      <div className="water-quick-row">
        {quickSteps.map((step) => (
          <button
            key={step.label}
            type="button"
            className={step.deltaMl < 0 ? 'water-quick-btn water-quick-minus' : 'water-quick-btn'}
            onClick={() => onAdjustIntakeMl(step.deltaMl)}
          >
            {step.label}
          </button>
        ))}
        <button type="button" className="water-reset-btn" onClick={onResetToday} title="Reset day intake">
          Reset
        </button>
      </div>

      <div className="water-forms-grid">
        <form className="water-inline-form" onSubmit={handleGoalSubmit}>
          <label>
            <span>Daily Goal ({unit})</span>
            <div className="water-input-group">
              <input
                type="number"
                step={unit === 'L' ? '0.1' : '50'}
                min={unit === 'L' ? '0.2' : '100'}
                value={goalInput}
                onChange={(event) => setGoalInput(event.target.value)}
                aria-label={`Daily water goal in ${unit}`}
              />
              <button type="submit">Set</button>
            </div>
          </label>
        </form>

        <form className="water-inline-form" onSubmit={handleCustomAdd}>
          <label>
            <span>Log Custom ({unit})</span>
            <div className="water-input-group">
              <input
                type="number"
                step={unit === 'L' ? '0.1' : '50'}
                min={unit === 'L' ? '0.05' : '10'}
                placeholder={unit === 'L' ? '0.35' : '350'}
                value={customInput}
                onChange={(event) => setCustomInput(event.target.value)}
                aria-label={`Custom water amount in ${unit}`}
              />
              <button type="submit">Add</button>
            </div>
          </label>
        </form>
      </div>
    </article>
  );
}
