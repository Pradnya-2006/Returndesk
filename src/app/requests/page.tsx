"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { apiFetch, getErrorMessage } from "@/lib/api/client";
import { formatCurrency, formatDateShort } from "@/lib/format";
import {
  ALLOWED_TRANSITIONS,
  REASON_LABELS,
  RETURN_REASONS,
  RETURN_STATUSES,
  STATUS_LABELS,
  isRequestDeletable,
  type ReturnReason,
  type ReturnStatus,
  type SortableColumn,
} from "@/lib/validation/requests";
import type { ReturnRequestDTO, StatusCounts } from "@/lib/services/types";
import {
  ReasonBadge,
  ResolutionBadge,
  StatusBadge,
} from "@/components/ui/StatusBadge";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { useDesk } from "@/components/layout/DeskContext";
import {
  ApproveRequestDialog,
  ConfirmTransitionDialog,
  RemoveRequestDialog,
} from "@/components/requests/RequestActionDialogs";

interface ListMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: StatusCounts;
}

const VALID_SORTS: readonly SortableColumn[] = [
  "createdAt",
  "updatedAt",
  "reference",
  "customerName",
  "status",
  "reason",
  "quantity",
  "refundAmount",
];

function parseSort(raw: string | null): SortableColumn {
  return VALID_SORTS.includes(raw as SortableColumn)
    ? (raw as SortableColumn)
    : "createdAt";
}

