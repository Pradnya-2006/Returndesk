"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Bell,
  ChevronRight,
  CircleCheck,
  Clock,
  HelpCircle,
  Inbox,
  LayoutDashboard,
  ListFilter,
  Menu,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { useDesk } from "./DeskContext";
import { formatRelativeTime, getInitials } from "@/lib/format";
import { STATUS_LABELS, type ReturnStatus } from "@/lib/validation/requests";

interface NavLinkItem {
  label: string;
  href: string;
  match: (pathname: string, statusParam: string | null) => boolean;
  icon: typeof LayoutDashboard;
  countKey?: keyof ReturnType<typeof useDesk>["statusCounts"];
  dotClass?: string;
}

const PRIMARY_NAV: NavLinkItem[] = [
  {
    label: "Overview",
    href: "/",
    match: (p) => p === "/",
    icon: LayoutDashboard,
  },
  {
    label: "All Requests",
    href: "/requests",
    match: (p, s) => p === "/requests" && !s,
    icon: ListFilter,
    countKey: "all",
  },
  {
    label: "Open",
    href: "/requests?status=OPEN",
    match: (p, s) => p === "/requests" && s === "OPEN",
    icon: Inbox,
    countKey: "OPEN",
    dotClass: "bg-blue-500",
  },
  {
    label: "In Review",
    href: "/requests?status=IN_REVIEW",
    match: (p, s) => p === "/requests" && s === "IN_REVIEW",
    icon: Clock,
    countKey: "IN_REVIEW",
    dotClass: "bg-amber-500",
  },
  {
    label: "Approved",
    href: "/requests?status=APPROVED",
    match: (p, s) => p === "/requests" && s === "APPROVED",
    icon: CircleCheck,
    countKey: "APPROVED",
    dotClass: "bg-emerald-500",
  },
  {
    label: "Rejected",
    href: "/requests?status=REJECTED",
    match: (p, s) => p === "/requests" && s === "REJECTED",
    icon: XCircle,
    countKey: "REJECTED",
    dotClass: "bg-rose-500",
  },
  {
    label: "Completed",
    href: "/requests?status=COMPLETED",
    match: (p, s) => p === "/requests" && s === "COMPLETED",
    icon: PackageCheck,
    countKey: "COMPLETED",
    dotClass: "bg-teal-600",
  },
];

const SECONDARY_NAV: NavLinkItem[] = [
  {
    label: "Analytics",
    href: "/analytics",
    match: (p) => p === "/analytics",
    icon: BarChart3,
  },
  {
    label: "Settings",
    href: "/settings",
    match: (p) => p === "/settings",
    icon: Settings,
  },
];

