import { query } from "./db.ts";

const DAY_MS = 86_400_000;

export const DAILY_STREAK_REWARDS = [1,1,1,2,2,3] as const;
export const DAILY_STREAK_TOTAL_DAYS = 7;

export type DailyStreakSummary = {
  enabled: boolean;
  totalDays: number;
  currentDay: number;
  visitedDays: number;
  currentStreak: number;
  checkedInToday: boolean;
  eligibleForReward: boolean;
  rewardStars: number;
};

export function getSeasonDayCount(startsAt: string | Date | null, endsAt: string | Date | null) {
  if (!startsAt || !endsAt) return 0;
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.max(1, Math.ceil((end - start) / DAY_MS));
}

export function getCurrentSeasonDay(startsAt: string | Date | null, endsAt: string | Date | null, now = Date.now()) {
  const totalDays = getSeasonDayCount(startsAt, endsAt);
  if (!totalDays || !startsAt || !endsAt) return 0;
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  if (now < start) return 0;
  if (now >= end) return totalDays;
  return Math.min(totalDays, Math.floor((now - start) / DAY_MS) + 1);
}

export async function recordSeasonCheckin(seasonId: string, userId: string, startsAt: string | null, endsAt: string | null) {
  const dayIndex = getCurrentSeasonDay(startsAt, endsAt);
  if (!dayIndex) return 0;
  await query(
    `INSERT INTO season_daily_checkins (season_id,user_id,day_index)
     VALUES ($1::uuid,$2::uuid,$3)
     ON CONFLICT (season_id,user_id,day_index) DO NOTHING`,
    [seasonId, userId, dayIndex],
  );
  return dayIndex;
}

export function summarizeCheckins(days: number[], totalDays: number, currentDay: number, rewardStars = 10): DailyStreakSummary {
  const unique = [...new Set(days)].filter((day) => Number.isInteger(day) && day >= 1 && day <= totalDays).sort((a,b) => a-b);
  let currentStreak = 0;
  const checkedToday = currentDay > 0 && unique.includes(currentDay);
  const streakAnchor = checkedToday ? currentDay : currentDay - 1;
  if (streakAnchor > 0) {
    const set = new Set(unique);
    for (let day = streakAnchor; set.has(day); day -= 1) currentStreak += 1;
  }
  return {
    enabled: totalDays > 0,
    totalDays,
    currentDay,
    visitedDays: unique.length,
    currentStreak,
    checkedInToday: checkedToday,
    eligibleForReward: currentStreak >= DAILY_STREAK_TOTAL_DAYS,
    rewardStars: Math.max(0, Math.floor(rewardStars)),
  };
}


export async function getUserDailyStreakForUser(seasonId: string, userId: string, startsAt: string | null, endsAt: string | null, rewardStars = 10) {
  const totalDays = getSeasonDayCount(startsAt, endsAt);
  const currentDay = getCurrentSeasonDay(startsAt, endsAt);
  if (!totalDays) return summarizeCheckins([], 0, 0, rewardStars);
  const result = await query<{ day_index: number }>(
    `SELECT day_index FROM season_daily_checkins WHERE season_id=$1::uuid AND user_id=$2::uuid ORDER BY day_index ASC`,
    [seasonId, userId],
  );
  return summarizeCheckins(result.rows.map((row) => Number(row.day_index)), totalDays, currentDay, rewardStars);
}


/** Return the portion of a reward that fits below a user's balance cap. */
export function getCappedRewardAmount(requestedAmount: number, currentAmount: number, maximumAmount: number): number {
  const requested = Number.isFinite(requestedAmount) ? Math.max(0, Math.floor(requestedAmount)) : 0;
  const current = Number.isFinite(currentAmount) ? Math.max(0, Math.floor(currentAmount)) : 0;
  const maximum = Number.isFinite(maximumAmount) ? Math.max(0, Math.floor(maximumAmount)) : 0;
  return Math.min(requested, Math.max(0, maximum - current));
}
