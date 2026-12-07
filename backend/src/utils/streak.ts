import type { Types } from 'mongoose';
import { FitnessGroupModel, type ISquadMemberSubdoc } from '../models/FitnessGroup.js';
import { FitnessPostModel, type IFitnessPost } from '../models/FitnessPost.js';
import { StreakDecisionModel } from '../models/StreakDecision.js';
import { TaskModel } from '../models/Task.js';

export const STREAK_GOALS: Array<{ minDays: number; title: string }> = [
  { minDays: 30, title: 'Premium' },
  { minDays: 15, title: 'Platinum' },
  { minDays: 7, title: 'Gold' },
  { minDays: 0, title: 'Silver' },
];

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function addDays(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + delta));
}

export function getStreakTierInfo(streakDays: number): {
  rankTitle: string;
  nextRankTitle: string | null;
  daysToNextRank: number;
} {
  for (let i = 0; i < STREAK_GOALS.length; i += 1) {
    const tier = STREAK_GOALS[i];
    if (streakDays >= tier.minDays) {
      const nextTier = i > 0 ? STREAK_GOALS[i - 1] : null;
      return {
        rankTitle: tier.title,
        nextRankTitle: nextTier ? nextTier.title : null,
        daysToNextRank: nextTier ? Math.max(0, nextTier.minDays - streakDays) : 0,
      };
    }
  }
  return { rankTitle: 'Silver', nextRankTitle: 'Gold', daysToNextRank: 7 };
}

export async function computeUserTaskStreak(
  userId: string | Types.ObjectId,
  todayKey = getTodayKey(),
) {
  const [completedTasks, decisionDocs] = await Promise.all([
    TaskModel.find({ userId, completed: true }, { date: 1 }).lean(),
    StreakDecisionModel.find({ userId }, { date: 1, consider: 1 }).lean(),
  ]);

  const completedByDate = new Map<string, number>();
  for (const task of completedTasks) {
    completedByDate.set(task.date, (completedByDate.get(task.date) ?? 0) + 1);
  }

  const decisions: Record<string, boolean> = {};
  for (const doc of decisionDocs) {
    decisions[doc.date] = doc.consider !== false;
  }

  const isConsidered = (dateKey: string) => decisions[dateKey] !== false;
  const isQualified = (dateKey: string) => (completedByDate.get(dateKey) ?? 0) >= 1 && isConsidered(dateKey);

  const todayCompletedCount = completedByDate.get(todayKey) ?? 0;
  const todayTaskRequirementMet = todayCompletedCount >= 1;
  const todayConsidered = isConsidered(todayKey);
  const todayCounted = todayTaskRequirementMet && todayConsidered;

  let currentStreak = todayCounted ? 1 : 0;
  let cursor = addDays(todayKey, -1);
  for (let i = 0; i < 365; i += 1) {
    if (!isConsidered(cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    if (isQualified(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  const allDates = new Set<string>([todayKey, ...completedByDate.keys(), ...Object.keys(decisions)]);
  const sortedDates = Array.from(allDates).sort();
  let bestStreak = currentStreak;

  if (sortedDates.length > 0) {
    let run = 0;
    let scanKey = sortedDates[0];
    for (let i = 0; i < 730; i += 1) {
      if (scanKey > todayKey) break;
      if (!isConsidered(scanKey)) {
        scanKey = addDays(scanKey, 1);
        continue;
      }
      if (isQualified(scanKey)) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else if (scanKey !== todayKey) {
        run = 0;
      }
      scanKey = addDays(scanKey, 1);
    }
  }

  const tier = getStreakTierInfo(currentStreak);

  return {
    currentStreak,
    bestStreak,
    todayCompletedCount,
    todayTaskRequirementMet,
    todayConsidered,
    todayCounted,
    ...tier,
    decisions,
  };
}

export function computeGroupMemberStreak(
  members: Array<Pick<ISquadMemberSubdoc, 'id'>>,
  posts: Array<Pick<IFitnessPost, 'authorId' | 'date' | 'approvals'>>,
  memberEmailId: string,
  todayKey = getTodayKey(),
): number {
  const requiredIds = members
    .filter((m) => m.id !== memberEmailId)
    .map((m) => m.id);

  if (requiredIds.length === 0) return 0;

  const verifiedDates = new Set<string>();
  for (const post of posts) {
    if (post.authorId !== memberEmailId) continue;
    const isVerified = requiredIds.every((reqId) => post.approvals.includes(reqId));
    if (isVerified) {
      verifiedDates.add(post.date);
    }
  }

  let streak = verifiedDates.has(todayKey) ? 1 : 0;
  let cursor = addDays(todayKey, -1);
  for (let i = 0; i < 365; i += 1) {
    if (verifiedDates.has(cursor)) {
      streak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }
  return streak;
}

export async function computeOverallUserSquadStreak(memberEmailId: string): Promise<number> {
  const normalized = memberEmailId.trim().toLowerCase();
  const groups = await FitnessGroupModel.find(
    { 'members.id': normalized },
    { _id: 1, members: 1 },
  ).lean();

  if (groups.length === 0) return 0;

  const groupIds = groups.map((g) => g._id);
  const posts = await FitnessPostModel.find(
    { groupId: { $in: groupIds }, authorId: normalized },
    { groupId: 1, authorId: 1, date: 1, approvals: 1 },
  ).lean();

  let best = 0;
  for (const group of groups) {
    const groupPosts = posts.filter((p) => String(p.groupId) === String(group._id));
    const s = computeGroupMemberStreak(group.members, groupPosts, normalized);
    if (s > best) best = s;
  }
  return best;
}
