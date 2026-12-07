import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { GoalModel } from '../models/Goal.js';
import { NotificationModel } from '../models/Notification.js';
import { StreakDecisionModel } from '../models/StreakDecision.js';
import { TaskModel } from '../models/Task.js';
import { UserModel } from '../models/User.js';
import { computeOverallUserSquadStreak } from '../utils/streak.js';
import { serializeGoal } from './goals.js';
import { serializeNotification } from './notifications.js';
import { serializeTask } from './tasks.js';
import { readUserWaterState } from './water.js';

export const trackerRouter = Router();
trackerRouter.use(requireAuth);

trackerRouter.get('/bootstrap', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;

    const [tasks, goals, water, decisionDocs, notifications, userDoc, squadStreak] =
      await Promise.all([
        TaskModel.find({ userId: user.id }).sort({ createdAt: -1 }).lean(),
        GoalModel.find({ userId: user.id }).sort({ createdAt: -1 }).lean(),
        readUserWaterState(user.id),
        StreakDecisionModel.find({ userId: user.id }).lean(),
        NotificationModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(12).lean(),
        UserModel.findById(user.id, { timer: 1 }).lean(),
        computeOverallUserSquadStreak(user.email),
      ]);

    const streakConsiderByDate: Record<string, boolean> = {};
    for (const doc of decisionDocs) {
      streakConsiderByDate[doc.date] = doc.consider !== false;
    }

    res.json({
      trackerState: {
        tasks: tasks.map(serializeTask),
        goals: goals.map(serializeGoal),
        waterGoalMl: water.goalMl,
        waterUnit: water.unit,
        waterByDateMl: water.byDateMl,
        streakConsiderByDate,
      },
      notifications: notifications.map(serializeNotification),
      timer: userDoc?.timer ?? {
        label: '',
        durationMinutes: 25,
        endTimeMs: null,
        remainingMs: 25 * 60 * 1000,
        running: false,
      },
      squadStreak,
    });
  } catch (err) {
    next(err);
  }
});
