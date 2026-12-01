import {
  REASON_LABELS,
  RESOLUTION_LABELS,
  STATUS_LABELS,
  type ReturnReason,
  type ReturnResolution,
  type ReturnStatus,
} from "@/lib/validation/requests";

const STATUS_STYLES: Record<
  ReturnStatus,
  { badge: string; dot: string }
> = {
  OPEN: {
    badge: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-500",
  },
  IN_REVIEW: {
    badge: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  APPROVED: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  REJECTED: {
    badge: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
  },
  COMPLETED: {
    badge: "bg-teal-50 text-teal-800 border-teal-200",
    dot: "bg-teal-600",
  },
};

export function StatusBadge({
  status,
  className = "",
}: {
  status: ReturnStatus;
  className?: string;
}) {
  const style = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style.badge} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
      />
      <span>{STATUS_LABELS[status]}</span>
    </span>
  );
}

export function ReasonBadge({ reason }: { reason: ReturnReason }) {
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap">
      {REASON_LABELS[reason]}
    </span>
  );
}

export function ResolutionBadge({
  resolution,
}: {
  resolution: ReturnResolution;
}) {
  const styles: Record<ReturnResolution, string> = {
    REFUND: "border-indigo-200 bg-indigo-50 text-indigo-700",
    REPLACEMENT: "border-sky-200 bg-sky-50 text-sky-700",
    STORE_CREDIT: "border-violet-200 bg-violet-50 text-violet-700",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[resolution]}`}
    >
      {RESOLUTION_LABELS[resolution]}
    </span>
  );
}
