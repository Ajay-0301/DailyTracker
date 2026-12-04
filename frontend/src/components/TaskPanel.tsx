import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { TaskCategory, TaskPriority, TrackerTask } from '../types/tracker';
import { formatReadableDate } from '../utils/trackerStorage';

type TaskFilter = 'all' | 'pending' | 'completed';

interface TaskPanelProps {
  selectedDate: string;
  tasksForDate: TrackerTask[];
  highlightedTaskId: string | null;
  onCreateTask: (input: {
    title: string;
    date: string;
    priority: TaskPriority;
    category: TaskCategory;
  }) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
}

const CATEGORIES: TaskCategory[] = ['Mission', 'Training', 'Work', 'Personal'];

export default function TaskPanel({
  selectedDate,
  tasksForDate,
  highlightedTaskId,
  onCreateTask,
  onToggleTask,
  onDeleteTask,
}: TaskPanelProps) {
  const [title, setTitle] = useState('');
  const [taskDate, setTaskDate] = useState(selectedDate);
  const [priority, setPriority] = useState<TaskPriority>('tactical');
  const [category, setCategory] = useState<TaskCategory>('Mission');
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [formHint, setFormHint] = useState('');
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTaskDate(selectedDate);
  }, [selectedDate]);

  const completedCount = tasksForDate.filter((task) => task.completed).length;
  const pendingCount = tasksForDate.length - completedCount;

  const visibleTasks = tasksForDate.filter((task) => {
    if (filter === 'pending') return !task.completed;
    if (filter === 'completed') return task.completed;
    return true;
  });

  function submitTask() {
    const trimmed = title.trim();
    if (!trimmed) {
      setFormHint('Enter a mission title first to create a task.');
      titleInputRef.current?.focus();
      return;
    }

    onCreateTask({
      title: trimmed,
      date: taskDate || selectedDate,
      priority,
      category,
    });
    setTitle('');
    setFormHint('');
    if (filter === 'completed') {
      setFilter('all');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitTask();
  }

  return (
    <article className="dash-card task-card">
      <div className="dash-card-head">
        <div>
          <span className="dash-eyebrow">{formatReadableDate(selectedDate)}</span>
          <h2>Tasks</h2>
        </div>

        <div className="task-counters">
          <span className="counter-pill counter-done">{completedCount} Done</span>
          <span className="counter-pill counter-pending">{pendingCount} Left</span>
        </div>
      </div>

      <form className="task-create-form" onSubmit={handleSubmit} noValidate>
        <input
          ref={titleInputRef}
          type="text"
          className="task-title-input"
          placeholder="Add a task..."
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (formHint) setFormHint('');
          }}
          aria-label="New task title"
        />

        <div className="task-create-controls">
          <input
            type="date"
            value={taskDate}
            onChange={(event) => setTaskDate(event.target.value)}
            aria-label="Target date"
          />

          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value as TaskPriority)}
            aria-label="Task priority"
          >
            <option value="standard">Standard</option>
            <option value="tactical">Tactical</option>
            <option value="critical">Critical</option>
          </select>

          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as TaskCategory)}
            aria-label="Task category"
          >
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <button type="submit" className="task-add-btn">
            + Add Task
          </button>
        </div>

        {formHint ? (
          <p className="task-form-hint" role="alert">
            {formHint}
          </p>
        ) : null}
      </form>

      <div className="task-filter-row" role="tablist" aria-label="Filter tasks">
        {(['all', 'pending', 'completed'] as TaskFilter[]).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={filter === item}
            className={filter === item ? 'filter-tab filter-tab-active' : 'filter-tab'}
            onClick={() => setFilter(item)}
          >
            {item === 'all'
              ? `All (${tasksForDate.length})`
              : item === 'pending'
                ? `Pending (${pendingCount})`
                : `Completed (${completedCount})`}
          </button>
        ))}
      </div>

      <ul className="task-list">
        {visibleTasks.length === 0 ? (
          <li className="task-empty">
            {tasksForDate.length === 0 ? 'No tasks for this date yet.' : `No ${filter} tasks.`}
          </li>
        ) : (
          visibleTasks.map((task) => {
            const isSpotlight = task.id === highlightedTaskId && !task.completed;
            return (
              <li
                key={task.id}
                className={[
                  'task-item',
                  task.completed ? 'task-item-done' : '',
                  isSpotlight ? 'task-item-spotlight' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <button
                  type="button"
                  className={task.completed ? 'task-check task-check-done' : 'task-check'}
                  onClick={() => onToggleTask(task.id)}
                  aria-label={task.completed ? `Mark "${task.title}" pending` : `Mark "${task.title}" completed`}
                >
                  {task.completed ? '✓' : ''}
                </button>

                <div className="task-body">
                  <span className="task-title">{task.title}</span>
                  <div className="task-tags">
                    <span className={`priority-tag priority-${task.priority}`}>{task.priority}</span>
                    <span className="category-tag">{task.category}</span>
                    {isSpotlight ? <span className="oracle-tag">Oracle Focus</span> : null}
                  </div>
                </div>

                <button
                  type="button"
                  className="task-delete-btn"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label={`Delete "${task.title}"`}
                  title="Delete task"
                >
                  ✕
                </button>
              </li>
            );
          })
        )}
      </ul>
    </article>
  );
}
