import type { PoolClient } from "pg";

type DbExecutor = Pick<PoolClient, "query">;

/**
 * A day-seven choice is earned by checking in on each of the first seven
 * season days. If it was not claimed before that season closed, keep the
 * choice available until the player claims it in a later live season.
 */
export async function prepareSeasonStreakRollovers(db: DbExecutor, userId: string, currentSeasonId: string) {
  const eligible = await db.query<{ season_id: string; cycle_no: number }>(
    `WITH ordered_checkins AS (
         SELECT c.season_id,c.day_index,
                c.day_index-ROW_NUMBER() OVER(PARTITION BY c.season_id ORDER BY c.day_index) AS run_group
           FROM season_daily_checkins c
           JOIN seasons candidate ON candidate.id=c.season_id
          WHERE c.user_id=$1::uuid
            AND c.season_id<>$2::uuid
            AND candidate.state IN ('CLOSED','PAYOUT','ARCHIVED')
       ),
       streak_runs AS (
         SELECT season_id,MIN(day_index) AS first_day,COUNT(*)::int AS run_length
           FROM ordered_checkins
          GROUP BY season_id,run_group
       ),
       ranked_runs AS (
         SELECT season_id,
                DENSE_RANK() OVER(PARTITION BY season_id ORDER BY first_day)::int AS cycle_no,
                run_length
           FROM streak_runs
       )
       SELECT s.id::text AS season_id,r.cycle_no
         FROM ranked_runs r
         JOIN seasons s ON s.id=r.season_id
        WHERE r.run_length>=7
          AND NOT EXISTS (
            SELECT 1
              FROM season_streak_rewards claimed
             WHERE claimed.season_id=s.id
               AND claimed.user_id=$1::uuid
               AND claimed.cycle_no=r.cycle_no
               AND claimed.day_index=7
          )
        ORDER BY COALESCE(s.closed_at,s.ends_at,s.created_at),s.created_at,r.cycle_no`,
    [userId, currentSeasonId],
  );

  for (const row of eligible.rows) {
    await db.query(
      `INSERT INTO season_streak_rollovers(user_id,source_season_id,cycle_no,status)
       VALUES($1::uuid,$2::uuid,$3,'PENDING')
       ON CONFLICT(user_id,source_season_id,cycle_no) DO NOTHING`,
      [userId, row.season_id, row.cycle_no],
    );
  }

  const pending = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM season_streak_rollovers
      WHERE user_id=$1::uuid
        AND status='PENDING'`,
    [userId],
  );
  return Number(pending.rows[0]?.count ?? 0);
}
