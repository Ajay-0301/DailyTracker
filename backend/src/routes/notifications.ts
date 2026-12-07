import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { type INotification, NotificationModel } from '../models/Notification.js';
import { UserModel } from '../models/User.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

export function serializeNotification(
  doc: Pick<INotification, '_id' | 'title' | 'message' | 'read' | 'createdAt'>,
) {
  const created = doc.createdAt instanceof Date ? doc.createdAt : new Date(doc.createdAt);
  return {
    id: String(doc._id),
    title: doc.title,
    message: doc.message,
    read: Boolean(doc.read),
    createdAt: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

notificationsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const [docs, user] = await Promise.all([
      NotificationModel.find({ userId }).sort({ createdAt: -1 }).limit(12).lean(),
      UserModel.findById(userId, { timer: 1 }).lean(),
    ]);

    res.json({
      notifications: docs.map(serializeNotification),
      timer: user?.timer ?? {
        label: '',
        durationMinutes: 25,
        endTimeMs: null,
        remainingMs: 25 * 60 * 1000,
        running: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const title = String(req.body?.title ?? '').trim() || 'Reminder';
    const message = String(req.body?.message ?? '').trim();

    if (!message) {
      res.status(400).json({ error: 'Notification message is required.' });
      return;
    }

    const created = await NotificationModel.create({
      userId: req.user!.id,
      title,
      message,
      read: false,
    });

    res.status(201).json({ notification: serializeNotification(created) });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.put('/timer', async (req: AuthenticatedRequest, res, next) => {
  try {
    const label = typeof req.body?.label === 'string' ? req.body.label : '';
    const durationMinutes =
      typeof req.body?.durationMinutes === 'number' && req.body.durationMinutes > 0
        ? Math.max(1, Math.min(240, Math.round(req.body.durationMinutes)))
        : 25;
    const endTimeMs =
      typeof req.body?.endTimeMs === 'number' && Number.isFinite(req.body.endTimeMs)
        ? req.body.endTimeMs
        : null;
    const remainingMs =
      typeof req.body?.remainingMs === 'number' && Number.isFinite(req.body.remainingMs)
        ? Math.max(0, Math.round(req.body.remainingMs))
        : durationMinutes * 60 * 1000;
    const running = Boolean(req.body?.running);

    const timer = { label, durationMinutes, endTimeMs, remainingMs, running };
    await UserModel.findByIdAndUpdate(req.user!.id, { $set: { timer } });

    res.json({ timer });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.delete('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const deleted = await NotificationModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.user!.id,
    });
    if (!deleted) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.delete('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    await NotificationModel.deleteMany({ userId: req.user!.id });
    res.json({ cleared: true });
  } catch (err) {
    next(err);
  }
});
