import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { UserModel } from '../models/User.js';
import { WaterLogModel } from '../models/WaterLog.js';

export const waterRouter = Router();
waterRouter.use(requireAuth);

export async function readUserWaterState(userId: string) {
  const [user, logs] = await Promise.all([
    UserModel.findById(userId, { waterGoalMl: 1, waterUnit: 1 }).lean(),
    WaterLogModel.find({ userId }, { date: 1, intakeMl: 1 }).lean(),
  ]);

  const byDateMl: Record<string, number> = {};
  for (const row of logs) {
    byDateMl[row.date] = Number(row.intakeMl);
  }

  return {
    goalMl: user?.waterGoalMl ?? 2500,
    unit: user?.waterUnit === 'L' ? ('L' as const) : ('ml' as const),
    byDateMl,
  };
}

waterRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await readUserWaterState(req.user!.id));
  } catch (err) {
    next(err);
  }
});

waterRouter.put('/settings', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await UserModel.findById(req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (req.body?.unit === 'L' || req.body?.unit === 'ml') {
      user.waterUnit = req.body.unit;
    }
    if (
      typeof req.body?.goalMl === 'number' &&
      Number.isFinite(req.body.goalMl) &&
      req.body.goalMl > 0
    ) {
      user.waterGoalMl = Math.max(100, Math.min(15000, Math.round(req.body.goalMl)));
    }

    await user.save();
    res.json({ goalMl: user.waterGoalMl, unit: user.waterUnit });
  } catch (err) {
    next(err);
  }
});

waterRouter.put('/log/:date', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const date = String(req.params.date ?? '');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
      return;
    }

    const existing = await WaterLogModel.findOne({ userId, date });
    const currentMl = existing ? existing.intakeMl : 0;
    let nextMl = currentMl;

    if (typeof req.body?.intakeMl === 'number' && Number.isFinite(req.body.intakeMl)) {
      nextMl = Math.max(0, Math.round(req.body.intakeMl));
    } else if (typeof req.body?.deltaMl === 'number' && Number.isFinite(req.body.deltaMl)) {
      nextMl = Math.max(0, Math.round(currentMl + req.body.deltaMl));
    } else {
      res.status(400).json({ error: 'Provide intakeMl or deltaMl.' });
      return;
    }

    await WaterLogModel.findOneAndUpdate(
      { userId, date },
      { $set: { intakeMl: nextMl } },
      { upsert: true, new: true },
    );

    res.json({ date, intakeMl: nextMl });
  } catch (err) {
    next(err);
  }
});
