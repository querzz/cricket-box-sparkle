import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, ChevronRight, Flame, Gift, Heart, MessageCircle, Ticket } from "lucide-react";
import { useEffect, useState } from "react";

import { assets, rewardArt } from "@/components/assets";
import { AppShell } from "@/components/kit/AppShell";
import { Countdown } from "@/components/kit/Countdown";
import { DailyStreakCard } from "@/components/kit/DailyStreakCard";
import { EntertainmentEventCard } from "@/components/kit/EntertainmentEventCard";
import { CricketBox } from "@/components/kit/CricketBox";
import { GiftButton } from "@/components/kit/GiftCard";
import { GlassCard } from "@/components/kit/GlassCard";
import { OwnerGiftCard } from "@/components/kit/OwnerGiftCard";
import { SubscriptionOffers } from "@/components/kit/SubscriptionOffers";
import { PrimaryButton } from "@/components/kit/PrimaryButton";
import { PrizeStrip } from "@/components/kit/PrizePool";
import { Avatar } from "@/components/kit/ProfileHeader";
import { StatusBadge } from "@/components/kit/StatusBadge";
import { ErrorState, LoadingState } from "@/components/kit/States";
import { StarsBalance } from "@/components/kit/StarsBalance";
import { seasonUi } from "@/lib/season";
import { formatRange } from "@/lib/format";
import { useSession } from "@/store/session";
import { t } from "@/lib/i18n";

type PublicLinks = { channel?: { title: string; username: string | null; url: string | null }; season?: { title: string } | null; support?: { username: string | null; url: string | null } };

function openTelegramLink(url: string) {
  const webApp = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (value: string) => void } } }).Telegram?.WebApp;
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "CRICKET BOX — сезонный розыгрыш" },
    { name: "description", content: "Открывай CRICKET BOX, участвуй в сезоне, крути коробку и забирай призы." },
    { property: "og:title", content: "CRICKET BOX — сезонный розыгрыш" },
    { property: "og:description", content: "Крути Cricket Box, получай призы и участвуй в ежедневных подарках." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: HomeScreen,
});

