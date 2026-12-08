import { createFileRoute } from "@tanstack/react-router";

import { validateTelegramInitData } from "@/server/auth/telegram";
import { requireBotToken, isProductionApp } from "@/server/config";
import { query, withTransaction } from "@/server/db";
import { appendStarsLedger } from "@/server/stars-ledger";
import { getLevelInfo } from "@/lib/levels";
import { getTelegramChannelMembership } from "@/server/telegram-channel";
import { grantActiveFreeSpinCampaigns } from "@/server/free-spin-campaigns";
import { getCurrentSeasonDay, summarizeCheckins } from "@/server/daily-streak";
import { prepareSeasonStreakRollovers } from "@/server/season-rollover";
import { getVeteranTier, grantVeteranBonusIfDue } from "@/server/veteran";

const MAX_STARS = 500;
const MAX_BONUS_SPINS = 1000;
const ACTIVITY_POINTS_PER_SPIN = 10;
const MAX_ACTIVITY_BONUS_SPINS = 20;
const GIFT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

type UserRow = {
  id: string;
  telegram_id: string;
  username: string | null;
  first_name: string;
  last_name: string | null;
  is_premium: boolean;
  veteran_tier_override: "ROOKIE" | "VETERAN" | "ELITE" | null;
  xp: number;
  level: number;
};

type SeasonRow = {
  id: string;
  code: string;
  name: string;
  state: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDING" | "CLOSED" | "PAYOUT" | "ARCHIVED";
  starts_at: string | null;
  ends_at: string | null;
  closed_at: string | null;
  is_paused: boolean;
  paused_at: string | null;
  paid_spin_price: number;
  paid_spin_enabled: boolean;
  daily_free_spin: boolean;
};

const STREAK_DAY_STARS = [0,1,1,1,2,2,3] as const;

function getStreakCycleInfo(days:number[], currentDay:number) {
  const sorted=[...new Set(days)].filter((day)=>Number.isInteger(day)&&day>=1).sort((a,b)=>a-b);
  let cycleNo=1; let currentCycle=1;
  for(let i=0;i<sorted.length;i++){
    if(i>0 && sorted[i]!==sorted[i-1]+1) cycleNo++;
    if(sorted[i]===currentDay) currentCycle=cycleNo;
  }
  const anchor=currentDay>0&&sorted.includes(currentDay)?currentDay:currentDay-1;
  const set=new Set(sorted); let currentStreak=0;
  for(let day=anchor;day>0&&set.has(day);day--) currentStreak++;
  return {currentStreak,cycleNo:currentCycle||cycleNo};
}

