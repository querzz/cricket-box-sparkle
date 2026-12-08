import { createFileRoute } from "@tanstack/react-router";

import { authenticateAdmin } from "@/server/auth/access";
import { getTelegramInitData } from "@/server/auth/telegram";
import { query } from "@/server/db";
import { buildEconomyMetrics } from "@/server/season-economy";
import { buildDynamicWeights } from "@/server/dynamic-prize-selection";
import { writeEconomySnapshot } from "@/server/liveops";

type SeasonRow = {
  id: string;
  code: string;
  name: string;
  state: string;
  starts_at: string | null;
  ends_at: string | null;
  paid_spin_price: number;
  paid_spin_enabled: boolean;
  daily_free_spin: boolean;
};
type SpinCounts = { hour: number; day: number; week: number; season: number };
type EconomySnapshotRow = {
  id: string;
  completed_spins: number;
  spins_last_hour: number;
  spins_last_day: number;
  spins_last_week: number;
  pace_per_day: string;
  projected_season_spins: string;
  multipliers: Record<string, number>;
  created_at: string;
};
type PrizeRow = { id: string; kind: string; title: string; quantity_total: number; quantity_remaining: number; amount: string; unit_cost: string; currency: string | null; metadata: Record<string, unknown> | null; is_active: boolean };

function readConfiguredWeight(metadata: Record<string, unknown> | null) {
  const raw = metadata?.weight;
  if (raw === undefined || raw === null || raw === "") return 1;
  const weight = Number(raw);
  if (!Number.isFinite(weight) || weight < 0) throw new Error("INVALID_PRIZE_WEIGHT");
  return weight;
}

