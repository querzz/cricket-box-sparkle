import type { PoolClient } from "pg";

type DbExecutor = Pick<PoolClient, "query">;

/**
 * A day-seven choice is earned by checking in on each of the first seven
 * season days. If it was not claimed before that season closed, keep the
 * choice available until the player claims it in a later live season.
 */
export async function prepareSeasonStreakRollovers(db: DbExecutor, userId: string, currentSeasonId: string) {
  const eligible = await db.query<{ season_id: string }>(
    \`SELECT s.id::text AS season_id
       FROM seasons s
      WHERE s.id <> $2::uuid
        AND s.state IN ('CLOSED','PAYOUT','ARCHIVED')
        AND (
          SELECT COUNT(DISTINCT c.day_index)
            FROM season_daily_checkins c
           WHERE c.season_id=s.id
             AND c.user_id=$1::uuid
             AND c.day_index BETWEEN 1 AND 7
        ) = 7
        AND NOT EXISTS (
          SELECT 1
            FROM season_streak_rewards r
           WHERE r.season_id=s.id
             AND r.user_id=$1::uuid
             AND r.cycle_no=1
             AND r.day_index=7
        )
      ORDER BY COALESCE(s.closed_at,s.ends_at,s.created_at),s.created_at\`,
    [userId, currentSeasonId],
  );

  for (const row of eligible.rows) {
    await db.query(
      \`INSERT INTO season_streak_rollovers(user_id,source_season_id,cycle_no,status)
       VALUES($1::uuid,$2::uuid,1,'PENDING')
       ON CONFLICT(user_id,source_season_id,cycle_no) DO NOTHING\`,
      [userId, row.season_id],
    );
  }

  const pending = await db.query<{ count: string }>(
    \`SELECT COUNT(*)::text AS count
       FROM season_streak_rollovers
      WHERE user_id=$1::uuid
        AND status='PENDING'\`,
    [userId],
  );
  return Number(pending.rows[0]?.count ?? 0);
}
