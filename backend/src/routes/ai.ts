import { GoogleGenAI, type Part } from '@google/genai';
import { Router } from 'express';
import { env } from '../config/env.js';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { AiMessageModel, type IAiMealSuggestion, type IAiMessage } from '../models/AiMessage.js';
import { GoalModel } from '../models/Goal.js';
import { TaskModel } from '../models/Task.js';
import { UserModel } from '../models/User.js';
import { WaterLogModel } from '../models/WaterLog.js';
import { getTodayKey } from '../utils/streak.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

const genAi = env.geminiApiKey ? new GoogleGenAI({ apiKey: env.geminiApiKey }) : null;

function serializeAiMessage(
  doc: Pick<
    IAiMessage,
    '_id' | 'role' | 'text' | 'imageDataUrl' | 'mealSuggestion' | 'createdAt'
  >,
) {
  const created = doc.createdAt instanceof Date ? doc.createdAt : new Date(doc.createdAt);
  const ms = doc.mealSuggestion?.title ? doc.mealSuggestion : undefined;
  return {
    id: String(doc._id),
    role: doc.role,
    text: doc.text,
    imageDataUrl: doc.imageDataUrl,
    mealSuggestion: ms
      ? {
          title: ms.title,
          calories: typeof ms.calories === 'number' ? ms.calories : undefined,
          proteinG: typeof ms.proteinG === 'number' ? ms.proteinG : undefined,
          carbsG: typeof ms.carbsG === 'number' ? ms.carbsG : undefined,
          fatG: typeof ms.fatG === 'number' ? ms.fatG : undefined,
          details: ms.details || undefined,
        }
      : undefined,
    createdAt: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function toRoundedNumber(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 10) / 10 : undefined;
  }
  const match = String(val).replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 10) / 10;
}

function extractCleanMealTitle(raw: string): string {
  const cleaned = raw.replace(/[*#`]/g, '');

  // 0) Highest priority: explicit "Estimated Meal Name: ..." or "Meal Name: ..."
  const explicitNameMatch = cleaned.match(
    /(?:^|\n)\s*(?:\d+[.)]\s*|[-•]\s*)?(?:estimated\s+)?meal\s+name\s*[:\-–]\s*([^\n]+)/i,
  );
  if (explicitNameMatch) {
    const direct = explicitNameMatch[1].replace(/\([^)]*\)/g, '').split(/[.,;|]/)[0].trim();
    if (direct.length >= 2) {
      return direct.slice(0, 48);
    }
  }

  // 1) Next: explicit label like "Food: ..." or "Identified Foods: ..."
  const labelMatch = cleaned.match(
    /(?:^|\n)\s*(?:\d+[.)]\s*|[-•]\s*)?(?:meal|food|dish|item|identified foods?(?:\s*&\s*portions?)?)\s*[:\-–]\s*([^\n.;]+)/i,
  );
  let candidate = labelMatch ? labelMatch[1] : '';

  // 2) Or phrase like "This image shows a plate of ..." / "Looks like ..."
  if (!candidate) {
    const phraseMatch = cleaned.match(
      /(?:image shows|photo shows|picture shows|looks like|appears to be|this is)\s+(?:a\s+|an\s+|the\s+)?([^\n.,;]+)/i,
    );
    if (phraseMatch) candidate = phraseMatch[1];
  }

  // 3) Fallback to first non-conversational short line
  if (!candidate) {
    candidate =
      cleaned
        .split('\n')
        .map((line) => line.replace(/^\s*(?:\d+[.)]\s*|[-•>]\s*)/, '').trim())
        .find(
          (line) =>
            line.length >= 3 &&
            !/^(here|sure|based on|estimated|note|tip|calories|protein|carbs|fat|total|visual)/i.test(
              line,
            ),
        ) || '';
  }

  candidate = candidate
    .replace(/^(?:a|an|the)\s+/i, '')
    .replace(/\([^)]*\)/g, '')
    .split(/[.,;:|]/)[0]
    .trim();

  const words = candidate.split(/\s+/).filter(Boolean).slice(0, 6);
  const finalTitle = words.join(' ').slice(0, 48).trim();
  if (!finalTitle || finalTitle.length < 2) return 'Analyzed Meal';
  return finalTitle.charAt(0).toUpperCase() + finalTitle.slice(1);
}