export const Route = createFileRoute("/api/admin/economy")({
  server: { handlers: {
    GET: async ({ request }) => {
      try {
        const url = new URL(request.url);
        await authenticateAdmin(getTelegramInitData(request));
        const seasonId = url.searchParams.get("seasonId") ?? "";
        const history = Math.min(50, Math.max(0, Number(url.searchParams.get("history") ?? 0) || 0));
        if (!seasonId) return Response.json({ ok: false, code: "INVALID_SEASON" }, { status: 400 });
        const seasonResult = await query<SeasonRow>(`SELECT id::text,code,name,state,starts_at::text,ends_at::text,paid_spin_price,paid_spin_enabled,daily_free_spin FROM seasons WHERE id=$1::uuid`, [seasonId]);
        const season = seasonResult.rows[0];
        if (!season) return Response.json({ ok: false, code: "SEASON_NOT_FOUND" }, { status: 404 });
        const counts = await query<{ hour: string; day: string; week: string; season: string }>(`SELECT COUNT(*) FILTER (WHERE s.created_at>=now()-interval '1 hour')::text AS hour,COUNT(*) FILTER (WHERE s.created_at>=now()-interval '1 day')::text AS day,COUNT(*) FILTER (WHERE s.created_at>=now()-interval '7 days')::text AS week,COUNT(*)::text AS season FROM spins s JOIN users u ON u.id=s.user_id AND u.is_test=FALSE WHERE s.season_id=$1::uuid AND s.status='COMPLETED'`, [seasonId]);
        const row = counts.rows[0];
        const spins: SpinCounts = { hour: Number(row?.hour ?? 0), day: Number(row?.day ?? 0), week: Number(row?.week ?? 0), season: Number(row?.season ?? 0) };
        const metrics = buildEconomyMetrics({ startsAt: season.starts_at, endsAt: season.ends_at, spins });
        const prizes = await query<PrizeRow>(`SELECT id::text,kind,title,quantity_total,quantity_remaining,amount::text,unit_cost::text,currency,metadata,is_active FROM prizes WHERE season_id=$1::uuid ORDER BY created_at ASC`, [seasonId]);
        const activePrizes = prizes.rows.filter((prize) => prize.is_active && prize.quantity_remaining > 0);
        const dynamic = buildDynamicWeights(activePrizes, { elapsedFraction: metrics.elapsedFraction });
        const totalEffectiveWeight = dynamic.reduce((sum, item) => sum + item.diagnostics.finalWeight, 0);
        const snapshotRows: EconomySnapshotRow[] = history > 0
          ? (await query<EconomySnapshotRow>(`SELECT id::text,completed_spins,spins_last_hour,spins_last_day,spins_last_week,pace_per_day::text,projected_season_spins::text,multipliers,created_at::text FROM season_economy_snapshots WHERE season_id=$1::uuid ORDER BY created_at DESC LIMIT $2`, [seasonId, history])).rows
          : [];
        return Response.json({
          ok: true,
          season,
          spins,
          metrics,
          prizes: prizes.rows.map(prize => {
            const configuredWeight = readConfiguredWeight(prize.metadata);
            const item = dynamic.find(entry => entry.prize.id === prize.id);
            const multiplier = item?.diagnostics.globalMultiplier ?? 1;
            const effectiveWeight = item?.diagnostics.finalWeight ?? 0;
            return {
              id: prize.id,
              kind: prize.kind,
              title: prize.title,
              quantityTotal: prize.quantity_total,
              quantityRemaining: prize.quantity_remaining,
              consumed: Math.max(0, prize.quantity_total - prize.quantity_remaining),
              amount: Number(prize.amount),
              unitCost: Number(prize.unit_cost),
              currency: prize.currency,
              active: prize.is_active,
              multiplier,
              weight: configuredWeight,
              effectiveWeight,
              currentChance: totalEffectiveWeight > 0 ? effectiveWeight / totalEffectiveWeight : 0,
            };
          }),
          snapshots: snapshotRows,
        });
      } catch (error) {
        const code = error instanceof Error ? error.message : "REQUEST_FAILED";
        console.error("Admin economy API failed:", error instanceof Error ? error.message : error);
        return Response.json({ ok: false, code }, { status: code === "SEASON_NOT_FOUND" ? 404 : code === "INVALID_PRIZE_WEIGHT" ? 400 : 500 });
      }
    },
    POST: async ({ request }) => {
      try {
        const body = await request.json() as { initData?: string; seasonId?: string };
        const actor = await authenticateAdmin(body.initData ?? "");
        const seasonId = (body.seasonId ?? "").trim();
        if (!seasonId) return Response.json({ ok: false, code: "INVALID_SEASON" }, { status: 400 });
        const season = await query<{ id: string; code: string; starts_at: string | null; ends_at: string | null }>(`SELECT id::text,code,starts_at::text,ends_at::text FROM seasons WHERE id=$1::uuid`, [seasonId]);
        if (!season.rows[0]) return Response.json({ ok: false, code: "SEASON_NOT_FOUND" }, { status: 404 });
        const snapshot = await writeEconomySnapshot({ query } as never, { id: seasonId, startsAt: season.rows[0].starts_at, endsAt: season.rows[0].ends_at });
        const snapshotResult = await query<{ id: string; created_at: string }>(`SELECT id::text,created_at::text FROM season_economy_snapshots WHERE season_id=$1::uuid ORDER BY created_at DESC LIMIT 1`, [seasonId]);
        if (snapshotResult.rows[0]) await query(`INSERT INTO audit_logs(admin_id,action,entity_type,entity_id,after_data) VALUES($1::uuid,'ECONOMY_SNAPSHOT_CREATED','season_economy_snapshot',$2,$3::jsonb)`, [actor.id, snapshotResult.rows[0].id, JSON.stringify({ seasonId, metrics: snapshot.metrics })]);
        return Response.json({ ok: true, snapshot: { id: snapshotResult.rows[0]?.id ?? null, ...snapshot } });
      } catch (error) {
        const code = error instanceof Error ? error.message : "REQUEST_FAILED";
        return Response.json({ ok: false, code }, { status: 401 });
      }
    },
  } },
});
