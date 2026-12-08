import mongoose from 'mongoose';
import { Router } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { FitnessGroupModel, type IFitnessGroup } from '../models/FitnessGroup.js';
import { FitnessMessageModel, type IFitnessMessage } from '../models/FitnessMessage.js';
import { FitnessPostModel, type IFitnessPost } from '../models/FitnessPost.js';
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

function parseOptionalNumber(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 10) / 10;
}

function serializePost(
  doc: Pick<
    IFitnessPost,
    | '_id'
    | 'groupId'
    | 'authorId'
    | 'authorName'
    | 'type'
    | 'title'
    | 'details'
    | 'calories'
    | 'proteinG'
    | 'carbsG'
    | 'fatG'
    | 'durationMin'
    | 'date'
    | 'photoDataUrl'
    | 'approvals'
    | 'createdAt'
  >,
) {
  return {
    id: String(doc._id),
    groupId: String(doc.groupId),
    authorId: doc.authorId,
    authorName: doc.authorName,
    type: doc.type,
    title: doc.title,
    details: doc.details || '',
    calories: typeof doc.calories === 'number' ? doc.calories : undefined,
    proteinG: typeof doc.proteinG === 'number' ? doc.proteinG : undefined,
    carbsG: typeof doc.carbsG === 'number' ? doc.carbsG : undefined,
    fatG: typeof doc.fatG === 'number' ? doc.fatG : undefined,
    durationMin: typeof doc.durationMin === 'number' ? doc.durationMin : undefined,
    date: doc.date,
    photoDataUrl: doc.photoDataUrl,
    approvals: doc.approvals || [],
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
  };
}

function serializeMessage(
  doc: Pick<IFitnessMessage, '_id' | 'senderId' | 'senderName' | 'text' | 'timeLabel' | 'editedAt'>,
) {
  return {
    id: String(doc._id),
    senderId: doc.senderId,
    senderName: doc.senderName,
    text: doc.text,
    createdAt: doc.timeLabel,
    edited: Boolean(doc.editedAt),
  };
}

function resolveMemberRole(
  group: Pick<IFitnessGroup, 'createdBy'>,
  member: { userId: mongoose.Types.ObjectId; role?: string },
): 'admin' | 'member' {
  if (member.role === 'admin') return 'admin';
  if (String(member.userId) === String(group.createdBy)) return 'admin';
  return 'member';
}

async function hydrateGroup(
  groupDoc: Pick<IFitnessGroup, '_id' | 'code' | 'name' | 'createdBy' | 'members' | 'createdAt'>,
) {
  const [posts, messages] = await Promise.all([
    FitnessPostModel.find({ groupId: groupDoc._id }).sort({ createdAt: -1 }).lean(),
    FitnessMessageModel.find({ groupId: groupDoc._id }).sort({ createdAt: 1 }).limit(200).lean(),
  ]);

  return {
    id: String(groupDoc._id),
    code: groupDoc.code,
    name: groupDoc.name,
    createdBy: String(groupDoc.createdBy),
    createdAt:
      groupDoc.createdAt instanceof Date ? groupDoc.createdAt.toISOString() : String(groupDoc.createdAt),
    members: groupDoc.members.map((m) => ({
      id: m.id,
      name: m.name,
      role: resolveMemberRole(groupDoc, m),
    })),
    posts: posts.map(serializePost),
    messages: messages.map(serializeMessage),
  };
}

squadsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const memberEmail = req.user!.email.trim().toLowerCase();
    const groups = await FitnessGroupModel.find({ 'members.id': memberEmail })
      .sort({ createdAt: -1 })
      .lean();

    const hydrated = await Promise.all(groups.map(hydrateGroup));
    res.json({ groups: hydrated });
  } catch (err) {
    next(err);
  }
});

squadsRouter.get('/my-history', async (req: AuthenticatedRequest, res, next) => {
  try {
    const memberEmail = req.user!.email.trim().toLowerCase();
    const [groups, posts] = await Promise.all([
      FitnessGroupModel.find({ 'members.id': memberEmail }, { _id: 1, name: 1, members: 1 }).lean(),
      FitnessPostModel.find({ authorId: memberEmail }).sort({ date: -1, createdAt: -1 }).lean(),
    ]);

    const groupMap = new Map<string, { name: string; members: Array<{ id: string }> }>();
    for (const g of groups) {
      groupMap.set(String(g._id), { name: g.name, members: g.members });
    }

    const history = posts.map((post) => {
      const grp = groupMap.get(String(post.groupId));
      const requiredIds = grp
        ? grp.members.filter((m) => m.id !== post.authorId).map((m) => m.id)
        : [];
      const verified =
        requiredIds.length > 0 && requiredIds.every((id) => post.approvals.includes(id));

      return {
        ...serializePost(post),
        groupName: grp?.name ?? 'Squad',
        verified,
      };
    });

    res.json({ posts: history });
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
          role: 'admin',
          joinedAt: new Date().toISOString(),
        },
      ],
    });

    res.status(201).json({ group: await hydrateGroup(created) });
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
        role: 'member',
        joinedAt: new Date().toISOString(),
      });
      await group.save();
    }

    res.json({ group: await hydrateGroup(group), alreadyMember });
  } catch (err) {
    next(err);
  }
});

