import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { FitnessGroupModel, type IFitnessGroup } from '../models/FitnessGroup.js';
import { NotificationModel } from '../models/Notification.js';
import { getTodayKey } from '../utils/streak.js';

export const squadsRouter = Router();
squadsRouter.use(requireAuth);

function generateGroupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `FIT-${suffix}`;
}

async function generateUniqueGroupCode(): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateGroupCode();
    const existing = await FitnessGroupModel.exists({ code });
    if (!existing) return code;
  }
  return `FIT-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

function serializeGroup(doc: Pick<IFitnessGroup, '_id' | 'code' | 'name' | 'members' | 'posts' | 'messages' | 'createdAt'>) {
  return {
    id: String(doc._id),
    code: doc.code,
    name: doc.name,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    members: doc.members.map((m) => ({ id: m.id, name: m.name })),
    posts: doc.posts,
    messages: doc.messages,
  };
}

squadsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const memberEmail = req.user!.email.trim().toLowerCase();
    const groups = await FitnessGroupModel.find({ 'members.id': memberEmail })
      .sort({ createdAt: -1 })
      .lean();

    res.json({ groups: groups.map(serializeGroup) });
  } catch (err) {
    next(err);
  }
});

squadsRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Squad name is required.' });
      return;
    }

    const user = req.user!;
    const code = await generateUniqueGroupCode();
    const memberEmail = user.email.trim().toLowerCase();

    const created = await FitnessGroupModel.create({
      code,
      name,
      createdBy: new mongoose.Types.ObjectId(user.id),
      members: [
        {
          userId: new mongoose.Types.ObjectId(user.id),
          id: memberEmail,
          name: user.name,
          joinedAt: new Date().toISOString(),
        },
      ],
      posts: [],
      messages: [],
    });

    res.status(201).json({ group: serializeGroup(created) });
  } catch (err) {
    next(err);
  }
});

squadsRouter.post('/join', async (req: AuthenticatedRequest, res, next) => {
  try {
    const code = String(req.body?.code ?? '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Group code is required.' });
      return;
    }

    const group = await FitnessGroupModel.findOne({ code });
    if (!group) {
      res.status(404).json({ error: `No squad found with code "${code}".` });
      return;
    }

    const user = req.user!;
    const memberEmail = user.email.trim().toLowerCase();
    const alreadyMember = group.members.some((m) => m.id === memberEmail);

    if (!alreadyMember) {
      group.members.push({
        userId: new mongoose.Types.ObjectId(user.id),
        id: memberEmail,
        name: user.name,
        joinedAt: new Date().toISOString(),
      });
      await group.save();
    }

    res.json({ group: serializeGroup(group), alreadyMember });
  } catch (err) {
    next(err);
  }
});

squadsRouter.post('/:groupId/posts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const memberEmail = user.email.trim().toLowerCase();
    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': memberEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const type: 'workout' | 'meal' | null =
      req.body?.type === 'meal' ? 'meal' : req.body?.type === 'workout' ? 'workout' : null;
    const title = String(req.body?.title ?? '').trim();
    const details = String(req.body?.details ?? '').trim();
    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string' && req.body.photoDataUrl.trim()
        ? req.body.photoDataUrl.trim()
        : undefined;

    if (!type) {
      res.status(400).json({ error: 'Post type must be "workout" or "meal".' });
      return;
    }
    if (!title) {
      res.status(400).json({ error: 'Post title is required.' });
      return;
    }
    if (type === 'workout' && !photoDataUrl) {
      res.status(400).json({ error: 'Workout proof requires a photo upload.' });
      return;
    }

    const newPost = {
      id: `pst-${crypto.randomUUID()}`,
      authorId: memberEmail,
      authorName: user.name,
      type,
      title,
      details,
      date: getTodayKey(),
      photoDataUrl,
      approvals: [],
      createdAt: new Date().toISOString(),
    };

    group.posts.unshift(newPost);
    await group.save();

    res.status(201).json({ post: newPost, group: serializeGroup(group) });
  } catch (err) {
    next(err);
  }
});

squadsRouter.post('/:groupId/posts/:postId/approve', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const memberEmail = user.email.trim().toLowerCase();
    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': memberEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const post = group.posts.find((p) => p.id === req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    if (post.authorId === memberEmail) {
      res.status(400).json({ error: 'You cannot approve your own proof.' });
      return;
    }

    const requiredIds = group.members
      .filter((m) => m.id !== post.authorId)
      .map((m) => m.id);

    const wasVerified =
      requiredIds.length > 0 && requiredIds.every((id) => post.approvals.includes(id));

    const alreadyApproved = post.approvals.includes(memberEmail);
    post.approvals = alreadyApproved
      ? post.approvals.filter((id) => id !== memberEmail)
      : [...post.approvals, memberEmail];

    const isNowVerified =
      requiredIds.length > 0 && requiredIds.every((id) => post.approvals.includes(id));

    await group.save();

    if (!wasVerified && isNowVerified) {
      const authorMember = group.members.find((m) => m.id === post.authorId);
      if (authorMember) {
        await NotificationModel.create({
          userId: authorMember.userId,
          title: 'Squad Proof Verified',
          message: `Your ${post.type} proof "${post.title}" was approved by all squad members (+1 fitness streak).`,
          read: false,
        });
      }
    }

    res.json({ post, verified: isNowVerified, group: serializeGroup(group) });
  } catch (err) {
    next(err);
  }
});

squadsRouter.post('/:groupId/messages', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const memberEmail = user.email.trim().toLowerCase();
    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': memberEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const text = String(req.body?.text ?? '').trim();
    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const msg = {
      id: `msg-${crypto.randomUUID()}`,
      senderId: memberEmail,
      senderName: user.name,
      text,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    group.messages.push(msg);
    if (group.messages.length > 200) {
      group.messages = group.messages.slice(-200);
    }
    await group.save();

    res.status(201).json({ message: msg, group: serializeGroup(group) });
  } catch (err) {
    next(err);
  }
});
