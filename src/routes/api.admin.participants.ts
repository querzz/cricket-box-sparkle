import { createFileRoute } from "@tanstack/react-router";
import { authenticateAdmin } from "@/server/auth/access";
import { getTelegramInitData } from "@/server/auth/telegram";
import { query } from "@/server/db";

export const Route = createFileRoute("/api/admin/participants")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const initData = getTelegramInitData(request);
          const search = (url.searchParams.get("search") ?? "").trim();
          const seasonId = (url.searchParams.get("seasonId") ?? "").trim();
          const allSeasons = url.searchParams.get("all") === "1";
          const userId = (url.searchParams.get("userId") ?? "").trim();
          const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
          if (!initData) return Response.json({ ok: false, code: "INIT_DATA_MISSING" }, { status: 400 });
          await authenticateAdmin(initData);
          if (userId) {
            if (!/^[0-9a-f-]{36}$/i.test(userId)) return Response.json({ ok: false, code: "INVALID_USER_ID" }, { status: 400 });
            const target = await query<{ id: string }>("SELECT id::text FROM users WHERE id=$1::uuid AND is_test=FALSE LIMIT 1", [userId]);
            if (!target.rows[0]) return Response.json({ ok: false, code: "USER_NOT_FOUND" }, { status: 404 });
            const [spinRows, dailyGiftRows, streakRows, ownerGiftRows, campaignRows, subscriptionRows, adminSpinRows, userStateRows] = await Promise.all([
              query<{ id: string; created_at: string; spin_type: string; kind: string; title: string; subtitle: string | null; amount: string; currency: string | null; payout_status: string; credited: number | null }>("SELECT s.id::text,s.created_at::text,s.type AS spin_type,p.kind,p.title,p.subtitle,p.amount::text,p.currency,COALESCE(py.status,'PENDING') AS payout_status,CASE WHEN p.kind='STARS' THEN COALESCE((sl.metadata->>'creditedAmount')::int,(sl.metadata->>'balanceDelta')::int,0) ELSE NULL END AS credited FROM spins s JOIN prizes p ON p.id=s.prize_id LEFT JOIN LATERAL (SELECT status FROM payouts WHERE spin_id=s.id ORDER BY created_at DESC LIMIT 1) py ON TRUE LEFT JOIN LATERAL (SELECT metadata FROM stars_ledger WHERE spin_id=s.id AND type='REWARD' ORDER BY created_at DESC LIMIT 1) sl ON TRUE WHERE s.user_id=$1::uuid AND s.status='COMPLETED' AND p.kind<>'EMPTY' ORDER BY s.created_at DESC LIMIT 100", [userId]),
              query<{ id: string; created_at: string; kind: string; title: string; amount: number }>("SELECT id::text,created_at::text,kind,title,amount FROM daily_gift_claims WHERE user_id=$1::uuid ORDER BY created_at DESC LIMIT 50", [userId]),
              query<{ id: string; created_at: string; reward_type: string; amount: number; day_index: number; cycle_no: number }>("SELECT id::text,created_at::text,reward_type,amount,day_index,cycle_no FROM season_streak_rewards WHERE user_id=$1::uuid ORDER BY created_at DESC LIMIT 50", [userId]),
              query<{ id: string; created_at: string; title: string; message: string | null; status: string; rewards: Array<{ type?: string; amount?: number; title?: string }> | null }>("SELECT id::text,COALESCE(sent_at,created_at)::text AS created_at,title,message,status,rewards FROM owner_gifts WHERE user_id=$1::uuid AND status<>'DRAFT' ORDER BY created_at DESC LIMIT 50", [userId]),
              query<{ id: string; created_at: string; name: string; amount: number }>("SELECT fc.id::text,fccl.created_at::text,fc.name,fccl.amount FROM free_spin_campaign_claims fccl JOIN free_spin_campaigns fc ON fc.id=fccl.campaign_id WHERE fccl.user_id=$1::uuid ORDER BY fccl.created_at DESC LIMIT 50", [userId]),
              query<{ id: string; created_at: string; title: string; amount: number }>("SELECT soc.id::text,soc.created_at::text,so.title,soc.amount FROM subscription_spin_offer_claims soc JOIN subscription_spin_offers so ON so.id=soc.offer_id WHERE soc.user_id=$1::uuid ORDER BY soc.created_at DESC LIMIT 50", [userId]),
              query<{ id: string; created_at: string; amount: number; reason: string | null }>("SELECT id::text,created_at::text,COALESCE((after_data->>'amount')::int,0) AS amount,after_data->>'reason' AS reason FROM audit_logs WHERE entity_type='user_state' AND entity_id=$1 AND action='ADMIN_FREE_SPINS_GRANTED' ORDER BY created_at DESC LIMIT 50", [userId]),
              query<{ bonus_free_spins: number; activity_bonus_spins_issued: number; activity_season_name: string | null; veteran_bonus_spins_issued: number; veteran_season_name: string | null }>("SELECT us.bonus_free_spins,us.activity_bonus_spins_issued,activity_season.name AS activity_season_name,us.veteran_bonus_spins_issued,veteran_season.name AS veteran_season_name FROM user_state us LEFT JOIN seasons activity_season ON activity_season.id=us.activity_bonus_season_id LEFT JOIN seasons veteran_season ON veteran_season.id=us.veteran_bonus_season_id WHERE us.user_id=$1::uuid LIMIT 1", [userId]),
            ]);
            const history = [
              ...spinRows.rows.map((r) => {
                const source = r.spin_type === "PAID" ? "Платная прокрутка" : r.spin_type === "ACTIVITY_BONUS" ? "За активность" : r.spin_type === "VETERAN_BONUS" ? "Бонус ветерана" : r.spin_type === "OWNER_GIFT" ? "Подарочная прокрутка" : "Ежедневная / бонусная прокрутка";
                const status = r.kind === "STARS" || r.payout_status === "PAID" ? "RECEIVED" : r.payout_status;
                const amount = Number(r.amount) || 0; const credited = Number(r.credited ?? 0);
                const amountText = r.kind === "STARS" ? "+" + credited + " ⭐" : r.kind === "FREE_SPIN" ? "+" + (amount || 1) + " Free Spin" : r.kind === "PREMIUM" ? (r.subtitle ?? String(amount) + " месяца") : r.kind === "MONEY" ? (r.amount + " " + (r.currency ?? "")).trim() : amount > 0 ? (r.amount + " " + (r.currency ?? "")).trim() : "";
                const note = r.kind === "STARS" ? (credited < amount ? "Зачислено " + credited + " из " + amount + " Stars." : "Зачислено на баланс: " + credited + " Stars.") : r.payout_status === "PAID" ? "Выдано пользователю." : r.payout_status === "REVIEW" ? "Администратор проверяет выдачу." : r.payout_status === "FAILED" ? "При выдаче возникла проблема." : r.payout_status === "CANCELLED" ? "Выдача отменена." : "Ожидает ручной выдачи администрацией.";
                return { id: "spin:" + r.id, source, title: r.title, subtitle: r.subtitle ?? undefined, amountText, createdAt: r.created_at, status, note };
              }),
              ...dailyGiftRows.rows.map((r) => ({ id: "daily:" + r.id, source: "Daily Gift", title: r.kind === "NOTHING" ? "Пустое открытие" : r.title, subtitle: r.kind === "NOTHING" ? "В этот раз без награды" : undefined, amountText: r.kind === "STARS" ? "+" + r.amount + " ⭐" : r.kind === "FREE_SPIN" ? "+" + r.amount + " Free Spin" : r.kind === "XP" ? "+" + r.amount + " XP" : "", createdAt: r.created_at, status: "RECEIVED", note: r.kind === "NOTHING" ? "Награда не выпала." : "Награда начислена." })),
              ...streakRows.rows.map((r) => ({ id: "streak:" + r.id, source: "Ежедневная серия", title: r.reward_type === "STARS" ? "Награда за серию" : r.reward_type === "FREE_SPIN" ? "Бонусная прокрутка за серию" : r.reward_type === "DAILY_GIFT_BOOST" ? "Буст Daily Gift" : "Буст следующей прокрутки", subtitle: "День " + r.day_index + " · цикл " + r.cycle_no, amountText: r.reward_type === "STARS" ? "+" + r.amount + " ⭐" : r.reward_type === "FREE_SPIN" ? "+" + r.amount + " Free Spin" : r.reward_type === "DAILY_GIFT_BOOST" ? "+" + r.amount + "% к Daily Gift" : r.amount > 0 ? "+" + r.amount + " буст" : "", createdAt: r.created_at, status: "RECEIVED", note: "Награда за ежедневную серию." })),
              ...ownerGiftRows.rows.map((r) => ({ id: "owner:" + r.id, source: "Личный подарок от владельца", title: r.title, subtitle: [r.message, ...(r.rewards ?? []).map((v) => v.type === "STARS" ? "+" + Number(v.amount ?? 0) + " Stars" : v.type === "FREE_SPIN" ? "+" + Number(v.amount ?? 0) + " Free Spin" : v.type === "XP" ? "+" + Number(v.amount ?? 0) + " XP" : v.title ?? "")].filter(Boolean).join(" · "), amountText: "", createdAt: r.created_at, status: r.status === "CLAIMED" ? "RECEIVED" : r.status, note: r.status === "CLAIMED" ? "Подарок получен." : r.status === "OPENED" ? "Открыт, но ещё не забран." : r.status === "CANCELLED" ? "Подарок отменён." : "Ожидает получения." })),
              ...campaignRows.rows.map((r) => ({ id: "campaign:" + r.id, source: "Бонусная кампания", title: r.name, amountText: "+" + r.amount + " Free Spin", createdAt: r.created_at, status: "RECEIVED", note: "Бонус начислен." })),
              ...subscriptionRows.rows.map((r) => ({ id: "subscription:" + r.id, source: "Бонус за подписку", title: r.title, amountText: "+" + r.amount + " Free Spin", createdAt: r.created_at, status: "RECEIVED", note: "Бонус за подписку начислен." })),
              ...adminSpinRows.rows.map((r) => ({ id: "admin-spin:" + r.id, source: "Выдано администратором", title: "Бонусные прокрутки", subtitle: r.reason ?? undefined, amountText: "+" + r.amount + " Free Spin", createdAt: r.created_at, status: "RECEIVED", note: "Бонус добавлен на баланс." })),
              ...(Number(userStateRows.rows[0]?.activity_bonus_spins_issued ?? 0) > 0 ? [{ id: "activity-earned:" + (userStateRows.rows[0]?.activity_season_name ?? "season"), source: "Активность канала", title: "Заработано за активность", subtitle: userStateRows.rows[0]?.activity_season_name ? "Сезон: " + userStateRows.rows[0].activity_season_name : undefined, amountText: "+" + Number(userStateRows.rows[0]?.activity_bonus_spins_issued ?? 0) + " Free Spin", createdAt: null, status: "RECEIVED", note: "Общее количество прокруток, начисленных за очки активности в этом сезоне." }] : []),
              ...(Number(userStateRows.rows[0]?.veteran_bonus_spins_issued ?? 0) > 0 ? [{ id: "veteran-earned:" + (userStateRows.rows[0]?.veteran_season_name ?? "season"), source: "Ветеранский бонус", title: "Прокрутки за прошлые сезоны", subtitle: userStateRows.rows[0]?.veteran_season_name ? "Сезон: " + userStateRows.rows[0].veteran_season_name : undefined, amountText: "+" + Number(userStateRows.rows[0]?.veteran_bonus_spins_issued ?? 0) + " Free Spin", createdAt: null, status: "RECEIVED", note: "Бонус, начисленный за участие в предыдущих сезонах." }] : []),
            ].sort((a,b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()).slice(0,200);
            return Response.json({ ok: true, rewards: history, total: history.length, bonusFreeSpins: Number(userStateRows.rows[0]?.bonus_free_spins ?? 0) });
          }
          const pattern = `%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
          const params: unknown[] = [pattern, search, seasonId || null, limit, allSeasons];
          const result = await query<{
            id: string; telegram_id: string; username: string | null; first_name: string; last_name: string | null;
            created_at: string; last_seen_at: string; is_premium: boolean; xp: number; level: number;
            spins: number; free_spins: number; paid_spins: number; rewards: number; stars_balance: number; last_activity: string | null; total_count: number;
          }>(
            `WITH current_season AS (
               SELECT CASE WHEN $5 THEN NULL ELSE COALESCE($3::uuid, (
                 SELECT id FROM seasons
                  WHERE state IN ('ACTIVE','ENDING','CLOSED','PAYOUT','ARCHIVED')
                  ORDER BY CASE
                    WHEN state='ACTIVE' THEN 0
                    WHEN state='ENDING' THEN 1
                    WHEN state='PAYOUT' THEN 2
                    WHEN state='CLOSED' THEN 3
                    WHEN state='ARCHIVED' THEN 4
                    ELSE 5
                  END, created_at DESC
                  LIMIT 1
               )) END AS id
             ),
             spin_stats AS (
               SELECT user_id,
                      COUNT(*) FILTER (WHERE status='COMPLETED')::int AS spins,
                      COUNT(*) FILTER (WHERE status='COMPLETED' AND type='FREE')::int AS free_spins,
                      COUNT(*) FILTER (WHERE status='COMPLETED' AND type='PAID')::int AS paid_spins,
                      MAX(created_at) AS last_activity
                 FROM spins
                WHERE $5 OR season_id = (SELECT id FROM current_season)
                GROUP BY user_id
             ),
             reward_stats AS (
               SELECT s.user_id,
                      COUNT(*) FILTER (WHERE s.status='COMPLETED' AND p.kind<>'EMPTY')::int AS rewards,
                      COALESCE(SUM(sl.amount) FILTER (WHERE sl.type='REWARD'),0)::int AS stars
                 FROM spins s
                 JOIN prizes p ON p.id=s.prize_id
                 LEFT JOIN stars_ledger sl ON sl.spin_id=s.id AND sl.type='REWARD'
                WHERE ($5 OR s.season_id=(SELECT id FROM current_season))
                GROUP BY s.user_id
                          )
             SELECT u.id::text, u.telegram_id::text, u.username, u.first_name, u.last_name,
                    u.created_at::text, u.last_seen_at::text, u.is_premium, u.xp, u.level,
                    COALESCE(ss.spins,0)::int AS spins, COALESCE(ss.free_spins,0)::int AS free_spins,
                    COALESCE(ss.paid_spins,0)::int AS paid_spins, COALESCE(rs.rewards,0)::int AS rewards,
                    COALESCE(us.stars_balance,0)::int AS stars_balance, ss.last_activity::text,
                    COUNT(*) OVER()::int AS total_count
               FROM users u
               LEFT JOIN user_state us ON us.user_id=u.id
               LEFT JOIN spin_stats ss ON ss.user_id=u.id
               LEFT JOIN reward_stats rs ON rs.user_id=u.id
              WHERE u.is_test=FALSE
                AND COALESCE(us.is_participant,TRUE)=TRUE
                AND ($2='' OR u.telegram_id::text ILIKE $1 OR COALESCE(u.username,'') ILIKE $1 OR u.first_name ILIKE $1 OR COALESCE(u.last_name,'') ILIKE $1)
              ORDER BY COALESCE(ss.last_activity, u.last_seen_at) DESC
              LIMIT $4`,
            params,
          );

          return Response.json({
            ok: true,
            seasonId: seasonId || null,
            total: Number(result.rows[0]?.total_count ?? 0),
            participants: result.rows.map((row) => ({
              id: row.id,
              telegramId: row.telegram_id,
              username: row.username ? `@${row.username.replace(/^@/, "")}` : "—",
              name: [row.first_name, row.last_name].filter(Boolean).join(" "),
              joined: row.created_at,
              lastSeen: row.last_seen_at,
              spins: row.spins,
              freeSpins: row.free_spins,
              paidSpins: row.paid_spins,
              stars: Math.max(0, Number(row.stars_balance) || 0),
              rewards: row.rewards,
              referrals: 0,
              status: row.spins > 0 ? "Активен" as const : "Неактивен" as const,
              isPremium: row.is_premium,
              xp: row.xp,
              level: row.level,
            })),
          });
        } catch (error) {
          console.error("Participants API failed:", error instanceof Error ? error.message : error);
          return Response.json({ ok: false, code: "PARTICIPANTS_FAILED" }, { status: 500 });
        }
      },
    },
  },
});