function displaySeasonTitle(code: string, name: string) {
  const cleanCode = code.trim();
  const match = cleanCode.match(/^(?:CB|C)(\d+)(?:[-_].*)?$/i);
  if (match) return `CRICKET BOX #${match[1]!.padStart(3, "0")}`;
  const cleanName = name.trim();
  const namedMatch = cleanName.match(/^CRICKET\s+BOX\s*#?(\d+)(?:[-_].*)?$/i);
  if (namedMatch) return `CRICKET BOX #${namedMatch[1]!.padStart(3, "0")}`;
  return cleanName || "CRICKET BOX";
}

export const Route = createFileRoute("/api/session")({
  server: { handlers: {
    GET: async ({ request }) => {
      try {
        const initData = (new URL(request.url).searchParams.get("initData") ?? "").trim();
        if (!initData) return Response.json({ ok: false, code: "INIT_DATA_MISSING" }, { status: 400 });
        const validated = await validateTelegramInitData(initData, requireBotToken());
        const tgUser = validated.user;
        if (!tgUser?.id || !tgUser.first_name) return Response.json({ ok: false, code: "TELEGRAM_USER_MISSING" }, { status: 400 });

        const membership = await getTelegramChannelMembership(tgUser.id);
        const userResult = await query<UserRow>(
          `INSERT INTO users (telegram_id, username, first_name, last_name, language_code, is_premium, last_seen_at)
           VALUES ($1,$2,$3,$4,$5,$6,now())
           ON CONFLICT (telegram_id) DO UPDATE SET username=EXCLUDED.username,first_name=EXCLUDED.first_name,last_name=EXCLUDED.last_name,language_code=EXCLUDED.language_code,is_premium=EXCLUDED.is_premium,last_seen_at=now()
           RETURNING id::text,telegram_id::text,username,first_name,last_name,is_premium,veteran_tier_override,xp,level`,
          [tgUser.id, tgUser.username ?? null, tgUser.first_name, tgUser.last_name ?? null, tgUser.language_code ?? null, Boolean(tgUser.is_premium)],
        );
        const user = userResult.rows[0];
        if (!user) throw new Error("USER_NOT_FOUND");

        // Use Telegram's Mini App photo URL directly when available. This avoids several
        // sequential Bot API/file-download calls that could make the first screen appear stuck.
        const avatarUrl = typeof tgUser.photo_url === "string" && tgUser.photo_url.trim() ? tgUser.photo_url.trim() : undefined;
        const levelInfo = getLevelInfo(Number(user.xp ?? 0));

        await query(`INSERT INTO user_state (user_id, stars_balance, is_subscribed, is_participant, bonus_free_spins) VALUES ($1::uuid,0,TRUE,TRUE,0) ON CONFLICT (user_id) DO NOTHING`, [user.id]);
        const stateResult = await query<{ stars_balance:number; is_subscribed:boolean; is_participant:boolean; daily_gift_claimed_at:string|null; bonus_free_spins:number; activity_bonus_season_id:string|null; activity_bonus_spins_issued:number }>(
          `SELECT stars_balance,is_subscribed,is_participant,daily_gift_claimed_at::text,bonus_free_spins,activity_bonus_season_id::text,activity_bonus_spins_issued FROM user_state WHERE user_id=$1::uuid`, [user.id],
        );
        const storedState = stateResult.rows[0] ?? { stars_balance:0,is_subscribed:!isProductionApp(),is_participant:true,daily_gift_claimed_at:null,bonus_free_spins:0,activity_bonus_season_id:null,activity_bonus_spins_issued:0 };
        const isSubscribed = membership ?? storedState.is_subscribed;
        if (membership !== null && membership !== storedState.is_subscribed) await query(`UPDATE user_state SET is_subscribed=$2,updated_at=now() WHERE user_id=$1::uuid`, [user.id, membership]);

        const seasonResult = await query<SeasonRow>(
          `SELECT id::text,code,name,state,starts_at::text,ends_at::text,closed_at::text,is_paused,paused_at::text,paid_spin_price,paid_spin_enabled,daily_free_spin
             FROM seasons ORDER BY CASE WHEN state='ACTIVE' THEN 0 WHEN state='ENDING' THEN 1 ELSE 2 END, created_at DESC LIMIT 1`,
        );
        const season = seasonResult.rows[0];
        if (!season) return Response.json({ ok:false, code:"NO_SEASON" }, { status:409 });

        const veteranHistoryResult = await query<{ seasons:string }>(
          `SELECT COUNT(DISTINCT season_id)::text AS seasons
             FROM spins
            WHERE user_id=$1::uuid
              AND status='COMPLETED'
              AND season_id<>$2::uuid`,
          [user.id, season.id],
        );
        const completedVeteranSeasons = Number(veteranHistoryResult.rows[0]?.seasons ?? 0);
        const veteranTier = user.veteran_tier_override ?? getVeteranTier(completedVeteranSeasons);

        const liveSeason = season.state === "ACTIVE" || season.state === "ENDING";
        const closedSeason = ["CLOSED","PAYOUT","ARCHIVED"].includes(season.state);
        const effectiveEnd = closedSeason && season.closed_at ? season.closed_at : season.ends_at;

        const activityResult = await query<{ points:string; reactions:string; comments:string; comments_today:string; joins:string; active_days:string }>(
          `SELECT COALESCE(SUM(activity_points),0)::text AS points,
                  COUNT(*) FILTER (WHERE event_type='REACTION')::text AS reactions,
                  COUNT(*) FILTER (WHERE event_type='COMMENT')::text AS comments,
                  COUNT(*) FILTER (WHERE event_type='COMMENT' AND occurred_at>=date_trunc('day',now()))::text AS comments_today,
                  COUNT(*) FILTER (WHERE event_type='JOIN')::text AS joins,
                  COUNT(DISTINCT occurred_at::date)::text AS active_days
             FROM channel_activity
            WHERE telegram_user_id=$1
              AND ($2::timestamptz IS NULL OR occurred_at >= $2::timestamptz)
              AND ($3::timestamptz IS NULL OR occurred_at <= $3::timestamptz)`,
          [tgUser.id, season.starts_at, effectiveEnd],
        );
        const activitySetting = await query<{ value: unknown }>("SELECT value FROM app_settings WHERE key='channel_activity' LIMIT 1");
        const activityEnabled = (activitySetting.rows[0]?.value as { enabled?: unknown } | undefined)?.enabled !== false;
        const activityPoints = Math.max(0, Number(activityResult.rows[0]?.points ?? 0));
        const targetActivityBonusSpins = Math.min(MAX_ACTIVITY_BONUS_SPINS, Math.floor(activityPoints / ACTIVITY_POINTS_PER_SPIN));

        // Bonus issuance is a write performed from a GET. Serialize it by locking the
        // user's state row and re-reading the counters inside the same transaction so two
        // concurrent session refreshes cannot grant the same activity bonus twice.
        const activityState = await withTransaction(async client => {
          await client.query(`INSERT INTO user_state (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`, [user.id]);
          const locked = await client.query<{ is_subscribed:boolean; is_participant:boolean; stars_balance:number; bonus_free_spins:number; activity_bonus_season_id:string|null; activity_bonus_spins_issued:number }>(
            `SELECT is_subscribed,is_participant,stars_balance,bonus_free_spins,activity_bonus_season_id::text,activity_bonus_spins_issued FROM user_state WHERE user_id=$1::uuid FOR UPDATE`,
            [user.id],
          );
          const current = locked.rows[0];
          if (!current) throw new Error("USER_STATE_NOT_FOUND");
          const streakRolloverCount = liveSeason ? await prepareSeasonStreakRollovers(client, user.id, season.id) : 0;

          let activityIssued = Number(current.activity_bonus_spins_issued ?? 0);
          let bonusFreeSpins = Math.max(0, Number(current.bonus_free_spins ?? 0));
          if (current.activity_bonus_season_id !== season.id) {
            activityIssued = 0;
            await client.query(`UPDATE user_state SET activity_bonus_season_id=$2::uuid,activity_bonus_spins_issued=0,updated_at=now() WHERE user_id=$1::uuid`, [user.id, season.id]);
          }

          if (liveSeason && !season.is_paused && isSubscribed && current.is_participant) {
            const streakDay = getCurrentSeasonDay(season.starts_at, effectiveEnd);
            if (streakDay > 0) {
              const insertedCheckin = await client.query<{id:string}>(
                "INSERT INTO season_daily_checkins (season_id,user_id,day_index) VALUES ($1::uuid,$2::uuid,$3) ON CONFLICT (season_id,user_id,day_index) DO NOTHING RETURNING id::text",
                [season.id,user.id,streakDay],
              );
              const checkins = await client.query<{day_index:number}>(
                "SELECT day_index FROM season_daily_checkins WHERE season_id=$1::uuid AND user_id=$2::uuid ORDER BY day_index ASC",
                [season.id,user.id],
              );
              const info = getStreakCycleInfo(checkins.rows.map((row)=>Number(row.day_index)),streakDay);
              if (insertedCheckin.rows[0] && info.currentStreak>=1 && info.currentStreak<=6) {
                const rewardAmount = STREAK_DAY_STARS[info.currentStreak] ?? 0;
                if (rewardAmount > 0) {
                  const rewardRow = await client.query<{id:string}>(
                    "INSERT INTO season_streak_rewards(season_id,user_id,cycle_no,day_index,reward_type,amount,metadata) VALUES($1::uuid,$2::uuid,$3,$4,'STARS',$5,$6::jsonb) ON CONFLICT(season_id,user_id,cycle_no,day_index) DO NOTHING RETURNING id::text",
                    [season.id,user.id,info.cycleNo,info.currentStreak,rewardAmount,JSON.stringify({source:"DAILY_STREAK"})],
                  );
                  if (rewardRow.rows[0]) {
                    const room = Math.max(0,500-Number(current.stars_balance??0));
                    const credited = Math.min(rewardAmount,room);
                    await appendStarsLedger(client,{userId:user.id,type:"REWARD",amount:rewardAmount,balanceDelta:credited,seasonId:season.id,referenceId:rewardRow.rows[0].id,idempotencyKey:"streak-stars:"+rewardRow.rows[0].id,metadata:{source:"DAILY_STREAK",dayIndex:info.currentStreak,cycleNo:info.cycleNo,requestedAmount:rewardAmount,creditedAmount:credited,overflowAmount:rewardAmount-credited}});
                    if (rewardAmount>credited) await appendStarsLedger(client,{userId:user.id,type:"CAPPED_OVERFLOW_BURNED",amount:-(rewardAmount-credited),balanceDelta:0,seasonId:season.id,referenceId:rewardRow.rows[0].id,idempotencyKey:"streak-stars-overflow:"+rewardRow.rows[0].id,metadata:{source:"DAILY_STREAK",dayIndex:info.currentStreak,cycleNo:info.cycleNo,requestedAmount:rewardAmount,creditedAmount:credited,overflowAmount:rewardAmount-credited}});
                  }
                }
              }
            }
          }

          if (liveSeason && !season.is_paused && isSubscribed && current.is_participant) {
            // Grant the veteran bonus on season entry so the rank perk is visible immediately.
            const veteranBonus = await grantVeteranBonusIfDue(client, user.id, season.id);
            bonusFreeSpins += Number(veteranBonus.granted ?? 0);

            // Global LiveOps free-spin campaigns are independent from channel-activity accrual.
            // They must still grant even when the operator pauses Channel Activity.
            const campaignGranted = await grantActiveFreeSpinCampaigns(client, user.id, season.id, current.is_participant, isSubscribed);
            bonusFreeSpins += campaignGranted;

            if (activityEnabled) {
              const pendingActivityBonuses = Math.max(0, targetActivityBonusSpins - activityIssued);
              const grant = Math.min(pendingActivityBonuses, Math.max(0, MAX_BONUS_SPINS - bonusFreeSpins));
              if (grant > 0) {
                await client.query(`UPDATE user_state SET bonus_free_spins=LEAST($2,bonus_free_spins+$3),activity_bonus_spins_issued=LEAST($4,activity_bonus_spins_issued+$3),updated_at=now() WHERE user_id=$1::uuid`, [user.id, MAX_BONUS_SPINS, grant, MAX_ACTIVITY_BONUS_SPINS]);
                bonusFreeSpins += grant;
                activityIssued += grant;
              }
            }
          }

          if (membership !== null && membership !== current.is_subscribed) {
            await client.query(`UPDATE user_state SET is_subscribed=$2,updated_at=now() WHERE user_id=$1::uuid`, [user.id, membership]);
          }
          const balance = await client.query<{stars_balance:number}>(`SELECT stars_balance FROM user_state WHERE user_id=$1::uuid`, [user.id]);
          return { isSubscribed: membership ?? current.is_subscribed, isParticipant: current.is_participant, bonusFreeSpins, activityIssued, streakRolloverCount, dailyGiftClaimedAt: storedState.daily_gift_claimed_at, starsBalance: Number(balance.rows[0]?.stars_balance ?? 0) };
        });

        const isParticipant = activityState.isParticipant;
        const activityIssued = activityState.activityIssued;
        let bonusFreeSpins = activityState.bonusFreeSpins;

        const streakDaysResult = await query<{day_index:number}>(
          "SELECT day_index FROM season_daily_checkins WHERE season_id=$1::uuid AND user_id=$2::uuid ORDER BY day_index ASC",
          [season.id,user.id],
        );
        const streakDays = streakDaysResult.rows.map((row)=>Number(row.day_index));
        const streakTotalDays = 7;
        const streakCurrentDay = Math.min(7, Math.max(0, getCurrentSeasonDay(season.starts_at,effectiveEnd)));
        const streakInfo = getStreakCycleInfo(streakDays,streakCurrentDay);
        const currentDay7Claimed = liveSeason && streakInfo.currentStreak >= 7
          ? Boolean((await query<{exists:boolean}>(
              "SELECT EXISTS(SELECT 1 FROM season_streak_rewards WHERE season_id=$1::uuid AND user_id=$2::uuid AND cycle_no=$3 AND day_index=7) AS exists",
              [season.id,user.id,streakInfo.cycleNo],
            )).rows[0]?.exists)
          : false;
        const day7CarryoverCount = activityState.streakRolloverCount;
        const dailyStreak = {
          ...summarizeCheckins(streakDays,streakTotalDays,streakCurrentDay,10),
          cycleNo: streakInfo.cycleNo,
          dayRewards: [1,1,1,2,2,3],
          day7Choices: [
            {type:"STARS",title:"+5 Stars",amount:5},
            {type:"FREE_SPIN",title:"+1 бонусная попытка",amount:1},
            {type:"DAILY_GIFT_BOOST",title:"+20% к шансу Daily Gift",amount:20},
            {type:"NEXT_SPIN_BOOST",title:"Буст на следующую прокрутку",amount:1},
          ],
          day7ChoiceAvailable: liveSeason && (day7CarryoverCount > 0 || (streakInfo.currentStreak >= 7 && !currentDay7Claimed)),
          day7ChoiceRollover: day7CarryoverCount > 0,
          day7CarryoverCount,
          closed: closedSeason,
          stoppedReason: closedSeason ? "Сезон завершён — серия остановлена." : undefined,
        };

        const activitySpinUsage = await query<{ used:string }>(
          `SELECT COUNT(*)::text AS used FROM spins WHERE user_id=$1::uuid AND season_id=$2::uuid AND type='ACTIVITY_BONUS' AND status='COMPLETED'`,
          [user.id, season.id],
        );
        const activityUsed = Number(activitySpinUsage.rows[0]?.used ?? 0);

        const prizeResult = await query<{id:string;kind:string;title:string;subtitle:string|null;amount:string;quantity_remaining:number;quantity_total:number;metadata:Record<string,unknown>|null;image_url:string|null}>(
          `SELECT id::text,kind,title,subtitle,amount::text,quantity_remaining,quantity_total,metadata,image_url FROM prizes WHERE season_id=$1::uuid AND is_active=TRUE ORDER BY created_at ASC`, [season.id]);
        const spinStats = await query<{total:string}>(`SELECT COUNT(*)::text AS total FROM spins WHERE user_id=$1::uuid AND season_id=$2::uuid AND status='COMPLETED'`, [user.id,season.id]);
        const freeToday = await query<{exists:boolean}>(
          `SELECT EXISTS(SELECT 1 FROM spins WHERE user_id=$1::uuid AND season_id=$2::uuid AND type='FREE' AND status='COMPLETED' AND created_at>=date_trunc('day',now())) AS exists`, [user.id,season.id]);
        const live = season.state === "ACTIVE" || season.state === "ENDING";
        const dailyAvailable = season.daily_free_spin && live && isSubscribed && isParticipant && !freeToday.rows[0]?.exists ? 1 : 0;
        bonusFreeSpins = live && isSubscribed && isParticipant ? Math.max(0, bonusFreeSpins) : 0;
        const freeSpins = dailyAvailable + bonusFreeSpins;

        const rewardResult = await query<{id:string;kind:string;title:string;subtitle:string|null;amount:string;status:string;created_at:string;credited:number|null}>(
          `SELECT s.id::text,p.kind,p.title,p.subtitle,p.amount::text,
             CASE WHEN p.kind='STARS' THEN 'PAID' ELSE COALESCE(py.status,'PENDING') END AS status,
             s.created_at::text,
             CASE WHEN p.kind='STARS' THEN COALESCE((sl.metadata->>'creditedAmount')::int,(sl.metadata->>'balanceDelta')::int,0) ELSE NULL END AS credited
             FROM spins s JOIN prizes p ON p.id=s.prize_id
             LEFT JOIN LATERAL (SELECT status FROM payouts WHERE spin_id=s.id ORDER BY created_at DESC LIMIT 1) py ON TRUE
             LEFT JOIN LATERAL (SELECT metadata FROM stars_ledger WHERE spin_id=s.id AND type='REWARD' ORDER BY created_at DESC LIMIT 1) sl ON TRUE
            WHERE s.user_id=$1::uuid AND s.status='COMPLETED' AND p.kind<>'EMPTY'
            ORDER BY s.created_at DESC LIMIT 60`, [user.id]);
                const ownerGiftResult = await query<{id:string;title:string;message:string|null;reward_type:string;amount:number;created_at:string}>(
          `SELECT og.id::text,og.title,og.message,COALESCE(og.rewards->0->>'type','NOTE') AS reward_type,COALESCE((og.rewards->0->>'amount')::int,0) AS amount,og.created_at::text
             FROM owner_gifts og
            WHERE og.user_id=$1::uuid AND og.status IN ('SENT','OPENED')
            ORDER BY og.created_at DESC LIMIT 1`, [user.id]);
        const giftHistory = await query<{id:string;kind:string;title:string;amount:number;created_at:string}>(`SELECT id::text,kind,title,amount,created_at::text FROM daily_gift_claims WHERE user_id=$1::uuid ORDER BY created_at DESC LIMIT 30`, [user.id]);
        const rewards = [
          ...rewardResult.rows.map((r)=>({ id:`${r.id}_reward`,kind:r.kind==="FREE_SPIN"?"FREE_SPIN":r.kind,title:r.title,subtitle:r.subtitle??undefined,amount:Number(r.amount)||undefined,wonAt:r.created_at,status:r.kind==="STARS"||r.status==="PAID"?"RECEIVED":"PENDING",payoutNote:r.kind==="STARS"?(Number(r.credited??0)<Number(r.amount??0)?`Зачислено ${Number(r.credited??0)} ⭐ из ${Number(r.amount??0)} ⭐.`:`+${Number(r.credited??0)} ⭐ зачислено на баланс.`):r.status==="PAID"?"Выдано.":"Ожидает выдачи администратором.",creditedAmount:r.kind==="STARS"?Number(r.credited??0):undefined,uncreditedAmount:r.kind==="STARS"?Math.max(0,Number(r.amount??0)-Number(r.credited??0)):undefined })),
          ...giftHistory.rows.map((g)=>({ id:`${g.id}_gift`,kind:g.kind,title:g.title,amount:Number(g.amount)||undefined,wonAt:g.created_at,status:"RECEIVED" as const,payoutNote:g.kind==="XP"?`+${g.amount} XP`:g.kind==="FREE_SPIN"?`+${g.amount} бесплатная прокрутка`:g.kind==="NOTHING"?"Без награды.":`+${g.amount} Stars` })),
        ].sort((a,b)=>new Date(b.wonAt).getTime()-new Date(a.wonAt).getTime()).slice(0,60);
        const leaderboardResult = await query<{rank:number;user_id:string;username:string|null;spins_count:number;wins_count:number;stars_won:string;level:number}>(
          `SELECT sl.rank,sl.user_id::text,u.username,sl.spins_count,sl.wins_count,sl.stars_won::text,u.level FROM season_leaderboard sl JOIN users u ON u.id=sl.user_id WHERE sl.season_id=$1::uuid AND (sl.rank<=10 OR sl.user_id=$2::uuid) ORDER BY sl.rank ASC`, [season.id,user.id]);
        const withdrawalResult = await query<{id:string;amount:string;status:string;created_at:string}>(`SELECT id::text,amount::text,status,created_at::text FROM payouts WHERE user_id=$1::uuid AND prize_id IS NULL AND note='WITHDRAWAL_REQUEST' ORDER BY created_at DESC LIMIT 20`, [user.id]);
        const claimedAt = activityState.dailyGiftClaimedAt ? new Date(activityState.dailyGiftClaimedAt) : null;
        const giftedRecently = Boolean(claimedAt && Number.isFinite(claimedAt.getTime()) && Date.now()-claimedAt.getTime()<GIFT_COOLDOWN_MS);
        const nextGift = giftedRecently && claimedAt ? new Date(claimedAt.getTime()+GIFT_COOLDOWN_MS) : new Date();
        const activityPercent = activityPoints >= MAX_ACTIVITY_BONUS_SPINS * ACTIVITY_POINTS_PER_SPIN ? 100 : Math.round(((activityPoints % ACTIVITY_POINTS_PER_SPIN) / ACTIVITY_POINTS_PER_SPIN) * 100);
        const activityPointsToNext = activityPoints >= MAX_ACTIVITY_BONUS_SPINS * ACTIVITY_POINTS_PER_SPIN ? 0 : ACTIVITY_POINTS_PER_SPIN - (activityPoints % ACTIVITY_POINTS_PER_SPIN);
        const currentActivityRemaining = Math.min(MAX_ACTIVITY_BONUS_SPINS, Math.max(0, activityIssued - activityUsed));

        return Response.json({ ok:true, snapshot:{
          user:{id:user.id,veteranTier,username:user.username?`@${user.username.replace(/^@/,"")}`:"@username",avatarUrl,isParticipant,isSubscribed,xp:Number(user.xp??0),level:levelInfo.level,levelTitle:levelInfo.title,levelProgress:levelInfo.progressPercent,nextLevelXp:levelInfo.nextLevelXp,levelBenefit:levelInfo.benefit},
          season:{id:season.id,code:season.code,title:displaySeasonTitle(season.code,season.name),state:season.state,startsAt:season.starts_at??new Date().toISOString(),endsAt:(closedSeason&&season.closed_at?season.closed_at:season.ends_at)??new Date(Date.now()+14*86400000).toISOString(),isPaused:Boolean(season.is_paused),pausedAt:season.paused_at??undefined,paidSpinPrice:season.paid_spin_enabled?season.paid_spin_price:null},
          stars:{amount:Math.max(0,Math.min(MAX_STARS,activityState.starsBalance)),max:MAX_STARS},
          spin:{freeSpins,bonusFreeSpins,freeSpinDate:freeToday.rows[0]?.exists?new Date().toISOString():undefined,paidSpinPrice:season.paid_spin_enabled?season.paid_spin_price:null,totalSpins:Number(spinStats.rows[0]?.total??0)},
          gift:{state:giftedRecently?"COOLDOWN":live&&!season.is_paused&&isSubscribed&&isParticipant?"AVAILABLE":"LOCKED",availableAt:nextGift.toISOString()},
          streak:{...dailyStreak,visitedDayIndexes:streakDays},
          ownerGift: ownerGiftResult.rows[0] ? {id:ownerGiftResult.rows[0].id,title:ownerGiftResult.rows[0].title,message:ownerGiftResult.rows[0].message??undefined,rewardType:ownerGiftResult.rows[0].reward_type as "STARS"|"FREE_SPIN"|"XP"|"NOTE",amount:Number(ownerGiftResult.rows[0].amount??0),createdAt:ownerGiftResult.rows[0].created_at} : null,
          activity:{enabled:activityEnabled,points:activityPoints,pointsPerBonus:ACTIVITY_POINTS_PER_SPIN,pointsToNext:activityPointsToNext,progressPercent:activityPercent,reactions:Number(activityResult.rows[0]?.reactions??0),comments:Number(activityResult.rows[0]?.comments??0),commentsToday:Number(activityResult.rows[0]?.comments_today??0),joins:Number(activityResult.rows[0]?.joins??0),activeDays:Number(activityResult.rows[0]?.active_days??0),bonusSpinsGranted:Math.min(MAX_ACTIVITY_BONUS_SPINS,activityIssued),bonusSpinsRemaining:currentActivityRemaining,maxBonusSpins:MAX_ACTIVITY_BONUS_SPINS},
          prizes:prizeResult.rows.map((p)=>({id:p.id,kind:p.kind==="FREE_SPIN"?"FREE_SPIN":p.kind,title:p.title,subtitle:p.subtitle??undefined,remaining:p.quantity_remaining,total:p.quantity_total,weight:Number(p.metadata?.weight??1),active:true,imageUrl:p.image_url??undefined})),
          rewards,
          leaderboard:leaderboardResult.rows.map((r)=>({rank:r.rank,userId:r.user_id,username:r.username?`@${r.username.replace(/^@/,"")}`:"@username",spins:r.spins_count,wins:r.wins_count,starsWon:Number(r.stars_won??0),level:Number(r.level??1),isCurrentUser:r.user_id===user.id})),
          withdrawals:withdrawalResult.rows.map((w)=>({id:w.id,rewardTitle:"Telegram Stars",amount:Number(w.amount)||0,requestedAt:w.created_at,status:w.status==="PAID"?"PAID":["FAILED","CANCELLED"].includes(w.status)?"REJECTED":"PENDING"})),
          withdrawalMinimum:50,
          dev:{simulateNetworkError:false},
        }});
      } catch(error) {
        console.error("Session API failed:",error instanceof Error?error.message:error);
        return Response.json({ ok:false, code:"SESSION_FAILED" }, { status:500 });
      }
    },
  }},
});