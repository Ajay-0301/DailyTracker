import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { GoalModel, type IGoal } from '../models/Goal.js';

export const goalsRouter = Router();
goalsRouter.use(requireAuth);

export function serializeGoal(doc: Pick<IGoal, '_id' | 'title' | 'horizon' | 'targetDate' | 'progress' | 'completed' | 'createdAt'>) {
  return {
    id: String(doc._id),
    title: doc.title,
    horizon: doc.horizon,
    targetDate: doc.targetDate || undefined,
    progress: Number(doc.progress),
    completed: Boolean(doc.completed),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
  };
}

goalsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const docs = await GoalModel.find({ userId: req.user!.id }).sort({ createdAt: -1 }).lean();
    res.json({ goals: docs.map(serializeGoal) });
  } catch (err) {
    next(err);
  }
});

goalsRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const title = String(req.body?.title ?? '').trim();
    const horizon = String(req.body?.horizon ?? '');
    const targetDate =
      typeof req.body?.targetDate === 'string' && req.body.targetDate.trim()
        ? req.body.targetDate.trim()
        : undefined;

    if (!title) {
      res.status(400).json({ error: 'Goal title is required.' });
      return;
    }
    if (horizon !== 'short' && horizon !== 'long') {
      res.status(400).json({ error: 'Goal horizon must be "short" or "long".' });
      return;
    }

    const created = await GoalModel.create({
      userId: req.user!.id,
      title,
      horizon,
      targetDate,
      progress: 0,
      completed: false,
    });

    res.status(201).json({ goal: serializeGoal(created) });
  } catch (err) {
    next(err);
  }
});

goalsRouter.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const existing = await GoalModel.findOne({ _id: id, userId: req.user!.id });

    if (!existing) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    let nextProgress =
      typeof req.body?.progress === 'number'
        ? Math.max(0, Math.min(100, Math.round(req.body.progress)))
        : existing.progress;

    let nextCompleted =
      typeof req.body?.completed === 'boolean' ? req.body.completed : existing.completed;

    if (typeof req.body?.completed === 'boolean' && typeof req.body?.progress !== 'number') {
      nextProgress = nextCompleted ? 100 : Math.min(nextProgress, 75);
    } else if (typeof req.body?.progress === 'number' && typeof req.body?.completed !== 'boolean') {
      nextCompleted = nextProgress >= 100;
    }

    existing.progress = nextProgress;
    existing.completed = nextCompleted;
    await existing.save();

    res.json({ goal: serializeGoal(existing) });
  } catch (err) {
    next(err);
  }
});

goalsRouter.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await GoalModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.user!.id,
    });

    if (!deleted) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});
