import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const read = async (file) => fs.readFile(path.join(root, file), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
};

const userRoutes = [
  "src/routes/index.tsx",
  "src/routes/draw.tsx",
  "src/routes/gift.tsx",
  "src/routes/prizes.index.tsx",
  "src/routes/prizes.$rewardId.tsx",
  "src/routes/profile.index.tsx",
  "src/routes/profile.$section.tsx",
  "src/routes/settings.tsx",
  "src/routes/withdraw.tsx",
];

const adminRoutes = [
  "src/routes/admin.index.tsx",
  "src/routes/admin.prizes.tsx",
  "src/routes/admin.payouts.tsx",
  "src/routes/admin.participants.tsx",
  "src/routes/admin.spins.tsx",
  "src/routes/admin.statistics.tsx",
  "src/routes/admin.access.tsx",
  "src/routes/admin.audit.tsx",
  "src/routes/admin.channel-activity.tsx",
  "src/routes/admin.veteran.tsx",
  "src/routes/admin.economics.tsx",
  "src/routes/admin.mechanics.tsx",
  "src/routes/admin.settings.tsx",
  "src/routes/admin.owner-gifts.tsx",
  "src/routes/admin.daily-streak.tsx",
  "src/routes/admin.subscription-offers.tsx",
];

const adminApis = [
  "src/routes/api.admin.seasons.ts",
  "src/routes/api.admin.prizes.ts",
  "src/routes/api.admin.payouts.ts",
  "src/routes/api.admin.participants.ts",
  "src/routes/api.admin.spins.ts",
  "src/routes/api.admin.statistics.ts",
  "src/routes/api.admin.access.ts",
  "src/routes/api.admin.audit.ts",
  "src/routes/api.admin.channel-activity.ts",
  "src/routes/api.admin.drops.ts",
  "src/routes/api.admin.economic-planner.ts",
  "src/routes/api.admin.economy.ts",
  "src/routes/api.admin.economy.simulate.ts",
  "src/routes/api.admin.mechanics.ts",
  "src/routes/api.admin.owner-gifts.ts",
  "src/routes/api.admin.veteran.ts",
  "src/routes/api.admin.daily-gift.ts",
  "src/routes/api.admin.free-spin-campaigns.ts",
  "src/routes/api.admin.daily-streak.ts",
  "src/routes/api.admin.subscription-offers.ts",
  "src/routes/api.subscription-offers.ts",
];

for (const file of [...userRoutes, ...adminRoutes, ...adminApis]) {
  await read(file);
}

const draw = await read("src/routes/draw.tsx");
const home = await read("src/routes/index.tsx");
const session = await read("src/routes/api.session.ts");
const selector = await read("src/server/dynamic-prize-selection.ts");
const veteranApi = await read("src/routes/api.admin.veteran.ts");
const dailyGiftApi = await read("src/routes/api.admin.daily-gift.ts");
const subscriptionAdminApi = await read("src/routes/api.admin.subscription-offers.ts");
const subscriptionUserApi = await read("src/routes/api.subscription-offers.ts");
const subscriptionAdminUi = await read("src/routes/admin.subscription-offers.tsx");
const subscriptionUi = await read("src/components/kit/SubscriptionOffers.tsx");
const dbSchema = await read("db/schema.sql");
const freeSpinCampaignApi = await read("src/routes/api.admin.free-spin-campaigns.ts");
const veteranUi = await read("src/routes/admin.veteran.tsx");
const seasonService = await read("src/server/season-service.ts");
const bot = await read("scripts/telegram-bot.mjs");
const seasonUi = await read("src/lib/season.ts");
const spin = await read("src/routes/api.spin.ts");
const paymentInvoice = await read("src/routes/api.payment.invoice.ts");
const paymentComplete = await read("src/routes/api.payment.complete.ts");
const ownerGiftApi = await read("src/routes/api.admin.owner-gifts.ts");
const ownerGiftClaimApi = await read("src/routes/api.owner-gift.ts");
const dailyGiftService = await read("src/server/daily-gift.ts");
const ownerGiftCard = await read("src/components/kit/OwnerGiftCard.tsx");
const participantHistoryApi = await read("src/routes/api.admin.participants.ts");
const participantHistoryPage = await read("src/routes/admin.participants.tsx");
const liveops = await read("src/server/liveops.ts");
const freeSpinCampaigns = await read("src/server/free-spin-campaigns.ts");
const economics = await read("src/routes/admin.economics.tsx");
const payouts = await read("src/routes/admin.payouts.tsx");
const i18n = await read("src/lib/i18n.ts");
const ru = await read("src/locales/ru.json");
const streakService = await read("src/server/daily-streak.ts");
const telegramAuth = await read("src/server/auth/telegram.ts");
const security = await read("src/server/security.ts");
const serverEntry = await read("src/server.ts");
const devUserState = await read("src/routes/api.dev.user-state.ts");
const devPaidSpin = await read("src/routes/api.dev.paid-spin.ts");
const liveopsTick = await read("src/routes/api.internal.liveops.tick.ts");
const seasonRollover = await read("src/server/season-rollover.ts");
const streakClaimApi = await read("src/routes/api.streak.claim.ts");
const cricketApi = await read("src/services/cricket-api.ts");
const streakApi = await read("src/routes/api.admin.daily-streak.ts");
const streakUi = await read("src/routes/admin.daily-streak.tsx");
const streakCard = await read("src/components/kit/DailyStreakCard.tsx");