export default function RequestsListPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const { refreshShellData } = useDesk();

  const urlQ = searchParams.get("q") ?? "";
  const urlStatus = (searchParams.get("status") ?? "") as ReturnStatus | "";
  const urlReason = (searchParams.get("reason") ?? "") as ReturnReason | "";
  const urlSort = parseSort(searchParams.get("sort"));
  const urlOrder = searchParams.get("order") === "asc" ? "asc" : "desc";
  const urlPage = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const urlPageSize = Math.min(
    100,
    Math.max(5, Number(searchParams.get("pageSize") ?? "15") || 15)
  );

  const [searchInput, setSearchInput] = useState(urlQ);
  const [items, setItems] = useState<ReturnRequestDTO[]>([]);
  const [meta, setMeta] = useState<ListMeta>({
    total: 0,
    page: urlPage,
    pageSize: urlPageSize,
    totalPages: 1,
    statusCounts: {
      all: 0,
      OPEN: 0,
      IN_REVIEW: 0,
      APPROVED: 0,
      REJECTED: 0,
      COMPLETED: 0,
    },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<{
    id: string;
    top: number;
    right: number;
    openUp: boolean;
  } | null>(null);
  const [approveTarget, setApproveTarget] = useState<ReturnRequestDTO | null>(
    null
  );
  const [transitionTarget, setTransitionTarget] = useState<{
    request: ReturnRequestDTO;
    to: "IN_REVIEW" | "REJECTED" | "COMPLETED";
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ReturnRequestDTO | null>(
    null
  );

  const menuContainerRef = useRef<HTMLDivElement>(null);

  // Sync local search input when URL changes externally (e.g. top-bar search or Clear)
  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  const updateUrlParams = useCallback(
    (patch: Record<string, string | number | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined || v === "" || (k === "page" && Number(v) === 1)) {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      const qs = next.toString();
      router.replace(qs ? `/requests?${qs}` : "/requests", { scroll: false });
    },
    [router, searchParams]
  );

  // Debounce search input -> URL (300ms; never fires per keystroke)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlQ) return;
    const timer = setTimeout(() => {
      updateUrlParams({ q: trimmed || undefined, page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, urlQ, updateUrlParams]);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (urlQ) params.set("q", urlQ);
      if (urlStatus) params.set("status", urlStatus);
      if (urlReason) params.set("reason", urlReason);
      params.set("sort", urlSort);
      params.set("order", urlOrder);
      params.set("page", String(urlPage));
      params.set("pageSize", String(urlPageSize));

      const res = await apiFetch<ReturnRequestDTO[], ListMeta>(
        `/api/requests?${params.toString()}`
      );
      setItems(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [urlOrder, urlPage, urlPageSize, urlQ, urlReason, urlSort, urlStatus]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  // Close row action dropdown on outside click, Escape, scroll, or resize
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    const onViewportChange = () => setOpenMenu(null);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [openMenu]);

  const handleSortToggle = (col: SortableColumn) => {
    if (urlSort === col) {
      updateUrlParams({
        order: urlOrder === "asc" ? "desc" : "asc",
        page: 1,
      });
    } else {
      updateUrlParams({
        sort: col,
        order: col === "createdAt" || col === "refundAmount" ? "desc" : "asc",
        page: 1,
      });
    }
  };

  const clearAllFilters = () => {
    setSearchInput("");
    router.replace("/requests", { scroll: false });
  };

  const hasFilters = Boolean(urlQ || urlStatus || urlReason);

  const handleMutationSuccess = async (msg: string) => {
    toast.success(msg);
    await Promise.all([fetchRequests(), refreshShellData()]);
  };

  const renderSortButton = (col: SortableColumn, label: string) => {
    const active = urlSort === col;
    const Icon = !active
      ? ArrowUpDown
      : urlOrder === "asc"
        ? ArrowUp
        : ArrowDown;

    return (
      <button
        type="button"
        onClick={() => handleSortToggle(col)}
        className="group inline-flex w-full items-center gap-1.5 px-3 py-2.5 text-left text-xs font-semibold tracking-wide text-slate-600 transition-colors hover:text-slate-900"
      >
        <span>{label}</span>
        <Icon
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 ${
            active
              ? "text-indigo-600"
              : "text-slate-400 opacity-60 group-hover:opacity-100"
          }`}
        />
      </button>
    );
  };

  const renderActionMenu = (req: ReturnRequestDTO) => {
    const allowedNext = ALLOWED_TRANSITIONS[req.status];
    const canDelete = isRequestDeletable(req.status);
    const isOpen = openMenu?.id === req.id;

    const toggleMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (isOpen) {
        setOpenMenu(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 210 && rect.top > 210;
      setOpenMenu({
        id: req.id,
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        right: Math.max(12, window.innerWidth - rect.right),
        openUp,
      });
    };

    return (
      <div
        ref={isOpen ? menuContainerRef : undefined}
        className="relative inline-flex justify-end"
      >
        <button
          type="button"
          aria-label={`Actions for ${req.reference}`}
          aria-expanded={isOpen}
          onClick={toggleMenu}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-slate-500 transition-colors hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>

        {isOpen && openMenu && (
          <div
            style={{
              top: openMenu.top,
              right: openMenu.right,
              transform: openMenu.openUp ? "translateY(-100%)" : undefined,
            }}
            className="fixed z-50 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <Link
              href={`/requests/${req.id}`}
              onClick={() => setOpenMenu(null)}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              View details
            </Link>

            {allowedNext.includes("IN_REVIEW") && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setTransitionTarget({ request: req, to: "IN_REVIEW" });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-indigo-700 hover:bg-indigo-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Review
              </button>
            )}

            {allowedNext.includes("APPROVED") && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setApproveTarget(req);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Approve…
              </button>
            )}

            {allowedNext.includes("REJECTED") && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setTransitionTarget({ request: req, to: "REJECTED" });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Reject…
              </button>
            )}

            {allowedNext.includes("COMPLETED") && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setTransitionTarget({ request: req, to: "COMPLETED" });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-teal-700 hover:bg-teal-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Mark Completed
              </button>
            )}

            {canDelete && (
              <>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setRemoveTarget(req);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove from Desk
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            {urlStatus
              ? `${STATUS_LABELS[urlStatus]} Return Requests`
              : "Return Requests"}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Search, filter, sort, and progress customer RMA tickets through the
            returns desk.
          </p>
        </div>
        <Link
          href="/requests/new"
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New Request
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <search className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label htmlFor="requests-search" className="visually-hidden">
              Search by customer, order number, or reference
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                id="requests-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search customer, email, order #, or RD-2026-…"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="filter-status" className="visually-hidden">
              Filter by status
            </label>
            <select
              id="filter-status"
              value={urlStatus}
              onChange={(e) =>
                updateUrlParams({
                  status: e.target.value || undefined,
                  page: 1,
                })
              }
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-indigo-500"
            >
              <option value="">All statuses ({meta.statusCounts.all})</option>
              {RETURN_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]} ({meta.statusCounts[st]})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="filter-reason" className="visually-hidden">
              Filter by return reason
            </label>
            <select
              id="filter-reason"
              value={urlReason}
              onChange={(e) =>
                updateUrlParams({
                  reason: e.target.value || undefined,
                  page: 1,
                })
              }
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-indigo-500"
            >
              <option value="">All reasons</option>
              {RETURN_REASONS.map((rs) => (
                <option key={rs} value={rs}>
                  {REASON_LABELS[rs]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
            <label htmlFor="page-size" className="visually-hidden">
              Rows per page
            </label>
            <select
              id="page-size"
              value={urlPageSize}
              onChange={(e) =>
                updateUrlParams({
                  pageSize: Number(e.target.value),
                  page: 1,
                })
              }
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500"
            >
              {[10, 15, 25, 50].map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>
      </search>

      {error && (
        <ErrorBanner
          title="Could not load return requests"
          message={error}
          onRetry={() => void fetchRequests()}
        />
      )}

      {/* Loading Skeletons */}
      {loading && !error && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-4">
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
              >
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-5 w-44" />
                <Skeleton className="hidden h-5 w-36 sm:block" />
                <Skeleton className="h-6 w-24 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          title={
            hasFilters
              ? "No requests match these filters"
              : "No return requests yet"
          }
          description={
            hasFilters
              ? "Try broadening your search query or clearing the active status and reason filters."
              : "Raise your first return merchandise authorization request to begin tracking returns."
          }
          action={
            hasFilters ? (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </button>
            ) : (
              <Link
                href="/requests/new"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create return request
              </Link>
            )
          }
        />
      )}

      {/* Results: Desktop Table (>=768px) + Mobile Stacked Cards (<768px) */}
      {!loading && !error && items.length > 0 && (
        <>
          {/* Mobile Sort Bar */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 md:hidden">
            <label htmlFor="mobile-sort" className="text-xs font-medium text-slate-600">
              Sort by
            </label>
            <div className="flex items-center gap-2">
              <select
                id="mobile-sort"
                value={urlSort}
                onChange={(e) =>
                  updateUrlParams({
                    sort: e.target.value,
                    page: 1,
                  })
                }
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
              >
                <option value="createdAt">Created date</option>
                <option value="reference">Reference</option>
                <option value="customerName">Customer</option>
                <option value="status">Status</option>
                <option value="reason">Reason</option>
                <option value="quantity">Quantity</option>
                <option value="refundAmount">Refund</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  updateUrlParams({
                    order: urlOrder === "asc" ? "desc" : "asc",
                    page: 1,
                  })
                }
                aria-label={`Sort order ${urlOrder === "asc" ? "ascending" : "descending"}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
              >
                {urlOrder === "asc" ? (
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Stacked Cards (<768px) */}
          <ul className="space-y-3 md:hidden">
            {items.map((req) => (
              <li
                key={req.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/requests/${req.id}`}
                      className="font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      {req.reference}
                    </Link>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                      {req.customerName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {req.customerEmail}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={req.status} />
                    {renderActionMenu(req)}
                  </div>
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3 text-xs">
                  <p className="font-medium text-slate-800">
                    {req.itemName}{" "}
                    <span className="text-slate-500">× {req.quantity}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-slate-600">
                      {req.orderNumber}
                    </span>
                    <ReasonBadge reason={req.reason} />
                    {req.resolution && (
                      <ResolutionBadge resolution={req.resolution} />
                    )}
                    {req.refundAmount !== null && (
                      <span className="font-medium tabular-nums text-slate-900">
                        {formatCurrency(req.refundAmount)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{formatDateShort(req.createdAt)}</span>
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    {req.noteCount ?? 0} notes
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {/* Desktop Semantic Table (>=768px) */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs md:block">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="requests-table-caption"
              className="overflow-x-auto"
            >
              <table className="w-full min-w-[880px] border-collapse text-left text-sm">
                <caption
                  id="requests-table-caption"
                  className="visually-hidden"
                >
                  Return merchandise authorization requests
                </caption>
                <thead className="border-b border-slate-200 bg-slate-50/80">
                  <tr>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "reference"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("reference", "Reference")}
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "customerName"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("customerName", "Customer")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2.5 text-xs font-semibold tracking-wide text-slate-600"
                    >
                      Order & Item
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "reason"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("reason", "Reason")}
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "status"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("status", "Status")}
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "refundAmount"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("refundAmount", "Resolution")}
                    </th>
                    <th
                      scope="col"
                      aria-sort={
                        urlSort === "createdAt"
                          ? urlOrder === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className="p-0"
                    >
                      {renderSortButton("createdAt", "Created")}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2.5 text-right text-xs font-semibold tracking-wide text-slate-600"
                    >
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((req) => (
                    <tr
                      key={req.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <Link
                          href={`/requests/${req.id}`}
                          className="font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                        >
                          {req.reference}
                        </Link>
                        {(req.noteCount ?? 0) > 0 && (
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                            <MessageSquare
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">{req.noteCount}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <p className="font-medium text-slate-900">
                          {req.customerName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {req.customerEmail}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-middle">
                        <p className="max-w-xs truncate font-medium text-slate-800">
                          {req.itemName}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-slate-500">
                          {req.orderNumber} · Qty {req.quantity}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <ReasonBadge reason={req.reason} />
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        {req.resolution ? (
                          <div className="flex items-center gap-2">
                            <ResolutionBadge resolution={req.resolution} />
                            {req.refundAmount !== null && (
                              <span className="text-xs font-semibold tabular-nums text-slate-900">
                                {formatCurrency(req.refundAmount)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 align-middle text-xs whitespace-nowrap tabular-nums text-slate-600">
                        {formatDateShort(req.createdAt)}
                      </td>
                      <td className="px-3 py-3 text-right align-middle whitespace-nowrap">
                        {renderActionMenu(req)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 sm:flex-row">
            <p className="tabular-nums">
              Showing{" "}
              <span className="font-semibold text-slate-900">
                {(meta.page - 1) * meta.pageSize + 1}
              </span>
              –
              <span className="font-semibold text-slate-900">
                {Math.min(meta.page * meta.pageSize, meta.total)}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-900">{meta.total}</span>{" "}
              requests
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => updateUrlParams({ page: meta.page - 1 })}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </button>
              <span className="px-2 font-medium tabular-nums text-slate-800">
                Page {meta.page} of {meta.totalPages}
              </span>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => updateUrlParams({ page: meta.page + 1 })}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Action Modals */}
      <ApproveRequestDialog
        request={approveTarget}
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        onSuccess={(updated) => {
          void handleMutationSuccess(
            `Approved ${updated.reference} (${updated.resolution})`
          );
        }}
      />

      <ConfirmTransitionDialog
        request={transitionTarget?.request ?? null}
        targetStatus={transitionTarget?.to ?? null}
        open={Boolean(transitionTarget)}
        onClose={() => setTransitionTarget(null)}
        onSuccess={(updated) => {
          void handleMutationSuccess(
            `${updated.reference} moved to ${STATUS_LABELS[updated.status]}`
          );
        }}
      />

      <RemoveRequestDialog
        request={removeTarget}
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onSuccess={(removed) => {
          void handleMutationSuccess(`Removed ${removed.reference} from desk`);
        }}
      />
    </div>
  );
}
