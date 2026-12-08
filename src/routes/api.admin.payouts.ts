import { createFileRoute } from "@tanstack/react-router";
import type { PoolClient } from "pg";
import { authenticateAdmin } from "@/server/auth/access";
import { getTelegramInitData } from "@/server/auth/telegram";
import { withTransaction, query } from "@/server/db";
import { appendStarsLedger, STARS_MAX_BALANCE } from "@/server/stars-ledger";

type PayoutRow = {
  id: string; created_at: string; telegram_id: string; username: string | null;
  kind: "STARS" | "PREMIUM" | "MONEY" | "NFT" | "PHYSICAL" | "CUSTOM" | "FREE_SPIN" | "EMPTY";
  amount: string; currency: string | null; status: "PENDING" | "REVIEW" | "PAID" | "FAILED" | "CANCELLED";
  note: string | null; prize_title: string | null; prize_subtitle: string | null;
  fulfillment_provider: string; fulfillment_reference: string | null; fulfillment_note: string | null;
};
type Status = PayoutRow["status"];

async function refundWithdrawalStars(client: PoolClient, payoutId: string, userId: string, amount: number, adminId: string, reason: Status) {
  const requested = Math.max(0, Math.floor(amount));
  if (!requested) return;
  const state = await client.query<{ stars_balance: number }>(`SELECT stars_balance FROM user_state WHERE user_id=$1::uuid FOR UPDATE`, [userId]);
  const currentBalance = Number(state.rows[0]?.stars_balance ?? 0);
  const credited = Math.min(requested, Math.max(0, STARS_MAX_BALANCE - currentBalance));
  const overflow = requested - credited;
  if (credited > 0) await appendStarsLedger(client, { userId, type: "REFUND_REVERSAL", amount: credited, balanceDelta: credited, referenceId: payoutId, idempotencyKey: `withdrawal-refund:${payoutId}:credited`, metadata: { requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow, reason } });
  if (overflow > 0) await appendStarsLedger(client, { userId, type: "CAPPED_OVERFLOW_BURNED", amount: -overflow, balanceDelta: 0, referenceId: payoutId, idempotencyKey: `withdrawal-refund:${payoutId}:overflow`, metadata: { requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow, reason } });
  await client.query(`INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, after_data) VALUES ($1::uuid,'WITHDRAWAL_REFUNDED','payout',$2,$3::jsonb)`, [adminId, payoutId, JSON.stringify({ requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow, reason })]);
}

async function fulfillStarsPrize(client: PoolClient, payoutId: string, userId: string, amount: number, adminId: string) {
  const requested = Math.max(0, Math.floor(amount));
  if (!requested) return { requestedAmount: 0, creditedAmount: 0, overflowAmount: 0 };
  await client.query(`INSERT INTO user_state(user_id) VALUES($1::uuid) ON CONFLICT(user_id) DO NOTHING`, [userId]);
  const state = await client.query<{ stars_balance: number }>(`SELECT stars_balance FROM user_state WHERE user_id=$1::uuid FOR UPDATE`, [userId]);
  const currentBalance = Number(state.rows[0]?.stars_balance ?? 0);
  const credited = Math.min(requested, Math.max(0, STARS_MAX_BALANCE - currentBalance));
  const overflow = requested - credited;
  if (credited > 0) await appendStarsLedger(client, { userId, type: "REWARD", amount: requested, balanceDelta: credited, referenceId: payoutId, idempotencyKey: `payout:${payoutId}:stars-reward`, metadata: { requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow, source: "MANUAL_PAYOUT" } });
  if (overflow > 0) await appendStarsLedger(client, { userId, type: "CAPPED_OVERFLOW_BURNED", amount: -overflow, balanceDelta: 0, referenceId: payoutId, idempotencyKey: `payout:${payoutId}:stars-overflow`, metadata: { requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow, source: "MANUAL_PAYOUT" } });
  await client.query(`INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, after_data) VALUES ($1::uuid,'STARS_PRIZE_FULFILLED','payout',$2,$3::jsonb)`, [adminId, payoutId, JSON.stringify({ requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow })]);
  return { requestedAmount: requested, creditedAmount: credited, overflowAmount: overflow };
}