function HomeScreen() {
  const { snapshot, loading, error, refresh } = useSession();
  const navigate = useNavigate();
  const [publicLinks, setPublicLinks] = useState<PublicLinks>({});

  useEffect(() => {
    let mounted = true;
    void fetch("/api/public-links").then((response) => response.json() as Promise<PublicLinks & { ok?: boolean }>).then((data) => {
      if (mounted) setPublicLinks(data);
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  if (loading && !snapshot) return <AppShell bare><LoadingState label={t("home.loading")} /></AppShell>;
  if (!snapshot) return <AppShell bare><div className="pt-24"><ErrorState onRetry={() => void refresh()} description={error?.message} /></div></AppShell>;

  const ui = seasonUi(snapshot);
  const attempts = snapshot.spin.freeSpins;
  const latestReward = snapshot.rewards.find((reward) => reward.kind !== "EMPTY");
  const activity = snapshot.activity;
  const activityProgress = Math.max(0, Math.min(100, activity.progressPercent));
  const channel = publicLinks.channel;
  const seasonTitle = publicLinks.season?.title ?? snapshot.season.title;

  return (
    <AppShell bare className="pt-[env(safe-area-inset-top)]">
      <section className="relative -mx-4 overflow-hidden rounded-b-[2.25rem] border-b border-glass-border">
        <img src={assets.mascot} alt="Маскот Cricket Box" width={768} height={1024} className="absolute inset-0 size-full scale-105 object-cover object-top opacity-75" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/60 to-background" />
        <div aria-hidden className="absolute inset-x-0 top-0 h-2/3 bg-[radial-gradient(70%_60%_at_50%_10%,var(--color-primary)_0%,transparent_70%)] opacity-25" />
        <div className="relative px-4 pb-5 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
            <Link to="/profile" aria-label={t("home.profile")}><Avatar size={40} /></Link>
            <div className="flex justify-end"><Link to="/withdraw" className="press glass-panel gloss-top relative flex items-center gap-1.5 rounded-full px-3 py-1.5"><StarsBalance balance={snapshot.stars} size="sm" showMax={false} /></Link></div>
            <GiftButton gift={snapshot.gift} />
          </div>
          <div className="mt-5 flex items-end justify-between gap-2"><div><h1 className="font-display text-[2.6rem] font-bold uppercase leading-[0.9] tracking-[0.03em] text-gradient-primary drop-shadow-[0_0_28px_oklch(0.72_0.22_350_/_45%)]">Cricket<br />Box</h1><p className="mt-2 text-[11px] uppercase tracking-[0.24em] text-muted-foreground">{seasonTitle}</p><p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground/80">{formatRange(snapshot.season.startsAt, snapshot.season.endsAt)}</p></div><CricketBox phase={ui.canSpin ? "idle" : "disabled"} size="sm" className="-mb-2 shrink-0" /></div>
          <GlassCard className="mt-4 px-4 py-3.5"><div className="flex items-start justify-between gap-3">{ui.countdownTarget ? <Countdown target={ui.countdownTarget} label={ui.countdownLabel ?? undefined} /> : <div><p className="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">{t("home.status")}</p><p className="mt-1 font-display text-lg uppercase tracking-[0.12em] text-gradient-primary">{ui.headline}</p></div>}<StatusBadge status={{ type: "season", value: snapshot.season.state }} /></div><div className="mt-3 border-t border-glass-border pt-3 text-[11px] text-muted-foreground"><p>{ui.note}</p><p className="mt-1">{ui.isFinished ? t("home.finishedNote") : ui.isWaiting ? t("home.waitingNote") : !snapshot.user.isSubscribed ? t("home.unsubscribedNote") : `${snapshot.user.isParticipant ? t("home.participantNote") : t("home.notParticipantNote")} · ${attempts === 1 ? `1 ${t("home.attemptOne")}` : `${attempts} ${t("home.attemptsMany")}`}`}</p></div></GlassCard>
          <div className="mt-4">{ui.isFinished ? <div className="space-y-2"><PrimaryButton fullWidth size="lg" onClick={() => void navigate({ to: "/prizes" })}>{t("home.myPrizes")}</PrimaryButton>{ui.canWithdraw && <PrimaryButton variant="outline" fullWidth onClick={() => void navigate({ to: "/withdraw" })}>{t("home.withdrawStars")}</PrimaryButton>}</div> : <PrimaryButton fullWidth size="lg" disabled={!ui.canSpin} onClick={() => void navigate({ to: "/draw" })}>{ui.ctaLabel}</PrimaryButton>}</div>
        </div>
      </section>

      <DailyStreakCard streak={snapshot.streak} />
      <EntertainmentEventCard />
      <OwnerGiftCard gift={snapshot.ownerGift} />
      <section className="mt-5 space-y-2.5"><div className="flex items-center justify-between"><h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">{t("home.possiblePrizes")}</h2><Link to="/prizes" className="flex items-center gap-0.5 text-[11px] text-muted-foreground">{t("home.all")} <ChevronRight className="size-3.5" /></Link></div><PrizeStrip prizes={snapshot.prizes} /></section>
      <section className="mt-5 space-y-2.5"><div className="flex items-center justify-between"><h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">{t("home.yourPrizes")}</h2><Link to="/prizes" className="flex items-center gap-0.5 text-[11px] text-muted-foreground">{t("home.all")} <ChevronRight className="size-3.5" /></Link></div><Link to="/prizes" className="block"><GlassCard className="press flex items-center gap-3 px-4 py-3.5">{latestReward ? <><img src={rewardArt[latestReward.kind]} alt="" width={512} height={512} className="size-12 shrink-0 object-contain" /><div className="min-w-0 flex-1"><p className="text-[9px] uppercase tracking-[0.2em] text-muted-foreground">{t("home.latestPrize")}</p><p className="mt-1 truncate text-sm font-semibold">{latestReward.title}</p><p className="mt-0.5 truncate text-[11px] text-muted-foreground">{latestReward.status === "RECEIVED" ? t("home.received") : latestReward.status === "PROBLEM" ? t("home.problem") : t("home.pending")}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground" /></> : <><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10"><Gift className="size-6 text-primary-glow" /></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{t("home.emptyPrizes")}</p><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t("home.emptyPrizesDescription")}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground" /></>}</GlassCard></Link></section>
      <section className="mt-5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">{t("home.channelActivity")}</h2>
          <Link to="/profile" className="flex items-center gap-0.5 text-[11px] text-muted-foreground">{t("home.profileLink")} <ChevronRight className="size-3.5" /></Link>
        </div>
        <GlassCard className="relative overflow-hidden px-4 py-4">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{t("home.activityPoints")}</p>
                <p className="mt-1 font-display text-3xl leading-none tabular-nums">{activity.points}</p>
                <p className="mt-1 text-[9px] text-muted-foreground">очков за сезон</p>
              </div>
              <div className="rounded-2xl border border-primary/25 bg-primary/10 px-3 py-2 text-right">
                <div className="flex items-center justify-end gap-1.5 text-[9px] text-muted-foreground">
                  <Ticket className="size-3 text-primary-glow" />
                  <span>Заработано</span>
                </div>
                <p className="mt-1 font-display text-xl leading-none tabular-nums">{activity.bonusSpinsGranted}<span className="text-xs text-muted-foreground">/{activity.maxBonusSpins}</span></p>
                <p className="mt-1 text-[8px] text-muted-foreground">спинов за сезон</p>
              </div>
            </div>
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px]">
                <span className="text-muted-foreground">{activity.bonusSpinsGranted >= activity.maxBonusSpins ? "Все сезонные бонусы получены" : "До следующего спина"}</span>
                <strong className="tabular-nums">{activity.bonusSpinsGranted >= activity.maxBonusSpins ? "MAX" : <>{activity.pointsPerBonus - activity.pointsToNext}/{activity.pointsPerBonus}</>}</strong>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted/50">
                <div className="h-full rounded-full [background-image:var(--gradient-primary)] transition-[width] duration-500" style={{ width: activityProgress + "%" }} />
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[9px] text-muted-foreground">
                <span>{!activity.enabled ? "Начисление активности приостановлено" : activity.bonusSpinsGranted >= activity.maxBonusSpins ? "Лимит 20/20 за сезон достигнут" : <>Ещё {activity.pointsToNext} очк. → +1 спин</>}</span>
                <span className="shrink-0">{activity.activeDays} дн.</span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-glass-border bg-muted/15 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
                  <MessageCircle className="size-3 text-primary-glow" />
                  <span>Комментарии сегодня</span>
                </div>
                <p className="mt-1 font-display text-lg leading-none tabular-nums">{Math.min(20, activity.commentsToday)}<span className="ml-1 text-[10px] text-muted-foreground">/20</span></p>
              </div>
              <div className="rounded-xl border border-glass-border bg-muted/15 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
                  <Ticket className="size-3 text-primary-glow" />
                  <span>Спины в запасе</span>
                </div>
                <p className="mt-1 font-display text-lg leading-none tabular-nums">{activity.bonusSpinsRemaining}<span className="ml-1 text-[10px] text-muted-foreground">не использовано</span></p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[9px] text-muted-foreground">
              <span>2 комментария = 1 очко · 10 очков = +1 спин</span>
              <span className="shrink-0"><CalendarDays className="mr-1 inline size-3" />{activity.activeDays} дн.</span>
            </div>
          </div>
        </GlassCard>
      </section>
      <section className="mt-5 space-y-2.5"><div className="flex items-center justify-between"><h2 className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">{t("home.howItWorks")}</h2><Link to="/profile/$section" params={{ section: "rules" }} className="flex items-center gap-0.5 text-[11px] text-muted-foreground">{t("home.more")} <ChevronRight className="size-3.5" /></Link></div><GlassCard className="overflow-hidden px-0 py-1">{[[ "01", t("home.spinTitle"), t("home.spinText") ], [ "02", t("home.claimTitle"), t("home.claimText") ], [ "03", t("home.useTitle"), t("home.useText") ]].map(([number, title, text], index) => <div key={number} className={`flex items-center gap-3 px-4 py-3.5 ${index > 0 ? "border-t border-glass-border" : ""}`}><span className="grid size-8 shrink-0 place-items-center rounded-full border border-primary/30 bg-primary/10 text-[9px] font-bold text-primary-glow">{number}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{text}</p></div><ChevronRight className="size-4 shrink-0 text-muted-foreground/70" /></div>)}</GlassCard></section>
      <GlassCard className="mt-5 flex items-center gap-3 px-3.5 py-3"><p className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground">{t("home.played", { spins: snapshot.spin.totalSpins })}</p><span className="press grid size-9 shrink-0 place-items-center rounded-full [background-image:var(--gradient-primary)]"><Heart className="size-4 text-primary-foreground" /></span></GlassCard>

      {channel?.url && <button type="button" onClick={() => openTelegramLink(channel.url!)} className="mt-4 block w-full text-left"><GlassCard className="press flex items-center gap-3 px-3.5 py-3.5"><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{snapshot.user.isSubscribed ? t("home.channelSubscribed") : t("home.channelUnsubscribed")}</p><p className="mt-1 text-[11px] text-muted-foreground">{channel.username ? `@${channel.username}` : channel.title}{snapshot.user.isSubscribed ? ` ${t("home.openInTelegram")}` : ` ${t("home.needForParticipation")}`}</p></div><span className="shrink-0 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-[10px] font-semibold">{snapshot.user.isSubscribed ? t("home.open") : t("home.subscribe")}</span></GlassCard></button>}
      <SubscriptionOffers primarySubscribed={snapshot.user.isSubscribed} onClaimed={() => void refresh()} />
    </AppShell>
  );
}