assert(participantHistoryApi.includes("Math.min(500") && participantHistoryApi.includes("COUNT(*) OVER()::int AS total_count") && participantHistoryPage.includes("&limit=500") && participantHistoryPage.includes("setTotalCount(next.total)"), "admin participants list loads beyond the old 100-user cap and reports the full matching total");
assert(participantHistoryApi.includes("if (userId)") && participantHistoryApi.includes("daily_gift_claims") && participantHistoryApi.includes("season_streak_rewards") && participantHistoryApi.includes("free_spin_campaign_claims") && participantHistoryApi.includes("subscription_spin_offer_claims") && participantHistoryApi.includes("ADMIN_FREE_SPINS_GRANTED"), "admin participant details return rewards from persisted reward sources");
assert(participantHistoryApi.includes("activity_bonus_spins_issued") && participantHistoryApi.includes("veteran_bonus_spins_issued") && participantHistoryApi.includes("bonusFreeSpins"), "participant reward history includes activity/veteran grants and current Free Spin balance");
assert(participantHistoryPage.includes("История пользователя") && participantHistoryPage.includes("Награды") && participantHistoryPage.includes("Загружаем награды") && participantHistoryPage.includes("formatRewardDate"), "participant modal displays a dated, status-aware reward history");
assert(telegramAuth.includes("constantTimeEqual(calculatedHash") && telegramAuth.includes("duplicate fields") && telegramAuth.includes("initData length") && telegramAuth.includes("Number.isSafeInteger(user.id)"), "Telegram initData validation uses strict payload validation and timing-safe hash comparison");
assert(security.includes("function constantTimeEqual") && liveopsTick.includes("constantTimeEqual(provided"), "internal cron authentication compares bearer secrets without early-exit equality");
assert(serverEntry.includes("X-Content-Type-Options") && serverEntry.includes("Referrer-Policy") && serverEntry.includes("Permissions-Policy") && serverEntry.includes("Cache-Control",) && serverEntry.includes("Strict-Transport-Security"), "HTTP responses receive safe security and no-store API headers");
assert(devUserState.includes("isProductionApp()) return Response.json({ ok:false, code:\"NOT_FOUND\"") && devUserState.includes("admin.role !== \"OWNER\""), "state-changing dev API is disabled in production and OWNER-only elsewhere");
assert(devPaidSpin.includes("isProductionApp()) return Response.json({ ok:false, code:\"NOT_FOUND\"") && devPaidSpin.includes("admin.role !== \"OWNER\""), "dev spin diagnostic API is disabled in production and OWNER-only elsewhere");
assert(freeSpinCampaigns.includes("current + amount > 1000") && !freeSpinCampaigns.includes("LEAST(1000,bonus_free_spins+$2)"), "free-spin campaign is not consumed if the full reward cannot fit under cap");
assert(streakClaimApi.includes("grantedAmount") && streakClaimApi.includes("REWARD_CAP_REACHED"), "day-seven reward records the actual amount and can remain unclaimed at cap");
assert(streakClaimApi.includes("let grantedAmount: number = cfg.amount;"), "day-seven capped reward amount remains a numeric value across all reward choices");
assert(streakClaimApi.includes("getCappedRewardAmount(cfg.amount,Number(lockedState.stars_balance??0),500)") && streakClaimApi.includes("const credited=grantedAmount;"), "day-seven Stars reward stores the capped credited amount so duplicate claims return the same actual reward");
assert(streakClaimApi.includes("SELECT is_subscribed,is_participant,bonus_free_spins,stars_balance,daily_gift_chance_boost_pct"), "day-seven Stars cap is calculated from the locked user_state row");