async function changePayout(client: PoolClient, adminId: string, id: string, nextStatus: Status, fulfillmentReference?: string, fulfillmentNote?: string) {
  const payout = await client.query<{ user_id: string; kind: string; amount: string; status: Status; note: string | null; fulfillment_provider: string }>(`SELECT user_id::text, kind, amount::text, status, note, fulfillment_provider FROM payouts WHERE id=$1::uuid FOR UPDATE`, [id]);
  if (!payout.rows[0]) throw new Error("NOT_FOUND");
  const before = payout.rows[0];
  if (before.status === nextStatus) return false;
  const valid = (before.status === "PENDING" && ["REVIEW", "PAID", "FAILED", "CANCELLED"].includes(nextStatus)) || (before.status === "REVIEW" && ["PAID", "FAILED", "CANCELLED"].includes(nextStatus));
  if (!valid) throw new Error("INVALID_TRANSITION");

  const reference = typeof fulfillmentReference === "string" ? fulfillmentReference.trim().slice(0, 500) : "";
  const operatorNote = typeof fulfillmentNote === "string" ? fulfillmentNote.trim().slice(0, 1000) : "";
  if (nextStatus === "PAID" && !reference) throw new Error("FULFILLMENT_REFERENCE_REQUIRED");

  const isWithdrawal = before.kind === "STARS" && before.note?.startsWith("WITHDRAWAL_REQUEST");
  const isStarsPrize = before.kind === "STARS" && !isWithdrawal;
  if (isStarsPrize) throw new Error("STARS_PRIZE_NOT_PAYOUT");
  const provider = isWithdrawal ? "TELEGRAM_STARS_WITHDRAWAL" : "MANUAL";
  let starsFulfillment = null;
  if (nextStatus === "PAID" && isStarsPrize) starsFulfillment = await fulfillStarsPrize(client, id, before.user_id, Number(before.amount), adminId);

  const nextNote = nextStatus === "PAID"
    ? [before.note === "WITHDRAWAL_REQUEST" ? before.note : before.note ?? "", `FULFILLMENT_REF:${reference}`, operatorNote ? `FULFILLMENT_NOTE:${operatorNote}` : ""].filter(Boolean).join(" · ")
    : before.note;
  const metadata = nextStatus === "PAID" ? { operatorAdminId: adminId, provider, reference, ...(starsFulfillment ? { stars: starsFulfillment } : {}) } : null;
  await client.query(`UPDATE payouts SET status=$2, operator_admin_id=$3::uuid, note=$4, fulfillment_provider=$5, fulfillment_reference=CASE WHEN $2='PAID' THEN $6 ELSE fulfillment_reference END, fulfillment_note=CASE WHEN $2='PAID' THEN $7 ELSE fulfillment_note END, fulfillment_metadata=CASE WHEN $2='PAID' THEN $8::jsonb ELSE fulfillment_metadata END, paid_at=CASE WHEN $2='PAID' THEN COALESCE(paid_at, now()) ELSE paid_at END, updated_at=now() WHERE id=$1::uuid`, [id, nextStatus, adminId, nextNote, provider, reference || null, operatorNote || null, JSON.stringify(metadata ?? {})]);
  if (isWithdrawal && ["FAILED", "CANCELLED"].includes(nextStatus)) await refundWithdrawalStars(client, id, before.user_id, Number(before.amount), adminId, nextStatus);
  await client.query(`INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, before_data, after_data) VALUES ($1::uuid,'PAYOUT_STATUS_CHANGED','payout',$2,$3::jsonb,$4::jsonb)`, [adminId, id, JSON.stringify(before), JSON.stringify({ status: nextStatus, fulfillmentProvider: provider, fulfillmentReference: reference || null, fulfillmentNote: operatorNote || null, starsFulfillment })]);
  return true;
}

function payoutTypeLabel(kind: PayoutRow["kind"]) {
  switch (kind) {
    case "STARS": return "Stars";
    case "PREMIUM": return "Premium";
    case "MONEY": return "Деньги";
    case "NFT": return "NFT";
    case "PHYSICAL": return "Физический приз";
    case "CUSTOM": return "Другое";
    case "FREE_SPIN": return "Бесплатный спин";
    case "EMPTY": return "Пусто";
  }
}

