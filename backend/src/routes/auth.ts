import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { type AuthenticatedRequest, requireAuth, signAuthToken } from '../middleware/auth.js';
import { UserModel } from '../models/User.js';

export const authRouter = Router();

const googleClient = env.googleClientId
  ? new OAuth2Client(env.googleClientId, env.googleClientSecret || undefined)
  : null;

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
      authProvider: 'local',
      lastLoginAt: new Date(),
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

    if (!found.passwordHash) {
      res.status(401).json({
        error: 'This account uses Google Sign-In. Please continue with Google.',
      });
      return;
    }

    const matches = await bcrypt.compare(rawPassword, found.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    found.lastLoginAt = new Date();
    await found.save();

    const user = { id: String(found._id), name: found.name, email: found.email };
    const token = signAuthToken(user);
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/google', async (req, res, next) => {
  try {
    if (!googleClient || !env.googleClientId) {
      res.status(503).json({ error: 'Google OAuth is not configured on the server.' });
      return;
    }

    let idToken = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';

    if (!idToken && typeof req.body?.code === 'string' && req.body.code.trim()) {
      const { tokens } = await googleClient.getToken({
        code: req.body.code.trim(),
        redirect_uri: 'postmessage',
      });
      idToken = tokens.id_token || '';
    }

    if (!idToken) {
      res.status(400).json({ error: 'Google credential token is required.' });
      return;
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.googleClientId,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      res.status(401).json({ error: 'Could not verify Google account email.' });
      return;
    }

    const email = payload.email.trim().toLowerCase();
    const name = payload.name?.trim() || formatNameFromEmail(email);

    let userDoc = await UserModel.findOne({ email });
    if (!userDoc) {
      userDoc = await UserModel.create({
        name,
        email,
        authProvider: 'google',
        googleSub: payload.sub,
        avatarUrl: payload.picture,
        lastLoginAt: new Date(),
        waterGoalMl: 2500,
        waterUnit: 'ml',
      });
    } else {
      if (!userDoc.googleSub && payload.sub) {
        userDoc.googleSub = payload.sub;
      }
      if (payload.picture && !userDoc.avatarUrl) {
        userDoc.avatarUrl = payload.picture;
      }
      userDoc.lastLoginAt = new Date();
      await userDoc.save();
    }

    const user = { id: String(userDoc._id), name: userDoc.name, email: userDoc.email };
    const token = signAuthToken(user);
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
