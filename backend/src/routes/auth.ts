import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth, signAuthToken } from '../middleware/auth.js';
import { UserModel } from '../models/User.js';

export const authRouter = Router();

function formatNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

authRouter.post('/signup', async (req, res, next) => {
  try {
    const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
    const rawPassword = String(req.body?.password ?? '');
    const rawName = String(req.body?.name ?? '').trim();

    if (!rawEmail || !rawEmail.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (rawPassword.trim().length < 4) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }

    const existing = await UserModel.findOne({ email: rawEmail }).lean();
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
      return;
    }

    const name = rawName || formatNameFromEmail(rawEmail);
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const created = await UserModel.create({
      name,
      email: rawEmail,
      passwordHash,
      waterGoalMl: 2500,
      waterUnit: 'ml',
    });

    const user = { id: String(created._id), name: created.name, email: created.email };
    const token = signAuthToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
    const rawPassword = String(req.body?.password ?? '');

    if (!rawEmail || !rawPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const found = await UserModel.findOne({ email: rawEmail });
    if (!found) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const matches = await bcrypt.compare(rawPassword, found.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = { id: String(found._id), name: found.name, email: found.email };
    const token = signAuthToken(user);
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