function parseMealFromProse(text: string): IAiMealSuggestion | undefined {
  const normalized = text.replace(/(\d),(\d{3})\b/g, '$1$2');
  const calMatch = normalized.match(/(?:calories?|kcal)\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)/i)
    ?? normalized.match(/(\d+(?:\.\d+)?)\s*(?:-\s*\d+(?:\.\d+)?)?\s*kcal\b/i)
    ?? normalized.match(/(\d+(?:\.\d+)?)\s*(?:to|-|–)\s*\d+(?:\.\d+)?\s*calories?\b/i);
  const proteinMatch = normalized.match(/protein\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);
  const carbsMatch = normalized.match(/carb(?:ohydrate)?s?\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);
  const fatMatch = normalized.match(/fats?\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);

  if (!calMatch && !proteinMatch) return undefined;

  return {
    title: extractCleanMealTitle(text),
    calories: calMatch ? toRoundedNumber(calMatch[1]) : undefined,
    proteinG: proteinMatch ? toRoundedNumber(proteinMatch[1]) : undefined,
    carbsG: carbsMatch ? toRoundedNumber(carbsMatch[1]) : undefined,
    fatG: fatMatch ? toRoundedNumber(fatMatch[1]) : undefined,
  };
}

function extractMealSuggestion(rawReply: string): {
  cleanText: string;
  mealSuggestion?: IAiMealSuggestion;
} {
  const match = rawReply.match(/(?:```(?:json)?\s*)?\*{0,2}MEAL_JSON\*{0,2}\s*[:=]\s*(\{[\s\S]*?\})\s*(?:```)?/i);
  if (!match) {
    const cleanText = rawReply.trim();
    return { cleanText, mealSuggestion: parseMealFromProse(cleanText) };
  }

  const cleanText = rawReply.replace(match[0], '').trim();
  try {
    const parsed = JSON.parse(match[1]) as Record<string, unknown>;
    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    if (!title) {
      return { cleanText, mealSuggestion: parseMealFromProse(cleanText) };
    }
    const mealSuggestion: IAiMealSuggestion = {
      title,
      calories: toRoundedNumber(parsed.calories),
      proteinG: toRoundedNumber(parsed.proteinG),
      carbsG: toRoundedNumber(parsed.carbsG),
      fatG: toRoundedNumber(parsed.fatG),
      details: typeof parsed.details === 'string' ? parsed.details.trim() || undefined : undefined,
    };
    return { cleanText, mealSuggestion };
  } catch {
    return { cleanText, mealSuggestion: parseMealFromProse(cleanText) };
  }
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
      `1) Start with a clean line: Estimated Meal Name: <short 2-5 word food name only, e.g. 6-Piece Glazed Donuts>.`,
      `2) Give a clear breakdown with Estimated Calories (kcal), Estimated Protein (g), Estimated Carbs (g), and Estimated Fat (g) — noting it is a visual estimate.`,
      `3) Offer one practical tip (e.g., protein/hydration pairing).`,
      `4) On the very last line of your reply (with NO code fences), append exactly: MEAL_JSON:{"title":"same short Estimated Meal Name","calories":number,"proteinG":number,"carbsG":number,"fatG":number,"details":"short ingredients summary"}.`,
      `When the user uploads a WORKOUT/GYM image (not food), identify the exercise/equipment and give concise form or routine tips without MEAL_JSON.`,
    ].join('\n');

    const historyParts = [...recentHistory]
      .reverse()
      .map((msg) => `${msg.role === 'user' ? 'User' : 'Coach'}: ${msg.text || '[Image uploaded]'}`)
      .join('\n');

    const userPrompt = rawText || 'Please analyze this image and estimate calories and macros if it is food.';
    const imageSuffix = parsedImage
      ? '\n\nIf this image contains food or a drink, include "Estimated Meal Name: <short 2-5 word food name>" in your breakdown and end with a single raw line:\nMEAL_JSON:{"title":"Short food name only","calories":0,"proteinG":0,"carbsG":0,"fatG":0,"details":"short ingredients summary"}'
      : '';
    const fullTextPrompt = historyParts
      ? `Recent conversation:\n${historyParts}\n\nCurrent user message: ${userPrompt}${imageSuffix}`
      : `${userPrompt}${imageSuffix}`;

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

    const rawReply =
      response.text?.trim() || 'I processed your request, but could not generate a text response.';
    const { cleanText, mealSuggestion } = parsedImage
      ? extractMealSuggestion(rawReply)
      : { cleanText: rawReply, mealSuggestion: undefined };

    const savedAssistantMsg = await AiMessageModel.create({
      userId: user.id,
      role: 'assistant',
      text: cleanText || rawReply,
      mealSuggestion,
    });

    res.status(201).json({
      userMessage: serializeAiMessage(savedUserMsg),
      assistantMessage: serializeAiMessage(savedAssistantMsg),
    });
  } catch (err) {
    next(err);
  }
});
