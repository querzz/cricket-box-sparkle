import { type PoolClient } from "pg";

type DbExecutor = Pick<PoolClient, "query">;

export async function grantActiveFreeSpinCampaigns(
  db: DbExecutor,
  userId: string,
  seasonId: string,
  isParticipant: boolean,
  isSubscribed: boolean,
) {
  if (!isParticipant || !isSubscribed) return 0;

  const campaigns = await db.query<{ id:string; name:string; spins_per_user:number }>(
    "SELECT c.id::text,c.name,c.spins_per_user FROM free_spin_campaigns c JOIN seasons s ON s.id=c.season_id WHERE c.season_id=$1::uuid AND c.enabled=TRUE AND c.starts_at<=now() AND c.ends_at>now() AND s.state IN ('ACTIVE','ENDING') ORDER BY c.created_at ASC",
    [seasonId],
  );

  let granted = 0;
  for (const campaign of campaigns.rows) {
    const state = await db.query<{ bonus_free_spins:number }>(
      "SELECT bonus_free_spins FROM user_state WHERE user_id=$1::uuid FOR UPDATE",
      [userId],
    );
    const amount = Math.max(0, Number(campaign.spins_per_user) || 0);
    const current = Math.max(0, Number(state.rows[0]?.bonus_free_spins ?? 0));
    // Do not consume the campaign claim unless its full reward fits under the account cap.
    if (!state.rows[0] || amount <= 0 || current + amount > 1000) continue;
    const claim = await db.query<{ amount:number }>(
      "INSERT INTO free_spin_campaign_claims(campaign_id,user_id,amount) VALUES($1::uuid,$2::uuid,$3) ON CONFLICT(campaign_id,user_id) DO NOTHING RETURNING amount",
      [campaign.id,userId,amount],
    );
    if (!claim.rows[0]) continue;
    await db.query(
      "UPDATE user_state SET bonus_free_spins=bonus_free_spins+$2,updated_at=now() WHERE user_id=$1::uuid",
      [userId,amount],
    );
    granted += amount;
    await db.query(
      "INSERT INTO audit_logs(action,entity_type,entity_id,after_data) VALUES('GLOBAL_FREE_SPIN_CAMPAIGN_GRANTED','free_spin_campaign',$1,$2::jsonb)",
      [campaign.id,JSON.stringify({userId,seasonId,campaignName:campaign.name,amount})],
    );
  }

  return granted;
}


export async function grantFreeSpinCampaignToCurrentParticipants(
  db: DbExecutor,
  campaignId: string,
  seasonId: string,
) {
  const campaign = await db.query<{ id:string; name:string; spins_per_user:number; enabled:boolean; starts_at:string; ends_at:string; season_state:string }>(
    "SELECT c.id::text,c.name,c.spins_per_user,c.enabled,c.starts_at,c.ends_at,s.state AS season_state FROM free_spin_campaigns c JOIN seasons s ON s.id=c.season_id WHERE c.id=$1::uuid AND c.season_id=$2::uuid FOR UPDATE",
    [campaignId, seasonId],
  );
  const row = campaign.rows[0];
  const now = Date.now();
  const startsAt = row?.starts_at ? new Date(row.starts_at).getTime() : Number.NaN;
  const endsAt = row?.ends_at ? new Date(row.ends_at).getTime() : Number.NaN;
  if (!row || !row.enabled || !["ACTIVE","ENDING"].includes(row.season_state) || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || now < startsAt || now >= endsAt) return 0;

  const users = await db.query<{ id:string }>(
    `SELECT u.id::text
       FROM users u
       JOIN user_state us ON us.user_id=u.id
      WHERE u.is_test=FALSE
        AND us.is_participant=TRUE
        AND us.is_subscribed=TRUE
      ORDER BY u.created_at ASC`,
  );

  let grantedUsers = 0;
  for (const user of users.rows) {
    const state = await db.query<{ bonus_free_spins:number }>(
      "SELECT bonus_free_spins FROM user_state WHERE user_id=$1::uuid FOR UPDATE",
      [user.id],
    );
    const amount = Math.max(0, Number(row.spins_per_user) || 0);
    const current = Math.max(0, Number(state.rows[0]?.bonus_free_spins ?? 0));
    if (!state.rows[0] || amount <= 0 || current + amount > 1000) continue;
    const claim = await db.query<{ amount:number }>(
      "INSERT INTO free_spin_campaign_claims(campaign_id,user_id,amount) VALUES($1::uuid,$2::uuid,$3) ON CONFLICT(campaign_id,user_id) DO NOTHING RETURNING amount",
      [campaignId, user.id, amount],
    );
    if (!claim.rows[0]) continue;
    await db.query(
      "UPDATE user_state SET bonus_free_spins=bonus_free_spins+$2,updated_at=now() WHERE user_id=$1::uuid",
      [user.id, amount],
    );
    grantedUsers += 1;
  }

  if (grantedUsers > 0) {
    await db.query(
      "INSERT INTO audit_logs(action,entity_type,entity_id,after_data) VALUES('GLOBAL_FREE_SPIN_CAMPAIGN_INITIAL_GRANT','free_spin_campaign',$1,$2::jsonb)",
      [campaignId, JSON.stringify({ seasonId, campaignName: row.name, spinsPerUser: row.spins_per_user, grantedUsers })],
    );
  }

  return grantedUsers;
}