function formatActivityText(item: {
  eventType: string;
  reference: string;
  fromStatus: ReturnStatus | null;
  toStatus: ReturnStatus | null;
}): string {
  switch (item.eventType) {
    case "CREATED":
      return `Created return ${item.reference}`;
    case "STATUS_CHANGED":
      return `${item.reference} moved ${item.fromStatus ? STATUS_LABELS[item.fromStatus] : ""} → ${item.toStatus ? STATUS_LABELS[item.toStatus] : ""}`;
    case "DETAILS_UPDATED":
      return `Updated details on ${item.reference}`;
    case "NOTE_ADDED":
      return `Added note to ${item.reference}`;
    default:
      return `${item.eventType} on ${item.reference}`;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { agent, statusCounts, recentActivity } = useDesk();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<
    "notifications" | "help" | "avatar" | null
  >(null);
  const [searchValue, setSearchValue] = useState("");

  const searchInputRef = useRef<HTMLInputElement>(null);
  const popoverRootRef = useRef<HTMLDivElement>(null);

  const statusParam = searchParams.get("status");

  // Sync top-bar search input when navigating to /requests?q=...
  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    setSearchValue(q);
  }, [searchParams]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
    setOpenPopover(null);
  }, [pathname, searchParams]);

  // Keyboard shortcuts: "/" focuses search; Escape closes popovers & drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenPopover(null);
        setMobileOpen(false);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Outside click closes header popovers
  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        popoverRootRef.current &&
        !popoverRootRef.current.contains(e.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [openPopover]);

  const breadcrumbs = useMemo(() => {
    const crumbs: Array<{ label: string; href?: string }> = [
      { label: "ReturnDesk", href: "/" },
    ];
    if (pathname === "/") {
      crumbs.push({ label: "Overview" });
    } else if (pathname === "/requests") {
      crumbs.push({ label: "Requests", href: "/requests" });
      if (statusParam && statusParam in STATUS_LABELS) {
        crumbs.push({
          label: STATUS_LABELS[statusParam as ReturnStatus],
        });
      }
    } else if (pathname === "/requests/new") {
      crumbs.push({ label: "Requests", href: "/requests" });
      crumbs.push({ label: "New Request" });
    } else if (pathname.startsWith("/requests/")) {
      crumbs.push({ label: "Requests", href: "/requests" });
      crumbs.push({ label: "Request Detail" });
    } else if (pathname === "/analytics") {
      crumbs.push({ label: "Analytics" });
    } else if (pathname === "/settings") {
      crumbs.push({ label: "Settings" });
    }
    return crumbs;
  }, [pathname, statusParam]);

  const handleGlobalSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    if (trimmed) {
      router.push(`/requests?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/requests");
    }
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col bg-white">
        <div
          className={`flex h-14 items-center border-b border-slate-200 px-3 ${
            isCompact ? "justify-center" : "justify-between"
          }`}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-slate-900"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-xs font-semibold text-white shadow-xs">
              RD
            </span>
            {!isCompact && (
              <span className="text-sm font-semibold tracking-tight text-slate-900">
                ReturnDesk
              </span>
            )}
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <nav
          aria-label="Primary"
          className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
        >
          {isMobileDrawer && (
            <search className="px-1">
              <form
                onSubmit={handleGlobalSearch}
                className="relative flex items-center"
              >
                <label htmlFor="mobile-drawer-search" className="visually-hidden">
                  Search return requests
                </label>
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                />
                <input
                  id="mobile-drawer-search"
                  type="search"
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  placeholder="Search requests…"
                  enterKeyHint="search"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white"
                />
              </form>
            </search>
          )}
          <div>
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Queue
              </p>
            )}
            <ul className="space-y-0.5">
              {PRIMARY_NAV.map((item) => {
                const active = item.match(pathname, statusParam);
                const Icon = item.icon;
                const count = item.countKey
                  ? statusCounts[item.countKey]
                  : undefined;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      title={isCompact ? item.label : undefined}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {item.dotClass ? (
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`}
                          />
                        ) : (
                          <Icon
                            aria-hidden="true"
                            className={`h-4 w-4 shrink-0 ${
                              active
                                ? "text-indigo-600"
                                : "text-slate-400 group-hover:text-slate-600"
                            }`}
                          />
                        )}
                        {!isCompact && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {!isCompact && count !== undefined && (
                        <span
                          className={`ml-2 rounded-full px-2 py-0.5 text-xs tabular-nums ${
                            active
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            {!isCompact && (
              <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Workspace
              </p>
            )}
            <ul className="space-y-0.5">
              {SECONDARY_NAV.map((item) => {
                const active = item.match(pathname, statusParam);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      title={isCompact ? item.label : undefined}
                      className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <Icon
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 ${
                          active
                            ? "text-indigo-600"
                            : "text-slate-400 group-hover:text-slate-600"
                        }`}
                      />
                      {!isCompact && <span>{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <div className="border-t border-slate-200 p-2.5">
          <Link
            href="/settings"
            title={isCompact ? (agent?.name ?? "Agent Profile") : undefined}
            className={`flex items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-slate-100 ${
              isCompact ? "justify-center" : ""
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
              {getInitials(agent?.name ?? "Maya Lin")}
            </span>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {agent?.name ?? "Maya Lin"}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {agent?.email ?? "maya.lin@returndesk.io"}
                </p>
              </div>
            )}
          </Link>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="visually-hidden fixed top-3 left-3 z-50 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-lg"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className={`hidden shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 lg:block ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="sticky top-0 h-screen">
          {renderSidebarContent(false)}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />
          <aside
            aria-label="Mobile navigation"
            className="relative z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl"
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <nav
                aria-label="Breadcrumb"
                className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex"
              >
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <span
                      key={`${crumb.label}-${idx}`}
                      className="flex min-w-0 items-center gap-1.5"
                    >
                      {idx > 0 && (
                        <ChevronRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5 shrink-0 text-slate-400"
                        />
                      )}
                      {crumb.href && !isLast ? (
                        <Link
                          href={crumb.href}
                          className="truncate font-medium text-slate-500 transition-colors hover:text-slate-900"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="truncate font-semibold text-slate-900">
                          {crumb.label}
                        </span>
                      )}
                    </span>
                  );
                })}
              </nav>
            </div>

            <div
              ref={popoverRootRef}
              className="flex shrink-0 items-center gap-2"
            >
              {/* Global Search */}
              <search className="hidden md:block">
                <form
                  onSubmit={handleGlobalSearch}
                  className="relative flex items-center"
                >
                  <label htmlFor="global-search" className="visually-hidden">
                    Search return requests
                  </label>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
                  />
                  <input
                    ref={searchInputRef}
                    id="global-search"
                    type="search"
                    value={searchValue}
                    onChange={(e) => setSearchValue(e.target.value)}
                    placeholder="Search reference, order, customer…"
                    enterKeyHint="search"
                    className="h-9 w-56 rounded-lg border border-slate-200 bg-slate-50 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white lg:w-64"
                  />
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2 rounded border border-slate-200 bg-white px-1 text-[10px] font-medium text-slate-400"
                  >
                    /
                  </kbd>
                </form>
              </search>

              {/* Notifications Popover */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Recent activity notifications"
                  aria-expanded={openPopover === "notifications"}
                  onClick={() =>
                    setOpenPopover((prev) =>
                      prev === "notifications" ? null : "notifications"
                    )
                  }
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {recentActivity.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-indigo-600"
                    />
                  )}
                </button>

                {openPopover === "notifications" && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <p className="text-xs font-semibold text-slate-900">
                        Recent Desk Activity
                      </p>
                      <Link
                        href="/requests"
                        onClick={() => setOpenPopover(null)}
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                      >
                        View all
                      </Link>
                    </div>
                    {recentActivity.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No recent activity recorded yet.
                      </p>
                    ) : (
                      <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
                        {recentActivity.slice(0, 7).map((act) => (
                          <li key={act.id} className="py-2">
                            <Link
                              href={`/requests/${act.requestId}`}
                              onClick={() => setOpenPopover(null)}
                              className="block rounded-md p-1 transition-colors hover:bg-slate-50"
                            >
                              <p className="text-xs font-medium text-slate-900">
                                {formatActivityText(act)}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {act.customerName} ·{" "}
                                {formatRelativeTime(act.createdAt)}
                              </p>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Help Popover */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Workflow guide and keyboard shortcuts"
                  aria-expanded={openPopover === "help"}
                  onClick={() =>
                    setOpenPopover((prev) => (prev === "help" ? null : "help"))
                  }
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                </button>

                {openPopover === "help" && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        aria-hidden="true"
                        className="h-4 w-4 text-indigo-600"
                      />
                      <p className="text-xs font-semibold text-slate-900">
                        RMA Lifecycle & Rules
                      </p>
                    </div>
                    <ol className="mt-2.5 space-y-1.5 text-xs text-slate-600">
                      <li>
                        <span className="font-medium text-slate-900">1. Flow:</span>{" "}
                        Open → In Review → Approved → Completed (or In Review →
                        Rejected).
                      </li>
                      <li>
                        <span className="font-medium text-slate-900">2. Approval:</span>{" "}
                        Requires Refund (amount &gt; $0), Replacement, or Store
                        Credit.
                      </li>
                      <li>
                        <span className="font-medium text-slate-900">3. Uniqueness:</span>{" "}
                        One live request per customer + order + item.
                      </li>
                      <li>
                        <span className="font-medium text-slate-900">4. Locking:</span>{" "}
                        Details lock after Approved/Rejected/Completed; notes
                        remain append-only.
                      </li>
                    </ol>
                    <div className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                      <p>
                        Tips: Press <kbd className="rounded border px-1">/</kbd>{" "}
                        to search, <kbd className="rounded border px-1">Esc</kbd>{" "}
                        to close dialogs.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Avatar Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Agent menu"
                  aria-expanded={openPopover === "avatar"}
                  onClick={() =>
                    setOpenPopover((prev) =>
                      prev === "avatar" ? null : "avatar"
                    )
                  }
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
                    {getInitials(agent?.name ?? "Maya Lin")}
                  </span>
                  <span className="hidden max-w-28 truncate sm:inline">
                    {agent?.name ?? "Maya Lin"}
                  </span>
                </button>

                {openPopover === "avatar" && (
                  <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                    <div className="border-b border-slate-100 px-2.5 py-2">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {agent?.name ?? "Maya Lin"}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {agent?.email ?? "maya.lin@returndesk.io"}
                      </p>
                    </div>
                    <div className="mt-1 space-y-0.5">
                      <Link
                        href="/settings"
                        onClick={() => setOpenPopover(null)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Agent Settings
                      </Link>
                      <Link
                        href="/requests/new"
                        onClick={() => setOpenPopover(null)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        New Return Request
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Primary New Request CTA */}
              <Link
                href="/requests/new"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">New Request</span>
                <span className="sm:hidden">New</span>
              </Link>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
