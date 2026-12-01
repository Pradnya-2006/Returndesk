import type { Pool } from "pg";
import { getPool } from "@/db";
import {
  RETURN_REASONS,
  RETURN_RESOLUTIONS,
  RETURN_STATUSES,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
} from "@/lib/validation/requests";

export interface AnalyticsOverviewDTO {
  summary: {
    totalRequests: number;
    openCount: number;
    inReviewCount: number;
    approvedCount: number;
    rejectedCount: number;
    completedCount: number;
    liveCount: number;
    totalRefundAmount: number;
    avgRefundAmount: number;
    approvalRatePct: number;
    avgResolutionHours: number;
    deltas: {
      totalPct: number;
      openPct: number;
      inReviewPct: number;
      approvedPct: number;
      completedPct: number;
      refundPct: number;
    };
  };
  dailyTrend: Array<{
    date: string;
    created: number;
    completed: number;
    refundAmount: number;
  }>;
  byStatus: Array<{
    status: ReturnStatus;
    count: number;
  }>;
  byReason: Array<{
    reason: ReturnReason;
    count: number;
  }>;
  byResolution: Array<{
    resolution: ReturnResolution;
    count: number;
    totalRefundAmount: number;
  }>;
  recentRequests: Array<{
    id: string;
    reference: string;
    customerName: string;
    customerEmail: string;
    itemName: string;
    orderNumber: string;
    status: ReturnStatus;
    reason: ReturnReason;
    resolution: ReturnResolution | null;
    refundAmount: number | null;
    createdAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    requestId: string;
    reference: string;
    customerName: string;
    actorName: string | null;
    eventType: string;
    fromStatus: ReturnStatus | null;
    toStatus: ReturnStatus | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

function calcDeltaPct(current: number, previous: number): number {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export async function getAnalyticsOverview(
  externalPool?: Pool,
  days = 30
): Promise<AnalyticsOverviewDTO> {
  const pool = externalPool ?? getPool();
  const safeDays = Math.min(Math.max(Math.trunc(days), 7), 90);

  const [
    summaryRes,
    trendRes,
    statusRes,
    reasonRes,
    resolutionRes,
    recentReqRes,
    recentActRes,
  ] = await Promise.all([
    pool.query<{
      total_requests: number;
      open_count: number;
      in_review_count: number;
      approved_count: number;
      rejected_count: number;
      completed_count: number;
      live_count: number;
      total_refund_amount: string | number;
      avg_refund_amount: string | number;
      decided_count: number;
      approved_or_completed_count: number;
      avg_resolution_hours: string | number;
      cur_total: number;
      prev_total: number;
      cur_open: number;
      prev_open: number;
      cur_in_review: number;
      prev_in_review: number;
      cur_approved: number;
      prev_approved: number;
      cur_completed: number;
      prev_completed: number;
      cur_refund: string | number;
      prev_refund: string | number;
    }>(
      `SELECT
        COUNT(*)::int AS total_requests,
        COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_count,
        COUNT(*) FILTER (WHERE status = 'IN_REVIEW')::int AS in_review_count,
        COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved_count,
        COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected_count,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count,
        COUNT(*) FILTER (WHERE status IN ('OPEN', 'IN_REVIEW', 'APPROVED'))::int AS live_count,
        COALESCE(SUM(refund_amount), 0)::numeric(12,2) AS total_refund_amount,
        COALESCE(AVG(refund_amount) FILTER (WHERE refund_amount IS NOT NULL), 0)::numeric(12,2) AS avg_refund_amount,
        COUNT(*) FILTER (WHERE status IN ('APPROVED', 'REJECTED', 'COMPLETED'))::int AS decided_count,
        COUNT(*) FILTER (WHERE status IN ('APPROVED', 'COMPLETED'))::int AS approved_or_completed_count,
        COALESCE(
          AVG(EXTRACT(EPOCH FROM (updated_at - created_at)) / 3600.0)
          FILTER (WHERE status IN ('APPROVED', 'REJECTED', 'COMPLETED')),
          0
        )::numeric(10,1) AS avg_resolution_hours,
        COUNT(*) FILTER (WHERE created_at >= now() - make_interval(days => $1))::int AS cur_total,
        COUNT(*) FILTER (
          WHERE created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        )::int AS prev_total,
        COUNT(*) FILTER (WHERE status = 'OPEN' AND created_at >= now() - make_interval(days => $1))::int AS cur_open,
        COUNT(*) FILTER (
          WHERE status = 'OPEN'
            AND created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        )::int AS prev_open,
        COUNT(*) FILTER (WHERE status = 'IN_REVIEW' AND created_at >= now() - make_interval(days => $1))::int AS cur_in_review,
        COUNT(*) FILTER (
          WHERE status = 'IN_REVIEW'
            AND created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        )::int AS prev_in_review,
        COUNT(*) FILTER (WHERE status IN ('APPROVED', 'COMPLETED') AND created_at >= now() - make_interval(days => $1))::int AS cur_approved,
        COUNT(*) FILTER (
          WHERE status IN ('APPROVED', 'COMPLETED')
            AND created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        )::int AS prev_approved,
        COUNT(*) FILTER (WHERE status = 'COMPLETED' AND created_at >= now() - make_interval(days => $1))::int AS cur_completed,
        COUNT(*) FILTER (
          WHERE status = 'COMPLETED'
            AND created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        )::int AS prev_completed,
        COALESCE(SUM(refund_amount) FILTER (WHERE created_at >= now() - make_interval(days => $1)), 0)::numeric(12,2) AS cur_refund,
        COALESCE(SUM(refund_amount) FILTER (
          WHERE created_at >= now() - make_interval(days => $1 * 2)
            AND created_at < now() - make_interval(days => $1)
        ), 0)::numeric(12,2) AS prev_refund
      FROM return_requests
      WHERE deleted_at IS NULL`,
      [safeDays]
    ),

    pool.query<{
      day: string;
      created_count: number;
      completed_count: number;
      refund_amount: string | number;
    }>(
      `WITH days AS (
         SELECT generate_series(
           date_trunc('day', timezone('UTC', now())) - make_interval(days => $1 - 1),
           date_trunc('day', timezone('UTC', now())),
           interval '1 day'
         ) AS day_ts
       )
       SELECT
         to_char(d.day_ts, 'YYYY-MM-DD') AS day,
         COUNT(r.id) FILTER (
           WHERE date_trunc('day', timezone('UTC', r.created_at)) = d.day_ts
         )::int AS created_count,
         COUNT(r.id) FILTER (
           WHERE r.status = 'COMPLETED'
             AND date_trunc('day', timezone('UTC', r.updated_at)) = d.day_ts
         )::int AS completed_count,
         COALESCE(
           SUM(r.refund_amount) FILTER (
             WHERE date_trunc('day', timezone('UTC', r.created_at)) = d.day_ts
           ),
           0
         )::numeric(12,2) AS refund_amount
       FROM days d
       LEFT JOIN return_requests r
         ON r.deleted_at IS NULL
        AND (
          date_trunc('day', timezone('UTC', r.created_at)) = d.day_ts
          OR date_trunc('day', timezone('UTC', r.updated_at)) = d.day_ts
        )
       GROUP BY d.day_ts
       ORDER BY d.day_ts ASC`,
      [safeDays]
    ),

    pool.query<{ status: ReturnStatus; count: number }>(
      `SELECT status, COUNT(*)::int AS count
       FROM return_requests
       WHERE deleted_at IS NULL
       GROUP BY status`
    ),

    pool.query<{ reason: ReturnReason; count: number }>(
      `SELECT reason, COUNT(*)::int AS count
       FROM return_requests
       WHERE deleted_at IS NULL
       GROUP BY reason`
    ),

    pool.query<{
      resolution: ReturnResolution;
      count: number;
      total_refund_amount: string | number;
    }>(
      `SELECT
         resolution,
         COUNT(*)::int AS count,
         COALESCE(SUM(refund_amount), 0)::numeric(12,2) AS total_refund_amount
       FROM return_requests
       WHERE deleted_at IS NULL
         AND resolution IS NOT NULL
       GROUP BY resolution`
    ),

    pool.query<{
      id: string;
      reference: string;
      customer_name: string;
      customer_email: string;
      item_name: string;
      order_number: string;
      status: ReturnStatus;
      reason: ReturnReason;
      resolution: ReturnResolution | null;
      refund_amount: string | number | null;
      created_at: Date | string;
    }>(
      `SELECT
         id, reference, customer_name, customer_email, item_name, order_number,
         status, reason, resolution, refund_amount, created_at
       FROM return_requests
       WHERE deleted_at IS NULL
       ORDER BY created_at DESC, id DESC
       LIMIT 6`
    ),

    pool.query<{
      id: string;
      request_id: string;
      reference: string;
      customer_name: string;
      actor_name: string | null;
      event_type: string;
      from_status: ReturnStatus | null;
      to_status: ReturnStatus | null;
      metadata: Record<string, unknown>;
      created_at: Date | string;
    }>(
      `SELECT
         e.id,
         e.request_id,
         r.reference,
         r.customer_name,
         a.name AS actor_name,
         e.event_type,
         e.from_status,
         e.to_status,
         e.metadata,
         e.created_at
       FROM request_events e
       INNER JOIN return_requests r ON r.id = e.request_id
       LEFT JOIN agents a ON a.id = e.actor_id
       WHERE r.deleted_at IS NULL
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT 12`
    ),
  ]);

  const s = summaryRes.rows[0];
  const decided = Number(s?.decided_count ?? 0);
  const approvedOrCompleted = Number(s?.approved_or_completed_count ?? 0);

  const statusMap = new Map<ReturnStatus, number>();
  for (const row of statusRes.rows) {
    statusMap.set(row.status, Number(row.count));
  }

  const reasonMap = new Map<ReturnReason, number>();
  for (const row of reasonRes.rows) {
    reasonMap.set(row.reason, Number(row.count));
  }

  const resolutionMap = new Map<
    ReturnResolution,
    { count: number; totalRefundAmount: number }
  >();
  for (const row of resolutionRes.rows) {
    resolutionMap.set(row.resolution, {
      count: Number(row.count),
      totalRefundAmount: Number(row.total_refund_amount),
    });
  }

  return {
    summary: {
      totalRequests: Number(s?.total_requests ?? 0),
      openCount: Number(s?.open_count ?? 0),
      inReviewCount: Number(s?.in_review_count ?? 0),
      approvedCount: Number(s?.approved_count ?? 0),
      rejectedCount: Number(s?.rejected_count ?? 0),
      completedCount: Number(s?.completed_count ?? 0),
      liveCount: Number(s?.live_count ?? 0),
      totalRefundAmount: Number(s?.total_refund_amount ?? 0),
      avgRefundAmount: Number(s?.avg_refund_amount ?? 0),
      approvalRatePct:
        decided === 0
          ? 0
          : Number(((approvedOrCompleted / decided) * 100).toFixed(1)),
      avgResolutionHours: Number(s?.avg_resolution_hours ?? 0),
      deltas: {
        totalPct: calcDeltaPct(Number(s?.cur_total ?? 0), Number(s?.prev_total ?? 0)),
        openPct: calcDeltaPct(Number(s?.cur_open ?? 0), Number(s?.prev_open ?? 0)),
        inReviewPct: calcDeltaPct(
          Number(s?.cur_in_review ?? 0),
          Number(s?.prev_in_review ?? 0)
        ),
        approvedPct: calcDeltaPct(
          Number(s?.cur_approved ?? 0),
          Number(s?.prev_approved ?? 0)
        ),
        completedPct: calcDeltaPct(
          Number(s?.cur_completed ?? 0),
          Number(s?.prev_completed ?? 0)
        ),
        refundPct: calcDeltaPct(
          Number(s?.cur_refund ?? 0),
          Number(s?.prev_refund ?? 0)
        ),
      },
    },
    dailyTrend: trendRes.rows.map((r) => ({
      date: r.day,
      created: Number(r.created_count),
      completed: Number(r.completed_count),
      refundAmount: Number(r.refund_amount),
    })),
    byStatus: RETURN_STATUSES.map((status) => ({
      status,
      count: statusMap.get(status) ?? 0,
    })),
    byReason: RETURN_REASONS.map((reason) => ({
      reason,
      count: reasonMap.get(reason) ?? 0,
    })),
    byResolution: RETURN_RESOLUTIONS.map((resolution) => ({
      resolution,
      count: resolutionMap.get(resolution)?.count ?? 0,
      totalRefundAmount: resolutionMap.get(resolution)?.totalRefundAmount ?? 0,
    })),
    recentRequests: recentReqRes.rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      customerName: r.customer_name,
      customerEmail: r.customer_email,
      itemName: r.item_name,
      orderNumber: r.order_number,
      status: r.status,
      reason: r.reason,
      resolution: r.resolution,
      refundAmount:
        r.refund_amount === null || r.refund_amount === undefined
          ? null
          : Number(r.refund_amount),
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : new Date(r.created_at).toISOString(),
    })),
    recentActivity: recentActRes.rows.map((e) => ({
      id: e.id,
      requestId: e.request_id,
      reference: e.reference,
      customerName: e.customer_name,
      actorName: e.actor_name,
      eventType: e.event_type,
      fromStatus: e.from_status,
      toStatus: e.to_status,
      metadata: e.metadata ?? {},
      createdAt:
        e.created_at instanceof Date
          ? e.created_at.toISOString()
          : new Date(e.created_at).toISOString(),
    })),
  };
}
