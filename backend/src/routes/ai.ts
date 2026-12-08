import { GoogleGenAI, type Part } from '@google/genai';
import { Router } from 'express';
import { env } from '../config/env.js';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { AiMessageModel, type IAiMessage } from '../models/AiMessage.js';
import { GoalModel } from '../models/Goal.js';
import { TaskModel } from '../models/Task.js';
import { UserModel } from '../models/User.js';
import { WaterLogModel } from '../models/WaterLog.js';
import { getTodayKey } from '../utils/streak.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

const genAi = env.geminiApiKey ? new GoogleGenAI({ apiKey: env.geminiApiKey }) : null;

function serializeAiMessage(
  doc: Pick<IAiMessage, '_id' | 'role' | 'text' | 'imageDataUrl' | 'createdAt'>,
) {
  const created = doc.createdAt instanceof Date ? doc.createdAt : new Date(doc.createdAt);
  return {
    id: String(doc._id),
    role: doc.role,
    text: doc.text,
    imageDataUrl: doc.imageDataUrl,
    createdAt: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

aiRouter.get('/messages', async (req: AuthenticatedRequest, res, next) => {
  try {
    const docs = await AiMessageModel.find({ userId: req.user!.id })
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();
    res.json({ messages: docs.map(serializeAiMessage) });
  } catch (err) {
    next(err);
  }
});

aiRouter.delete('/messages', async (req: AuthenticatedRequest, res, next) => {
  try {
    await AiMessageModel.deleteMany({ userId: req.user!.id });
    res.json({ cleared: true });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/chat', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!genAi || !env.geminiApiKey) {
      res.status(503).json({ error: 'Gemini AI is not configured on the backend.' });
      return;
    }

    const user = req.user!;
    const rawText = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const imageDataUrl =
      typeof req.body?.imageDataUrl === 'string' && req.body.imageDataUrl.trim()
        ? req.body.imageDataUrl.trim()
        : undefined;

    if (!rawText && !imageDataUrl) {
      res.status(400).json({ error: 'Enter a question or upload an image.' });
      return;
    }

    const parsedImage = imageDataUrl ? parseDataUrl(imageDataUrl) : null;
    if (imageDataUrl && !parsedImage) {
      res.status(400).json({ error: 'Invalid image format. Please upload a JPG or PNG image.' });
      return;
    }

    const today = getTodayKey();
    const [todayTasks, goals, waterLog, userDoc, recentHistory] = await Promise.all([
      TaskModel.find({ userId: user.id, date: today }, { title: 1, completed: 1, priority: 1 }).lean(),
      GoalModel.find({ userId: user.id, completed: false }, { title: 1, horizon: 1, progress: 1 }).lean(),
      WaterLogModel.findOne({ userId: user.id, date: today }, { intakeMl: 1 }).lean(),
      UserModel.findById(user.id, { waterGoalMl: 1, waterUnit: 1 }).lean(),
      AiMessageModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(8).lean(),
    ]);

    const completedCount = todayTasks.filter((t) => t.completed).length;
    const pendingTasks = todayTasks.filter((t) => !t.completed).map((t) => t.title);
    const waterIntakeMl = waterLog?.intakeMl ?? 0;
    const waterGoalMl = userDoc?.waterGoalMl ?? 2500;

    const systemInstruction = [
      `You are the AI Fitness, Nutrition & Daily Tracker Coach inside ${user.name}'s DailyTracker app.`,
      `Keep replies accurate, clear, well-structured, and concise.`,
      `User live context for today (${today}):`,
      `- Tasks: ${completedCount}/${todayTasks.length} completed. Pending: ${pendingTasks.length > 0 ? pendingTasks.join('; ') : 'none'}.`,
      `- Water intake: ${waterIntakeMl} ml / ${waterGoalMl} ml goal.`,
      `- Active goals: ${goals.length > 0 ? goals.map((g) => `${g.title} (${g.horizon}, ${g.progress}%)`).join('; ') : 'none'}.`,
      `When the user uploads a FOOD or MEAL image:`,
      `1) Identify the visible foods and estimated portions.`,
      `2) Give a clear breakdown with Estimated Calories (kcal), Protein (g), Carbs (g), and Fat (g) — noting it is a visual estimate.`,
      `3) Offer one practical tip (e.g., protein/hydration pairing).`,
      `When the user uploads a WORKOUT/GYM image, identify the exercise/equipment and give concise form or routine tips.`,
    ].join('\n');

    const historyParts = [...recentHistory]
      .reverse()
      .map((msg) => `${msg.role === 'user' ? 'User' : 'Coach'}: ${msg.text || '[Image uploaded]'}`)
      .join('\n');

    const userPrompt = rawText || 'Please analyze this image and estimate calories and macros if it is food.';
    const fullTextPrompt = historyParts
      ? `Recent conversation:\n${historyParts}\n\nCurrent user message: ${userPrompt}`
      : userPrompt;

    const parts: Part[] = [{ text: fullTextPrompt }];
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data,
        },
      });
    }

    const savedUserMsg = await AiMessageModel.create({
      userId: user.id,
      role: 'user',
      text: rawText || 'Analyze uploaded image',
      imageDataUrl,
    });

    const response = await genAi.models.generateContent({
      model: env.geminiModel,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction,
      },
    });

    const replyText =
      response.text?.trim() || 'I processed your request, but could not generate a text response.';

    const savedAssistantMsg = await AiMessageModel.create({
      userId: user.id,
      role: 'assistant',
      text: replyText,
    });

    res.status(201).json({
      userMessage: serializeAiMessage(savedUserMsg),
      assistantMessage: serializeAiMessage(savedAssistantMsg),
    });
  } catch (err) {
    next(err);
  }
});
