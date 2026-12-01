"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Clock,
  DollarSign,
  Inbox,
  Plus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch, getErrorMessage } from "@/lib/api/client";
import type { AnalyticsOverviewDTO } from "@/lib/services/analytics";
import {
  formatCurrency,
  formatDateShort,
  formatRelativeTime,
} from "@/lib/format";
import { STATUS_LABELS } from "@/lib/validation/requests";
import { ReasonBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/States";
import {
  ReasonsBarChart,
  ReturnsTrendChart,
  StatusDonutChart,
} from "@/components/analytics/AnalyticsCharts";

function DeltaPill({ pct }: { pct: number }) {
  const positive = pct > 0;
  const negative = pct < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
        positive
          ? "bg-emerald-50 text-emerald-700"
          : negative
            ? "bg-rose-50 text-rose-700"
            : "bg-slate-100 text-slate-600"
      }`}
    >
      {positive && <TrendingUp className="h-3 w-3" aria-hidden="true" />}
      {negative && <TrendingDown className="h-3 w-3" aria-hidden="true" />}
      {pct > 0 ? `+${pct}%` : `${pct}%`}
    </span>
  );
}

export default function OverviewPage() {
  const [data, setData] = useState<AnalyticsOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsOverviewDTO>(
        "/api/analytics/overview?days=30"
      );
      setData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Operations Overview
        </h1>
        <ErrorBanner
          title="Could not load dashboard metrics"
          message={error}
          onRetry={() => void loadOverview()}
        />
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Skeleton className="h-72 w-full rounded-xl lg:col-span-7" />
          <Skeleton className="h-72 w-full rounded-xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  const { summary } = data;

  const statCards = [
    {
      label: "Total Active",
      value: String(summary.totalRequests),
      delta: summary.deltas.totalPct,
      href: "/requests",
      sub: "vs prior 30d",
    },
    {
      label: "Open",
      value: String(summary.openCount),
      delta: summary.deltas.openPct,
      href: "/requests?status=OPEN",
      sub: "Awaiting triage",
    },
    {
      label: "In Review",
      value: String(summary.inReviewCount),
      delta: summary.deltas.inReviewPct,
      href: "/requests?status=IN_REVIEW",
      sub: "Being inspected",
    },
    {
      label: "Approved",
      value: String(summary.approvedCount),
      delta: summary.deltas.approvedPct,
      href: "/requests?status=APPROVED",
      sub: "Pending closeout",
    },
    {
      label: "Completed",
      value: String(summary.completedCount),
      delta: summary.deltas.completedPct,
      href: "/requests?status=COMPLETED",
      sub: `${summary.approvalRatePct}% approval rate`,
    },
    {
      label: "Total Refunds",
      value: formatCurrency(summary.totalRefundAmount),
      delta: summary.deltas.refundPct,
      href: "/analytics",
      sub: `Avg ${formatCurrency(summary.avgRefundAmount)}`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Operations Overview
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Live RMA queue health, 30-day volume trends, and recent desk
            activity from PostgreSQL.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/requests?status=OPEN"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            Triage Open ({summary.openCount})
          </Link>
          <Link
            href="/requests/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New Request
          </Link>
        </div>
      </div>

      {/* 6 Stat Cards */}
      <section aria-label="Key metrics">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {statCards.map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className="group rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition-colors hover:border-indigo-200 hover:bg-indigo-50/20"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {card.label}
                </span>
                <DeltaPill pct={card.delta} />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">{card.sub}</p>
            </Link>
          ))}
        </div>
      </section>

      {summary.totalRequests === 0 ? (
        <EmptyState
          title="Your returns desk is empty"
          description="Create a new return request or run npm run db:seed to load realistic historical RMA data."
          action={
            <Link
              href="/requests/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Return Request
            </Link>
          }
        />
      ) : (
        <>
          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    30-Day Return Volume
                  </h2>
                  <p className="text-xs text-slate-500">
                    Daily requests created vs completed
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-indigo-600" />
                    Created
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-teal-600" />
                    Completed
                  </span>
                </div>
              </div>
              <ReturnsTrendChart data={data.dailyTrend} height={235} />
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Status Distribution
                </h2>
                <p className="text-xs text-slate-500">
                  Current snapshot across all active requests
                </p>
              </div>
              <StatusDonutChart data={data.byStatus} />
            </section>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Reasons Chart */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Returns by Reason
                </h2>
                <p className="text-xs text-slate-500">
                  Top root causes reported by customers
                </p>
              </div>
              <ReasonsBarChart data={data.byReason} height={220} />
            </section>

            {/* Quick Actions + Activity */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Recent Activity & Quick Actions
                  </h2>
                  <p className="text-xs text-slate-500">
                    Latest audit events persisted in PostgreSQL
                  </p>
                </div>
                <Link
                  href="/analytics"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Deep analytics
                </Link>
              </div>

              <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Link
                  href="/requests?status=IN_REVIEW"
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Decide In Review ({summary.inReviewCount})
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                </Link>
                <Link
                  href="/requests?status=APPROVED"
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  <span className="flex items-center gap-1.5">
                    <DollarSign className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Settle Approved ({summary.approvedCount})
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                </Link>
                <Link
                  href="/requests/new"
                  className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <span>Raise New RMA</span>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <ul className="divide-y divide-slate-100">
                {data.recentActivity.slice(0, 5).map((ev) => (
                  <li key={ev.id} className="py-2">
                    <Link
                      href={`/requests/${ev.requestId}`}
                      className="flex items-center justify-between gap-3 rounded-md px-1 py-0.5 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-900">
                          <span className="font-mono text-indigo-600">
                            {ev.reference}
                          </span>{" "}
                          {ev.eventType === "CREATED" && "opened by agent"}
                          {ev.eventType === "STATUS_CHANGED" &&
                            `moved ${ev.fromStatus ? STATUS_LABELS[ev.fromStatus] : ""} → ${ev.toStatus ? STATUS_LABELS[ev.toStatus] : ""}`}
                          {ev.eventType === "DETAILS_UPDATED" &&
                            "details updated"}
                          {ev.eventType === "NOTE_ADDED" && "note appended"}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {ev.customerName}
                          {ev.actorName ? ` · ${ev.actorName}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {formatRelativeTime(ev.createdAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Recent Requests Table */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Return Requests
                </h2>
                <p className="text-xs text-slate-500">
                  Newest submissions across the online store
                </p>
              </div>
              <Link
                href="/requests"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label="Recent return requests"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Reference
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Customer
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Item & Order
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Reason
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                      Created
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link
                          href={`/requests/${req.id}`}
                          className="font-mono font-semibold text-indigo-600 hover:underline"
                        >
                          {req.reference}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {req.customerName}
                      </td>
                      <td className="px-4 py-3">
                        <p className="max-w-xs truncate text-slate-800">
                          {req.itemName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {req.orderNumber}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <ReasonBadge reason={req.reason} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-slate-500">
                        {formatDateShort(req.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
