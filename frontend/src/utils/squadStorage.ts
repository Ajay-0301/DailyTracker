import type { FitnessGroup, FitnessPost, SquadMember } from '../types/tracker';
import { addDays, getStreakTierInfo, getTodayKey } from './trackerStorage';

export interface SquadStreakSummary {
  currentStreak: number;
  bestStreak: number;
  verifiedCount: number;
  todayVerified: boolean;
  todayPending: boolean;
  tierTitle: string;
  nextTierTitle: string | null;
  daysToNextTier: number;
}

const SQUAD_STORAGE_KEY = 'dailytracker_squads_v1';

export function normalizeMemberId(email: string): string {
  return email.trim().toLowerCase();
}

export function generateGroupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `FIT-${suffix}`;
}

export function createSeedGroups(currentUser: SquadMember): FitnessGroup[] {
  const today = getTodayKey();
  const yesterday = addDays(today, -1);

  return [
    {
      id: 'group-wayne-fit',
      code: 'WAYNE-3',
      name: 'Gotham Fitness Squad',
      createdAt: new Date().toISOString(),
      members: [
        currentUser,
        { id: 'dick.grayson@gotham.fit', name: 'Dick Grayson' },
        { id: 'barbara.gordon@gotham.fit', name: 'Barbara Gordon' },
      ],
      posts: [
        {
          id: 'post-seed-1',
          type: 'meal',
          title: 'Grilled Chicken Bowl & Brown Rice',
          details: '540 kcal · 46g protein · Post-morning cardio',
          date: today,
          createdAt: new Date().toISOString(),
          authorId: 'dick.grayson@gotham.fit',
          authorName: 'Dick Grayson',
          approvals: ['barbara.gordon@gotham.fit'],
        },
        {
          id: 'post-seed-2',
          type: 'workout',
          title: 'Upper Body Push + 20m Conditioning',
          details: 'Bench 4x8, Overhead Press 3x10, Rope sprints',
          date: yesterday,
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          authorId: currentUser.id,
          authorName: currentUser.name,
          approvals: ['dick.grayson@gotham.fit', 'barbara.gordon@gotham.fit'],
        },
      ],
    },
  ];
}

export function loadFitnessGroups(currentUser: SquadMember): FitnessGroup[] {
  try {
    const raw = localStorage.getItem(SQUAD_STORAGE_KEY);
    if (!raw) {
      const seeded = createSeedGroups(currentUser);
      saveFitnessGroups(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const seeded = createSeedGroups(currentUser);
      saveFitnessGroups(seeded);
      return seeded;
    }
    return parsed as FitnessGroup[];
  } catch {
    return createSeedGroups(currentUser);
  }
}

export function saveFitnessGroups(groups: FitnessGroup[]): void {
  try {
    localStorage.setItem(SQUAD_STORAGE_KEY, JSON.stringify(groups));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRequiredApprovers(group: FitnessGroup, authorId: string): SquadMember[] {
  return group.members.filter((member) => member.id !== authorId);
}

export function isPostVerified(group: FitnessGroup, post: FitnessPost): boolean {
  const required = getRequiredApprovers(group, post.authorId);
  if (required.length === 0) return false;
  return required.every((member) => post.approvals.includes(member.id));
}

export function computeMemberSquadStreak(group: FitnessGroup, memberId: string): number {
  return computeSquadStreakSummary(group, memberId).currentStreak;
}

export function computeSquadStreakSummary(
  group: FitnessGroup,
  memberId: string,
): SquadStreakSummary {
  const verifiedDates = new Set<string>();
  const pendingDates = new Set<string>();
  let verifiedCount = 0;

  for (const post of group.posts) {
    if (post.authorId !== memberId) continue;
    if (isPostVerified(group, post)) {
      verifiedDates.add(post.date);
      verifiedCount += 1;
    } else {
      pendingDates.add(post.date);
    }
  }

  const today = getTodayKey();
  const todayVerified = verifiedDates.has(today);
  const todayPending = !todayVerified && pendingDates.has(today);

  let currentStreak = todayVerified ? 1 : 0;
  let cursor = addDays(today, -1);
  for (let i = 0; i < 365; i += 1) {
    if (verifiedDates.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  let bestStreak = currentStreak;
  const sortedDates = Array.from(verifiedDates).sort();
  if (sortedDates.length > 0) {
    let run = 0;
    let prev: string | null = null;
    for (const dateKey of sortedDates) {
      if (prev && addDays(prev, 1) === dateKey) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prev = dateKey;
    }
  }

  const tier = getStreakTierInfo(currentStreak);

  return {
    currentStreak,
    bestStreak,
    verifiedCount,
    todayVerified,
    todayPending,
    tierTitle: tier.rankTitle,
    nextTierTitle: tier.nextRankTitle,
    daysToNextTier: tier.daysToNextRank,
  };
}

export function computeOverallSquadStreak(groups: FitnessGroup[], memberId: string): number {
  let best = 0;
  for (const group of groups) {
    if (!group.members.some((m) => m.id === memberId)) continue;
    const streak = computeMemberSquadStreak(group, memberId);
    if (streak > best) best = streak;
  }
  return best;
}

/**
 * Compresses an uploaded image file to a lightweight JPEG DataURL
 * so gym/meal photo proofs fit cleanly in localStorage without lag.
 */
export function compressProofImage(file: File, maxDimension = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
