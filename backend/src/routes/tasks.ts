import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { type ITask, TaskModel } from '../models/Task.js';

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const VALID_PRIORITIES = new Set(['standard', 'tactical', 'critical']);
const VALID_CATEGORIES = new Set(['Mission', 'Training', 'Work', 'Personal']);

export function serializeTask(doc: Pick<ITask, '_id' | 'title' | 'date' | 'priority' | 'category' | 'completed' | 'createdAt'>) {
  return {
    id: String(doc._id),
    title: doc.title,
    date: doc.date,
    priority: doc.priority,
    category: doc.category,
    completed: Boolean(doc.completed),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
  };
}

tasksRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    const filter = dateFilter ? { userId, date: dateFilter } : { userId };
    const docs = await TaskModel.find(filter).sort({ createdAt: -1 }).lean();

    res.json({ tasks: docs.map(serializeTask) });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const title = String(req.body?.title ?? '').trim();
    const date = String(req.body?.date ?? '').trim();
    const priority = String(req.body?.priority ?? 'tactical');
    const category = String(req.body?.category ?? 'Mission');

    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD task date is required.' });
      return;
    }
    if (!VALID_PRIORITIES.has(priority)) {
      res.status(400).json({ error: 'Invalid task priority.' });
      return;
    }
    if (!VALID_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Invalid task category.' });
      return;
    }

    const created = await TaskModel.create({
      userId,
      title,
      date,
      priority: priority as ITask['priority'],
      category: category as ITask['category'],
      completed: false,
    });

    res.status(201).json({ task: serializeTask(created) });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    const existing = await TaskModel.findOne({ _id: id, userId });
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    if (typeof req.body?.completed === 'boolean') {
      existing.completed = req.body.completed;
    }
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      existing.title = req.body.title.trim();
    }

    await existing.save();
    res.json({ task: serializeTask(existing) });
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    const deleted = await TaskModel.findOneAndDelete({ _id: id, userId });
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    res.json({ deletedId: id });
  } catch (err) {
    next(err);
  }
});
