"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, getErrorMessage } from "@/lib/api/client";
import type { AnalyticsOverviewDTO } from "@/lib/services/analytics";
import { formatCurrency } from "@/lib/format";
import {
  REASON_LABELS,
  RESOLUTION_LABELS,
  STATUS_LABELS,
} from "@/lib/validation/requests";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import {
  ReasonsBarChart,
  ResolutionBarChart,
  ReturnsTrendChart,
  StatusDonutChart,
} from "@/components/analytics/AnalyticsCharts";

export default function AnalyticsPage() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<AnalyticsOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsOverviewDTO>(
        `/api/analytics/overview?days=${days}`
      );
      setData(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Returns Analytics
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            SQL-aggregated throughput, approval rate, refund exposure, and root
            cause distribution.
          </p>
        </div>

        <div
          role="group"
          aria-label="Analytics time window"
          className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
        >
          {([7, 30, 90] as const).map((windowDays) => (
            <button
              key={windowDays}
              type="button"
              aria-pressed={days === windowDays}
              onClick={() => setDays(windowDays)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                days === windowDays
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {windowDays}d
            </button>
          ))}
        </div>
      </div>

      {error && (
        <ErrorBanner
          title="Could not load analytics"
          message={error}
          onRetry={() => void loadAnalytics()}
        />
      )}

      {loading && !error && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      )}

      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium text-slate-500">
                Live Active Requests
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {data.summary.liveCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Open + In Review + Approved
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium text-slate-500">
                Approval Rate
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {data.summary.approvalRatePct}%
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Of decided requests
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium text-slate-500">
                Avg Handling Time
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {data.summary.avgResolutionHours}h
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Created to last decision update
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <p className="text-xs font-medium text-slate-500">
                Total Refund Exposure
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                {formatCurrency(data.summary.totalRefundAmount)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Avg {formatCurrency(data.summary.avgRefundAmount)} per refund
              </p>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {days}-Day Daily Returns Trend
                </h2>
                <p className="text-xs text-slate-500">
                  Requests opened vs settled per UTC day
                </p>
              </div>
            </div>
            <ReturnsTrendChart data={data.dailyTrend} height={270} />
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Resolution Mix
              </h2>
              <p className="mb-3 text-xs text-slate-500">
                Breakdown across Refund, Replacement, and Store Credit
              </p>
              <ResolutionBarChart data={data.byResolution} height={220} />
              <div className="mt-4 overflow-x-auto border-t border-slate-100 pt-3">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500">
                    <tr>
                      <th scope="col" className="py-1 font-medium">
                        Resolution
                      </th>
                      <th scope="col" className="py-1 text-right font-medium">
                        Count
                      </th>
                      <th scope="col" className="py-1 text-right font-medium">
                        Refund Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.byResolution.map((r) => (
                      <tr key={r.resolution}>
                        <td className="py-1.5 font-medium text-slate-800">
                          {RESOLUTION_LABELS[r.resolution]}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-slate-700">
                          {r.count}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-slate-900">
                          {r.resolution === "REFUND"
                            ? formatCurrency(r.totalRefundAmount)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Status & Reason Breakdown
              </h2>
              <p className="mb-4 text-xs text-slate-500">
                Current active queue distribution and root causes
              </p>
              <StatusDonutChart data={data.byStatus} />
              <div className="mt-5 border-t border-slate-100 pt-4">
                <ReasonsBarChart data={data.byReason} height={190} />
              </div>
              <p className="sr-only">
                Reasons:{" "}
                {data.byReason
                  .map((r) => `${REASON_LABELS[r.reason]} ${r.count}`)
                  .join(", ")}
                . Statuses:{" "}
                {data.byStatus
                  .map((s) => `${STATUS_LABELS[s.status]} ${s.count}`)
                  .join(", ")}
              </p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
