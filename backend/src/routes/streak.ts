import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { StreakDecisionModel } from '../models/StreakDecision.js';
import { computeUserTaskStreak } from '../utils/streak.js';

export const streakRouter = Router();
streakRouter.use(requireAuth);

streakRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const summary = await computeUserTaskStreak(req.user!.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

streakRouter.put('/decision/:date', async (req: AuthenticatedRequest, res, next) => {
  try {
    const date = String(req.params.date ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
      return;
    }
    if (typeof req.body?.consider !== 'boolean') {
      res.status(400).json({ error: 'Boolean "consider" field is required.' });
      return;
    }

    await StreakDecisionModel.findOneAndUpdate(
      { userId: req.user!.id, date },
      { $set: { consider: req.body.consider } },
      { upsert: true, new: true },
    );

    const summary = await computeUserTaskStreak(req.user!.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});