squadsRouter.patch('/:groupId/members/:memberId/role', async (req: AuthenticatedRequest, res, next) => {
  try {
    const actorEmail = req.user!.email.trim().toLowerCase();
    const targetEmail = decodeURIComponent(String(req.params.memberId ?? '')).trim().toLowerCase();
    const nextRole = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'member' ? 'member' : null;

    if (!nextRole) {
      res.status(400).json({ error: 'Role must be "admin" or "member".' });
      return;
    }

    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': actorEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const actor = group.members.find((m) => m.id === actorEmail);
    if (!actor || resolveMemberRole(group, actor) !== 'admin') {
      res.status(403).json({ error: 'Only a channel admin can change member roles.' });
      return;
    }

    const target = group.members.find((m) => m.id === targetEmail);
    if (!target) {
      res.status(404).json({ error: 'Target member not found in this channel.' });
      return;
    }

    if (nextRole === 'member') {
      const adminCount = group.members.filter((m) => resolveMemberRole(group, m) === 'admin').length;
      if (adminCount <= 1 && resolveMemberRole(group, target) === 'admin') {
        res.status(400).json({ error: 'Channel must have at least one admin.' });
        return;
      }
    }

    target.role = nextRole;
    await group.save();

    res.json({ group: await hydrateGroup(group) });
  } catch (err) {
    next(err);
  }
});

squadsRouter.delete('/:groupId/members/:memberId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const actorEmail = req.user!.email.trim().toLowerCase();
    const targetEmail = decodeURIComponent(String(req.params.memberId ?? '')).trim().toLowerCase();

    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': actorEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const actor = group.members.find((m) => m.id === actorEmail);
    if (!actor || resolveMemberRole(group, actor) !== 'admin') {
      res.status(403).json({ error: 'Only a channel admin can remove members.' });
      return;
    }

    if (targetEmail === actorEmail) {
      res.status(400).json({ error: 'Admins cannot remove themselves.' });
      return;
    }

    const target = group.members.find((m) => m.id === targetEmail);
    if (!target) {
      res.status(404).json({ error: 'Member not found in this channel.' });
      return;
    }

    group.members = group.members.filter((m) => m.id !== targetEmail);
    await group.save();

    res.json({ group: await hydrateGroup(group) });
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
    const rawDate = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayKey();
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

    const createdPost = await FitnessPostModel.create({
      groupId: group._id,
      authorId: memberEmail,
      authorName: user.name,
      type,
      title,
      details,
      calories: parseOptionalNumber(req.body?.calories),
      proteinG: parseOptionalNumber(req.body?.proteinG),
      carbsG: parseOptionalNumber(req.body?.carbsG),
      fatG: parseOptionalNumber(req.body?.fatG),
      durationMin: parseOptionalNumber(req.body?.durationMin),
      date,
      photoDataUrl,
      approvals: [],
    });

    res.status(201).json({
      post: serializePost(createdPost),
      group: await hydrateGroup(group),
    });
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

    const post = await FitnessPostModel.findOne({
      _id: req.params.postId,
      groupId: group._id,
    });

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

    await post.save();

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

    res.json({
      post: serializePost(post),
      verified: isNowVerified,
      group: await hydrateGroup(group),
    });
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

    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const createdMsg = await FitnessMessageModel.create({
      groupId: group._id,
      senderId: memberEmail,
      senderName: user.name,
      text,
      timeLabel,
    });

    res.status(201).json({
      message: serializeMessage(createdMsg),
      group: await hydrateGroup(group),
    });
  } catch (err) {
    next(err);
  }
});

squadsRouter.patch('/:groupId/messages/:messageId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const memberEmail = req.user!.email.trim().toLowerCase();
    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': memberEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const msg = await FitnessMessageModel.findOne({
      _id: req.params.messageId,
      groupId: group._id,
    });

    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    if (msg.senderId !== memberEmail) {
      res.status(403).json({ error: 'You can only edit your own messages.' });
      return;
    }

    const text = String(req.body?.text ?? '').trim();
    if (!text) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    msg.text = text;
    msg.editedAt = new Date();
    await msg.save();

    res.json({
      message: serializeMessage(msg),
      group: await hydrateGroup(group),
    });
  } catch (err) {
    next(err);
  }
});

squadsRouter.delete('/:groupId/messages/:messageId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const memberEmail = req.user!.email.trim().toLowerCase();
    const group = await FitnessGroupModel.findOne({
      _id: req.params.groupId,
      'members.id': memberEmail,
    });

    if (!group) {
      res.status(404).json({ error: 'Squad not found or access denied.' });
      return;
    }

    const msg = await FitnessMessageModel.findOne({
      _id: req.params.messageId,
      groupId: group._id,
    });

    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    const actor = group.members.find((m) => m.id === memberEmail);
    const isAdmin = actor ? resolveMemberRole(group, actor) === 'admin' : false;

    if (msg.senderId !== memberEmail && !isAdmin) {
      res.status(403).json({ error: 'Only the sender or a channel admin can delete this message.' });
      return;
    }

    await msg.deleteOne();

    res.json({
      deletedId: String(msg._id),
      group: await hydrateGroup(group),
    });
  } catch (err) {
    next(err);
  }
});