const isWithdrawalNote = (note: string | null) => Boolean(note?.startsWith("WITHDRAWAL_REQUEST"));

export const Route = createFileRoute("/api/admin/payouts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          await authenticateAdmin(getTelegramInitData(request));
          const search = (url.searchParams.get("search") ?? "").trim();
          const status = (url.searchParams.get("status") ?? "") as Status | "";
          const seasonId = (url.searchParams.get("seasonId") ?? "").trim();
          const pattern = `%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
          const seasonPredicate = `($4='' OR sp.season_id=$4::uuid OR (TRIM(COALESCE(py.note,'')) LIKE 'WITHDRAWAL_REQUEST%' AND EXISTS (SELECT 1 FROM stars_ledger sl WHERE sl.user_id=py.user_id AND sl.type='WITHDRAWAL' AND sl.season_id=$4::uuid)))`;
          const result = await query<PayoutRow>(`SELECT py.id::text, py.created_at::text, u.telegram_id::text, u.username, py.kind, py.amount::text, py.currency, py.status, py.note, p.title AS prize_title, p.subtitle AS prize_subtitle, py.fulfillment_provider, py.fulfillment_reference, py.fulfillment_note FROM payouts py JOIN users u ON u.id=py.user_id LEFT JOIN spins sp ON sp.id=py.spin_id LEFT JOIN prizes p ON p.id=py.prize_id WHERE ($2='' OR py.id::text ILIKE $1 OR u.telegram_id::text ILIKE $1 OR COALESCE(u.username,'') ILIKE $1 OR COALESCE(p.title,'') ILIKE $1 OR COALESCE(py.note,'') ILIKE $1 OR COALESCE(py.fulfillment_reference,'') ILIKE $1) AND ($3='' OR py.status=$3) AND COALESCE(u.is_test,FALSE)=FALSE AND NOT (py.kind='STARS' AND TRIM(COALESCE(py.note,'')) NOT LIKE 'WITHDRAWAL_REQUEST%') AND ${seasonPredicate} ORDER BY py.created_at DESC LIMIT 200`, [pattern, search, status, seasonId]);
          const countSeasonPredicate = `($1='' OR sp.season_id=$1::uuid OR (TRIM(COALESCE(py.note,'')) LIKE 'WITHDRAWAL_REQUEST%' AND EXISTS (SELECT 1 FROM stars_ledger sl WHERE sl.user_id=py.user_id AND sl.type='WITHDRAWAL' AND sl.season_id=$1::uuid)))`;
          const counts = await query<{pending:string; review:string; paid:string; failed:string; cancelled:string; pending_stars:string; pending_star_users:string}>(`SELECT COUNT(*) FILTER (WHERE py.status='PENDING')::text AS pending, COUNT(*) FILTER (WHERE py.status='REVIEW')::text AS review, COUNT(*) FILTER (WHERE py.status='PAID')::text AS paid, COUNT(*) FILTER (WHERE py.status='FAILED')::text AS failed, COUNT(*) FILTER (WHERE py.status='CANCELLED')::text AS cancelled, COALESCE(SUM(py.amount) FILTER (WHERE py.kind='STARS' AND py.note LIKE 'WITHDRAWAL_REQUEST%' AND py.status IN ('PENDING','REVIEW')),0)::text AS pending_stars, COUNT(DISTINCT py.user_id) FILTER (WHERE py.kind='STARS' AND py.note LIKE 'WITHDRAWAL_REQUEST%' AND py.status IN ('PENDING','REVIEW'))::text AS pending_star_users FROM payouts py LEFT JOIN spins sp ON sp.id=py.spin_id JOIN users u ON u.id=py.user_id AND u.is_test=FALSE WHERE COALESCE(u.is_test,FALSE)=FALSE AND NOT (py.kind='STARS' AND TRIM(COALESCE(py.note,'')) NOT LIKE 'WITHDRAWAL_REQUEST%') AND ${countSeasonPredicate}`, [seasonId]);
          return Response.json({ ok:true, counts:{ pending:Number(counts.rows[0]?.pending??0), review:Number(counts.rows[0]?.review??0), paid:Number(counts.rows[0]?.paid??0), failed:Number(counts.rows[0]?.failed??0), cancelled:Number(counts.rows[0]?.cancelled??0), pendingStars:Number(counts.rows[0]?.pending_stars??0), pendingStarUsers:Number(counts.rows[0]?.pending_star_users??0) }, payouts:result.rows.map(row=>({ id:row.id,time:row.created_at,username:row.username?`@${row.username.replace(/^@/,"")}`:"—",telegramId:row.telegram_id,prize:isWithdrawalNote(row.note)?"Вывод Stars":row.prize_title?[row.prize_title,row.prize_subtitle].filter(Boolean).join(" · "):"Без привязанного приза",type:payoutTypeLabel(row.kind),amount:row.kind==="STARS"?`${row.amount} ⭐`:`${row.amount} ${row.currency??""}`.trim(),status:row.status==="PENDING"?"Ожидает":row.status==="REVIEW"?"На проверке":row.status==="PAID"?"Выдан":row.status==="FAILED"?"Ошибка":"Отменён",fulfillmentReference:row.fulfillment_reference??undefined,fulfillmentProvider:row.fulfillment_provider })) });
        } catch (error) { console.error("Payouts API failed:",error instanceof Error?error.message:error); return Response.json({ok:false,code:"PAYOUTS_FAILED"},{status:401}); }
      },
      PATCH: async ({ request }) => {
        try {
          const body=await request.json() as {initData?:unknown;id?:unknown;status?:unknown;fulfillmentReference?:unknown;fulfillmentNote?:unknown};
          const admin=await authenticateAdmin(typeof body.initData==="string"?body.initData:"");
          const id=typeof body.id==="string"?body.id:"";
          const nextStatus=typeof body.status==="string"?body.status as Status:"" as Status;
          if(!id||!["PENDING","REVIEW","PAID","FAILED","CANCELLED"].includes(nextStatus)) return Response.json({ok:false,code:"INVALID_INPUT"},{status:400});
          const fulfillmentReference=typeof body.fulfillmentReference==="string"?body.fulfillmentReference:undefined;
          const fulfillmentNote=typeof body.fulfillmentNote==="string"?body.fulfillmentNote:undefined;
          await withTransaction(client=>changePayout(client,admin.id,id,nextStatus,fulfillmentReference,fulfillmentNote));
          return Response.json({ok:true});
        }
        catch(error){ const code=error instanceof Error?error.message:"PAYOUT_UPDATE_FAILED"; return Response.json({ok:false,code},{status:code==="NOT_FOUND"?404:code==="INVALID_TRANSITION"||code==="FULFILLMENT_REFERENCE_REQUIRED"||code==="STARS_PRIZE_NOT_PAYOUT"?409:400}); }
      },
      POST: async ({ request }) => {
        try {
          const body=await request.json() as {initData?:unknown;ids?:unknown;status?:unknown;fulfillmentReference?:unknown;fulfillmentNote?:unknown};
          const admin=await authenticateAdmin(typeof body.initData==="string"?body.initData:"");
          const ids=Array.isArray(body.ids)?body.ids.filter((id):id is string=>typeof id==="string"):[];
          const nextStatus=typeof body.status==="string"?body.status as Status:"" as Status;
          if(!ids.length||!["REVIEW","PAID","FAILED","CANCELLED"].includes(nextStatus)||ids.length>100) return Response.json({ok:false,code:"INVALID_INPUT"},{status:400});
          const reference=typeof body.fulfillmentReference==="string"?body.fulfillmentReference.trim().slice(0,500):"";
          const note=typeof body.fulfillmentNote==="string"?body.fulfillmentNote.trim().slice(0,1000):"";
          if(nextStatus==="PAID"&&!reference) return Response.json({ok:false,code:"BULK_FULFILLMENT_REFERENCE_REQUIRED"},{status:409});
          const uniqueIds=[...new Set(ids)];
          await withTransaction(async client=>{for(const id of uniqueIds) await changePayout(client,admin.id,id,nextStatus,reference,note);});
          return Response.json({ok:true,count:uniqueIds.length});
        }
        catch(error){ const code=error instanceof Error?error.message:"PAYOUT_BULK_FAILED"; return Response.json({ok:false,code},{status:code==="NOT_FOUND"?404:code==="INVALID_TRANSITION"||code==="BULK_FULFILLMENT_REFERENCE_REQUIRED"?409:400}); }
      },
    },
  },
});