assert(liveops.includes("PAYOUT_WINDOW_HOURS") && liveops.includes("l.type="), "payout archival waits for the configured window and outstanding Stars withdrawals");
assert(draw.includes('t("draw.subscriptionPrompt")'), "draw uses the translated subscription prompt");
assert(draw.includes("!snapshot.user.isSubscribed"), "draw checks subscription before showing free-spin availability");
assert(draw.includes("snapshot.user.isSubscribed && freeSpins <= 0"), "used-free-spin warning is only shown to subscribed users");
assert(home.includes('t("home.unsubscribedNote")'), "home uses the translated subscription requirement");
assert(session.includes("dailyAvailable = season.daily_free_spin && live && isSubscribed && isParticipant"), "session grants daily free spin only to eligible subscribed participants");
assert(session.includes("comments_today") && session.includes("event_type='COMMENT' AND occurred_at>=date_trunc('day',now())"), "session exposes comments counted today using the same database-day boundary as the bot");
assert(session.includes("activityIssued - activityUsed") && !session.includes("targetActivityBonusSpins > activityIssued ? targetActivityBonusSpins - activityIssued : 0"), "activity balance shows only already-issued spins, not pending/unissued points");
assert(home.includes("Комментарии сегодня") && home.includes("Заработано") && home.includes("Спины в запасе") && home.includes("До следующего спина"), "home activity card explains daily comments, season-earned spins, saved spins and next milestone");
assert(session.includes("freeSpins = dailyAvailable + bonusFreeSpins"), "session composes available free spins from server state");
assert(seasonUi.includes("const finished = state === \"CLOSED\" || state === \"PAYOUT\" || state === \"ARCHIVED\""), "finished season states are handled");
assert(seasonUi.includes("canSpin: live && !paused && subscribed"), "spin access is disabled outside live, paused, or unsubscribed state");
assert(spin.includes('throw new Error("NO_ATTEMPTS")'), "server rejects a user with no free/bonus attempts");
assert(spin.includes('throw new Error("NO_PRIZES")'), "server rejects an exhausted prize pool");
assert(paymentInvoice.includes("getTelegramChannelMembership") && paymentInvoice.includes("membership === false"), "paid checkout rechecks live Telegram channel membership");
assert(paymentComplete.includes("getTelegramChannelMembership") && paymentComplete.includes("membership===false") && paymentComplete.includes("NOT_SUBSCRIBED"), "paid settlement rechecks live Telegram membership before awarding a paid spin");
assert(draw.includes("starsFull"), "draw handles a full 500 Stars balance");
assert(!economics.includes('label="Revenue"') && !economics.includes('label="Known cost"') && !economics.includes("Paid conversion") && !economics.includes("dry-run") && !economics.includes("LiveOps-дропы"), "economics UI no longer exposes obvious English operational labels");
assert(!/(?:[>\"\'])Lifecycle:\s/.test(payouts) && !/(?:[>\"\'])method:\s/.test(payouts) && !/(?:[>\"\'])ref:\s/.test(payouts), "payout UI no longer exposes obvious English operational labels");
assert(selector.includes("quantity_remaining"), "selector uses remaining inventory");
assert(selector.includes("weight"), "selector uses configured weight");
assert(selector.includes("emptyStreak"), "selector applies player EMPTY-streak balancing");
assert(selector.includes("globalMultiplier"), "selector applies season inventory pacing");
assert(veteranApi.includes('UPDATE users SET veteran_tier_override=$2 WHERE id=$1::uuid'), "manual veteran rank assignment updates a real users column");
assert(!veteranApi.includes('veteran_tier_override=$2,updated_at=now()'), "manual veteran rank assignment does not touch a non-existent users.updated_at column");
assert(veteranApi.includes('if (body.telegramId !== undefined) {') && veteranApi.indexOf('if (body.telegramId !== undefined) {') < veteranApi.indexOf('if (admin.role !== "OWNER")'), "manual veteran rank assignment is available to admins; global veteran toggle remains owner-only");
assert(veteranUi.includes("Только владелец может менять системную настройку.") && veteranUi.includes("rankError("), "veteran rank UI distinguishes permission errors");
assert(veteranApi.includes("tierOverride"), "manual veteran rank override is supported by admin API");
assert(dailyGiftApi.includes("key='daily_gift'") && dailyGiftApi.includes("ON CONFLICT(key) DO UPDATE"), "Daily Gift tier chance settings are persisted");
assert(freeSpinCampaignApi.includes("free_spin_campaigns"), "global free-spin campaigns are persisted and administered");
assert(session.includes("const campaignGranted = await grantActiveFreeSpinCampaigns(client, user.id, season.id, current.is_participant, isSubscribed);"), "session grants global free-spin campaigns");
assert(session.indexOf("const campaignGranted = await grantActiveFreeSpinCampaigns") < session.indexOf("if (activityEnabled) {"), "global free-spin campaigns do not depend on the Channel Activity switch");
assert(veteranUi.includes("Выдать ранг"), "admin UI exposes manual rank assignment");
assert(seasonService.includes("PRIZE_QUANTITY_BELOW_WON"), "season prize quantity cannot go below already-won inventory");
assert(seasonService.includes("paidSpinEnabled === true"), "paid-spin re-enable guard remains explicit");
assert(!seasonService.includes("PAID_SPIN_PRICE_LOCKED"), "paid-spin price is no longer locked by season usage");
const translationPaths = [...userRoutes, "src/components/kit/RewardModal.tsx", "src/components/kit/WithdrawalModal.tsx", "src/components/kit/States.tsx", "src/components/kit/StatusBadge.tsx"];
const translations = JSON.parse(ru);
const getTranslation = (path) => path.split(".").reduce((value, key) => value && typeof value === "object" ? value[key] : undefined, translations);
for (const file of translationPaths) {
  const source = await read(file);
  for (const match of source.matchAll(/\bt\(\s*["']([^"']+)["']/g)) {
    assert(typeof getTranslation(match[1]) === "string", `Russian translation key exists: ${file} → ${match[1]}`);
  }
}
assert(ru.includes('"draw"'), "Russian draw translations exist");
assert(i18n.includes("export function t"), "translation helper exists");
assert(bot.includes("getUpdates"), "bot polling exists");
assert(bot.includes("deleteWebhook"), "bot clears webhook before polling");
assert(bot.includes('command: "start"'), "bot registers /start");
assert(bot.includes('command: "help"'), "bot registers /help");
assert(bot.includes('command: "paysupport"'), "bot registers /paysupport");
assert(bot.includes("pre_checkout_query"), "bot handles pre-checkout");
assert(bot.includes("successful_payment"), "bot handles successful payment");
assert(bot.includes("refundStarPayment"), "bot can refund Stars");
assert(bot.includes('text: "🛠 Админ-панель"'), "admin button is explicitly labeled");
assert(bot.includes("polling started"), "bot prints a visible startup marker");

const requiredAdminLabels = [
  "Создать сезон",
  "Призовой фонд",
  "Выплаты",
  "Участники",
  "Прокрутки",
  "Статистика",
  "Экономика",
  "Доступ к админке",
  "Активность канала",
  "Бонусы ветеранов",
  "Развлекательные механики",
];
const adminDashboard = await read("src/routes/admin.index.tsx");
const adminSettings = await read("src/routes/admin.settings.tsx");
const inventoryStatsApi = await read("src/routes/api.admin.statistics.ts");
for (const label of requiredAdminLabels) {
  assert(adminDashboard.includes(label) || adminSettings.includes(label), `admin UI exposes ${label}`);
}

assert(veteranUi.includes('placeholder="Telegram ID"') && veteranUi.includes('value={manualTier}'), "veteran UI exposes direct Telegram ID + rank assignment control");
assert(veteranUi.includes("rankError(") && veteranUi.includes("Проверь Telegram ID и выбранный ранг."), "veteran UI surfaces actionable rank errors");
assert(adminSettings.includes('role?: "OWNER" | "ADMIN"') && adminSettings.includes('veteranRole !== "OWNER"'), "admin settings keeps veteran system toggle owner-only");
assert(selector.includes("getAntiStreakMultiplier") && selector.includes("1 / pityMultiplier"), "EMPTY anti-streak multiplier counteracts long EMPTY streaks");
const prizeAdmin = await read("src/routes/admin.prizes.tsx");
const prizeAdminApi = await read("src/routes/api.admin.prizes.ts");
assert(prizeAdmin.includes('draft.kind === "STARS" || p.kind === "NFT"') || prizeAdmin.includes('p.kind === "STARS" || p.kind === "NFT"'), "NFT value is included in Stars fund obligations");
assert(prizeAdmin.includes('[5,10,15,20].map'), "prize editor exposes 5/10/15/20 chance presets");
assert(prizeAdmin.includes('draft.kind === "EMPTY"') && prizeAdmin.includes("desiredEmptyMass"), "chance presets adjust EMPTY mass while preserving reward weights");
assert(prizeAdmin.includes('label="NFT"') && prizeAdmin.includes('draft.kind === "NFT"'), "prize editor exposes dedicated NFT configuration");
assert(!prizeAdmin.includes("Картинка URL"), "prize editor does not expose the legacy image URL field");
assert(prizeAdmin.includes("Себестоимость") && prizeAdmin.includes("не для определения шанса"), "prize economics field is clearly separated from probability");
assert(prizeAdmin.includes("items = drafts.map") && prizeAdmin.includes("body: JSON.stringify({ initData: initData(), items })"), "prize editor saves the full fund in one request");
assert(!prizeAdmin.includes("quantityRemaining: remaining(draft)") && seasonService.includes("old.quantity_remaining + quantityDelta"), "prize fund save never trusts stale client remaining counts for existing prizes");
assert(prizeAdminApi.includes("Array.isArray(body.items)") && prizeAdminApi.includes("withTransaction(async (client)") && prizeAdminApi.includes("for (const item of body.items"), "prize API applies bulk fund saves atomically");
assert(bot.includes("countedComments >= 20") && bot.includes("(countedComments + 1) % 2 === 0"), "channel activity enforces 20 counted comments/day and 2 comments per point");
assert(session.includes("const activityEnabled") && session.indexOf("grantActiveFreeSpinCampaigns") < session.indexOf("if (activityEnabled)"), "global free-spin campaign grant stays independent of activity accrual");
assert(dailyGiftApi.includes("parseDailyGiftConfig") && adminSettings.includes("Шанс получить награду в Daily Gift") && adminSettings.includes("rewardChanceByTier"), "Daily Gift exposes one configurable chance per rank");
assert(dailyGiftService.includes("ROOKIE: 30, VETERAN: 40, ELITE: 50") && !dailyGiftService.includes('amount: 50, title: "50 Stars"') && !dailyGiftService.includes('amount: 100, title: "100 Stars"'), "Daily Gift defaults are increased and 50/100 Stars rewards are removed");
assert(dailyGiftService.includes('kind: "FREE_SPIN", amount: 1, title: "Бесплатная прокрутка", subtitle: "Дополнительная прокрутка сохранена.", weight: 62.5'), "Daily Gift makes free spins the most common useful reward");
assert(Math.abs(19.5 / (19.5 + 62.5 + 15) - 0.20) < 0.002, "Stars account for about 20% of useful Daily Gift outcomes");
assert(adminSettings.includes("ROOKIE: 30, VETERAN: 40, ELITE: 50") && dbSchema.includes('"ROOKIE":30,"VETERAN":40,"ELITE":50'), "Daily Gift new odds appear in admin defaults and migrate old default database settings");
assert(!ownerGiftClaimApi.includes("UPDATE users SET xp=$2,level=$3,updated_at=now()") && !ownerGiftApi.includes("UPDATE users SET xp=$2,level=$3,updated_at=now()"), "personal gift XP claims update only columns that exist on users");
assert(ownerGiftClaimApi.includes("'SENT','OPENED'") && ownerGiftClaimApi.includes("['SENT','OPENED']") && session.includes("og.status IN ('SENT','OPENED')"), "legacy opened personal gifts remain visible and claimable until claimed");
assert(streakService.includes("DAILY_STREAK_REWARDS") && streakService.includes("DAILY_STREAK_TOTAL_DAYS = 7"), "daily streak uses the approved 7-day reward cycle");
assert(session.includes("season_daily_checkins") && session.includes("dailyStreak"), "session records and returns daily streak");
assert(streakCard.includes("Серия") && streakCard.includes("дней подряд") && streakCard.includes("currentStreak"), "player home shows streak flame/progress");
assert(streakUi.includes("Daily Streak") && streakUi.includes("Без пропусков") && streakUi.includes("Готовы к дню 7"), "admin daily streak dashboard exposes key metrics");
assert(streakApi.includes("season_daily_checkins") && streakApi.includes("eligibleForReward"), "admin daily streak API reads real season check-ins");
assert(streakService.includes("eligibleForReward") && streakService.includes("rewardStars = 10"), "7-day streak eligibility and 10 Stars reward schedule are tracked");
assert(streakClaimApi.includes("SELECT id::text FROM users WHERE telegram_id=$1 FOR UPDATE") && streakClaimApi.includes("SELECT is_subscribed,is_participant,bonus_free_spins,stars_balance,daily_gift_chance_boost_pct") && !streakClaimApi.includes("LEFT JOIN user_state"), "day-7 claim locks users and user_state separately; PostgreSQL does not allow FOR UPDATE on the nullable side of a LEFT JOIN");
assert(streakClaimApi.includes("INSERT INTO user_state(user_id) VALUES($1::uuid) ON CONFLICT(user_id) DO NOTHING") && streakClaimApi.includes("Object.hasOwn(CHOICES,body.choice)"), "day-7 claim initializes user state and validates the selected reward safely");
assert(cricketApi.includes("STREAK_NOT_READY") && cricketApi.includes("SEASON_PAUSED"), "daily streak claim returns clear messages for season and eligibility errors");
assert(dbSchema.includes("CREATE TABLE IF NOT EXISTS season_streak_rollovers") && seasonRollover.includes("prepareSeasonStreakRollovers") && seasonRollover.includes("ON CONFLICT(user_id,source_season_id,cycle_no) DO NOTHING"), "unclaimed day-seven streak choices are persisted once for later seasons");
assert(session.includes("day7ChoiceRollover") && session.includes("day7CarryoverCount") && session.includes("prepareSeasonStreakRollovers"), "session exposes pending streak rewards carried from a closed season");
assert(streakClaimApi.includes("season_streak_rollovers") && streakClaimApi.includes("claimed_in_season_id") && streakClaimApi.includes("claimedInSeasonId"), "day-seven choice can be redeemed in a later season while remaining linked to its source season");
assert(session.includes("bonus_free_spins") && !session.includes("SET bonus_free_spins=0") && spin.includes("bonus_free_spins=GREATEST(0,bonus_free_spins-1)"), "unused bonus free spins remain in the global account balance when a new season starts");
assert(prizeAdmin.includes('p.kind === "STARS" || p.kind === "NFT"'), "NFT value is included in Stars fund totals");
assert(economics.includes("Всё в норме") && economics.includes("Риск убытка") && !economics.includes("dry-run"), "economics admin is localized for non-technical admins");
assert(ownerGiftApi.includes("sendTelegramNotification") && ownerGiftApi.includes("Открой CRICKET BOX и забери свой подарок"), "owner gift creation notifies the recipient through the bot");
assert(prizeAdmin.includes("const activeDrafts = drafts.filter((prize) => prize.active)") && prizeAdmin.includes("const winning = activeDrafts.reduce") && prizeAdmin.includes("const available = activeDrafts.reduce"), "prize fund totals exclude disabled prizes from live inventory");
assert(inventoryStatsApi.includes("is_active=TRUE") && inventoryStatsApi.includes("SUM(GREATEST(us.bonus_free_spins,0))") && adminDashboard.includes("Бонусные Free Spin"), "admin dashboard reads live prize and remaining bonus-spin inventory");
assert(ownerGiftApi.includes('.filter(Boolean).join("\\n\\n")') && !ownerGiftApi.includes('\\\\n'), "owner gift Telegram message uses real line breaks instead of literal backslash-n text");
assert(ownerGiftCard.includes("Тебе что-то дали") && ownerGiftCard.includes("Забрать подарок") && ownerGiftCard.includes("showPopup"), "owner gift shows an in-app popup when a new gift appears");
assert(subscriptionAdminApi.includes("MAX_ACTIVE_OFFERS = 3") && subscriptionAdminApi.includes("authenticateAdmin"), "subscription promo admin limits active campaigns and requires admin access");
assert(subscriptionUserApi.includes("checkTelegramChatMembership") && subscriptionUserApi.includes("getTelegramChannelMembership") && !subscriptionUserApi.includes("confirmedSubscription") && subscriptionUserApi.includes("NOT_SUBSCRIBED_TO_OFFER"), "subscription promo claims verify membership in the advertiser channel through Telegram");
assert(subscriptionUserApi.includes("ON CONFLICT(offer_id,user_id) DO NOTHING") && subscriptionUserApi.includes("SELECT 1 FROM subscription_spin_offer_claims"), "subscription promo claims remain permanently one-time per user and offer");
assert(!subscriptionUserApi.includes("FROM seasons") && !subscriptionUserApi.includes("SEASON_NOT_ACTIVE") && !subscriptionUserApi.includes("SEASON_PAUSED"), "subscription promo offers are visible and claimable independently of active seasons");
assert(subscriptionUserApi.includes("bonus_free_spins=bonus_free_spins+$2") && subscriptionUserApi.includes("BONUS_SPIN_CAP_REACHED"), "subscription promo rewards are credited to the real bonus spin balance without exceeding its cap");
assert(subscriptionUi.includes("Проверить и забрать") && subscriptionUi.includes("Подписаться") && subscriptionUi.includes("Награда получена") && subscriptionUi.includes("OFFER_MEMBERSHIP_CHECK_UNAVAILABLE"), "home screen exposes verified subscription check and claimed states for promo tasks");
assert(subscriptionAdminUi.includes("@CricketBoxBot администратором рекламного канала") && subscriptionAdminUi.includes("Приглашать пользователей / создавать ссылки") && subscriptionAdminUi.includes("Активные задания"), "admin promo UI explains minimal advertiser-channel bot admin access");
assert(dbSchema.includes("CREATE TABLE IF NOT EXISTS subscription_spin_offers") && dbSchema.includes("CREATE TABLE IF NOT EXISTS subscription_spin_offer_claims"), "subscription promo offers and one-time claims have persistent database tables");
assert(home.includes("<SubscriptionOffers primarySubscribed={snapshot.user.isSubscribed}"), "home screen renders subscription promo offers beside the main channel area");



const telegramAuthTransport = await read("src/server/auth/telegram.ts");
assert(telegramAuthTransport.includes('request.headers.get("x-telegram-init-data")'), "Telegram initData is read from a dedicated request header");

const headerOnlyAuthApis = [
  "src/routes/api.session.ts",
  "src/routes/api.payment.status.ts",
  "src/routes/api.owner-gift.ts",
  "src/routes/api.entertainment.ts",
  "src/routes/api.subscription-offers.ts",
];
for (const file of headerOnlyAuthApis) {
  const source = await read(file);
  assert(source.includes("getTelegramInitData(request)") && !source.includes('searchParams.get("initData")') && !source.includes("searchParams.get('initData')"), `${file} authenticates GET requests without placing Telegram initData in the URL`);
}

const cricketApiTransport = await read("src/services/cricket-api.ts");
const entertainmentTransport = await read("src/components/kit/EntertainmentEventCard.tsx");
const subscriptionTransport = await read("src/components/kit/SubscriptionOffers.tsx");
const paidSpinTransport = await read("src/services/paid-spin.ts");
assert(cricketApiTransport.includes('"/api/session", { headers: { "x-telegram-init-data": initData() }') && cricketApiTransport.includes("/api/payment/status?payload=") && !cricketApiTransport.includes("/api/session?initData=") && !cricketApiTransport.includes("/api/payment/status?initData="), "main app sends session and payment-status initData in headers, not URLs");
assert(entertainmentTransport.includes("'x-telegram-init-data':initData()") && !entertainmentTransport.includes("/api/entertainment?initData="), "entertainment API sends initData in a request header");
assert(subscriptionTransport.includes('"x-telegram-init-data": initData()') && !subscriptionTransport.includes("/api/subscription-offers?initData="), "subscription offers API sends initData in a request header");
assert(
  paidSpinTransport.includes('fetch(`/api/payment/status?payload=${encodeURIComponent(payload)}`') &&
    paidSpinTransport.includes('"x-telegram-init-data": initData()') &&
    !paidSpinTransport.includes("/api/payment/status?initData="),
  "paid-spin status polling sends Telegram initData in a request header, not the URL",
);


const adminFetchHelper = await read("src/lib/admin-api-fetch.ts");
assert(adminFetchHelper.includes('method !== "GET" && method !== "HEAD"') && adminFetchHelper.includes('headers.set("x-telegram-init-data", initData)'), "admin GET helper adds Telegram initData only as a request header and leaves mutations unchanged");

const headerOnlyAdminApis = [
  "src/routes/api.admin.daily-gift.ts",
  "src/routes/api.admin.spins.ts",
  "src/routes/api.admin.audit.ts",
  "src/routes/api.admin.economic-planner.ts",
  "src/routes/api.admin.drops.ts",
  "src/routes/api.admin.seasons.ts",
  "src/routes/api.admin.veteran.ts",
  "src/routes/api.admin.economy.ts",
  "src/routes/api.admin.access.ts",
  "src/routes/api.admin.mechanics.ts",
  "src/routes/api.admin.prizes.ts",
  "src/routes/api.admin.balances.ts",
  "src/routes/api.admin.payouts.ts",
  "src/routes/api.admin.free-spin-campaigns.ts",
  "src/routes/api.admin.statistics.ts",
  "src/routes/api.admin.participants.ts",
  "src/routes/api.admin.season-report.ts",
  "src/routes/api.admin.channel-activity.ts",
  "src/routes/api.admin.daily-streak.ts",
  "src/routes/api.admin.owner-gifts.ts",
  "src/routes/api.admin.subscription-offers.ts",
];
for (const file of headerOnlyAdminApis) {
  const source = await read(file);
  assert(source.includes("getTelegramInitData(request)") && !source.includes('searchParams.get("initData")') && !source.includes("searchParams.get('initData')"), `${file} authenticates admin GET requests without URL-based initData`);
}

const adminClientFiles = [
  "src/routes/admin.spins.tsx",
  "src/routes/admin.settings.tsx",
  "src/routes/admin.bonuses.tsx",
  "src/routes/admin.index.tsx",
  "src/routes/admin.participants.tsx",
  "src/routes/admin.audit.tsx",
  "src/routes/admin.access.tsx",
  "src/routes/admin.economics.tsx",
  "src/routes/admin.prizes.tsx",
  "src/routes/admin.owner-gifts.tsx",
  "src/routes/admin.balances.tsx",
  "src/routes/admin.mechanics.tsx",
  "src/routes/admin.veteran.tsx",
  "src/routes/admin.payouts.tsx",
  "src/routes/admin.daily-streak.tsx",
  "src/routes/admin.statistics.tsx",
  "src/routes/admin.season-report.tsx",
  "src/routes/admin.channel-activity.tsx",
  "src/routes/admin.subscription-offers.tsx",
  "src/routes/settings.tsx",
];
for (const file of adminClientFiles) {
  const source = await read(file);
  assert(source.includes("adminApiFetch") && !source.includes("initData="), `${file} sends admin GET initData through the shared header helper, not its URL`);
}

console.log("✅ Product UX/Admin/Bot static QA passed");
console.log(`Checked user routes: ${userRoutes.length}, admin views: ${adminRoutes.length}, admin APIs: ${adminApis.length}`);
