"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  REASON_LABELS,
  RESOLUTION_LABELS,
  STATUS_LABELS,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
} from "@/lib/validation/requests";
import { formatCurrency } from "@/lib/format";

const STATUS_COLORS: Record<ReturnStatus, string> = {
  OPEN: "#3b82f6",
  IN_REVIEW: "#f59e0b",
  APPROVED: "#10b981",
  REJECTED: "#f43f5e",
  COMPLETED: "#0d9488",
};

const RESOLUTION_COLORS: Record<ReturnResolution, string> = {
  REFUND: "#4f46e5",
  REPLACEMENT: "#0284c7",
  STORE_CREDIT: "#7c3aed",
};

function formatAxisDate(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  return `${month}/${day}`;
}

export function ReturnsTrendChart({
  data,
  height = 240,
}: {
  data: Array<{ date: string; created: number; completed: number }>;
  height?: number;
}) {
  return (
    <figure className="w-full">
      <figcaption className="visually-hidden">
        Daily created and completed return requests over time
      </figcaption>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
          >
            <defs>
              <linearGradient id="rdCreatedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.18} />
                <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="rdCompletedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#0d9488" stopOpacity={0.15} />
                <stop offset="95%" stopColor="#0d9488" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatAxisDate}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#ffffff",
                borderColor: "#e2e8f0",
                borderRadius: "10px",
                fontSize: "12px",
                boxShadow: "0 8px 20px rgba(15, 23, 42, 0.08)",
              }}
              labelFormatter={(label) => `Date: ${label}`}
            />
            <Area
              type="monotone"
              dataKey="created"
              name="Created"
              stroke="#4f46e5"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#rdCreatedGrad)"
            />
            <Area
              type="monotone"
              dataKey="completed"
              name="Completed"
              stroke="#0d9488"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#rdCompletedGrad)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function StatusDonutChart({
  data,
}: {
  data: Array<{ status: ReturnStatus; count: number }>;
}) {
  const total = data.reduce((acc, item) => acc + item.count, 0);

  return (
    <figure className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <figcaption className="visually-hidden">
        Distribution of return requests across workflow statuses
      </figcaption>
      <div className="relative mx-auto h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={total > 0 ? data : [{ status: "OPEN", count: 1 }]}
              dataKey="count"
              nameKey="status"
              innerRadius={52}
              outerRadius={74}
              paddingAngle={total > 0 ? 2 : 0}
              stroke="none"
            >
              {total > 0 ? (
                data.map((entry) => (
                  <Cell
                    key={entry.status}
                    fill={STATUS_COLORS[entry.status]}
                  />
                ))
              ) : (
                <Cell fill="#e2e8f0" />
              )}
            </Pie>
            {total > 0 && (
              <Tooltip
                formatter={(value, name) => [
                  value,
                  STATUS_LABELS[name as ReturnStatus] ?? name,
                ]}
                contentStyle={{
                  backgroundColor: "#ffffff",
                  borderColor: "#e2e8f0",
                  borderRadius: "10px",
                  fontSize: "12px",
                }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-semibold tabular-nums text-slate-900">
            {total}
          </span>
          <span className="text-[11px] text-slate-500">Total</span>
        </div>
      </div>

      <ul className="flex-1 space-y-2">
        {data.map((item) => {
          const pct = total === 0 ? 0 : Math.round((item.count / total) * 100);
          return (
            <li
              key={item.status}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-2 text-slate-700">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: STATUS_COLORS[item.status] }}
                />
                <span>{STATUS_LABELS[item.status]}</span>
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {item.count}{" "}
                <span className="font-normal text-slate-400">({pct}%)</span>
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

export function ReasonsBarChart({
  data,
  height = 220,
}: {
  data: Array<{ reason: ReturnReason; count: number }>;
  height?: number;
}) {
  const formatted = data.map((d) => ({
    ...d,
    label: REASON_LABELS[d.reason],
  }));

  return (
    <figure className="w-full">
      <figcaption className="visually-hidden">
        Return request counts grouped by customer return reason
      </figcaption>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={formatted}
            layout="vertical"
            margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#e2e8f0"
              horizontal={false}
            />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={110}
              tick={{ fontSize: 11, fill: "#334155" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#ffffff",
                borderColor: "#e2e8f0",
                borderRadius: "10px",
                fontSize: "12px",
              }}
            />
            <Bar
              dataKey="count"
              name="Requests"
              fill="#4f46e5"
              radius={[0, 6, 6, 0]}
              barSize={18}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function ResolutionBarChart({
  data,
  height = 220,
}: {
  data: Array<{
    resolution: ReturnResolution;
    count: number;
    totalRefundAmount: number;
  }>;
  height?: number;
}) {
  const formatted = data.map((d) => ({
    ...d,
    label: RESOLUTION_LABELS[d.resolution],
  }));

  return (
    <figure className="w-full">
      <figcaption className="visually-hidden">
        Approved and completed requests grouped by resolution type
      </figcaption>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={formatted}
            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#e2e8f0"
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#334155" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(value, _name, item) => {
                const refund = item?.payload?.totalRefundAmount ?? 0;
                return [
                  `${value} requests${refund > 0 ? ` (${formatCurrency(refund)})` : ""}`,
                  "Volume",
                ];
              }}
              contentStyle={{
                backgroundColor: "#ffffff",
                borderColor: "#e2e8f0",
                borderRadius: "10px",
                fontSize: "12px",
              }}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={36}>
              {formatted.map((entry) => (
                <Cell
                  key={entry.resolution}
                  fill={RESOLUTION_COLORS[entry.resolution]}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
