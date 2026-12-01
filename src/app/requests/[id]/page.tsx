"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/validation/rhf-zod";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquarePlus,
  Play,
  Save,
  Trash2,
  XCircle,
} from "lucide-react";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api/client";
import {
  formatCurrency,
  formatDateTime,
  formatRelativeTime,
  getInitials,
} from "@/lib/format";
import {
  ALLOWED_TRANSITIONS,
  FINAL_STATUSES,
  REASON_LABELS,
  RETURN_REASONS,
  STATUS_LABELS,
  createNoteSchema,
  createRequestSchema,
  isRequestDeletable,
  isRequestLocked,
  type CreateNoteInput,
  type CreateRequestInput,
  type ReturnStatus,
} from "@/lib/validation/requests";
import type {
  RequestNoteDTO,
  ReturnRequestDetailDTO,
} from "@/lib/services/types";
import {
  ReasonBadge,
  ResolutionBadge,
  StatusBadge,
} from "@/components/ui/StatusBadge";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { useDesk } from "@/components/layout/DeskContext";
import {
  ApproveRequestDialog,
  ConfirmTransitionDialog,
  RemoveRequestDialog,
} from "@/components/requests/RequestActionDialogs";

const HAPPY_STEPS: ReturnStatus[] = [
  "OPEN",
  "IN_REVIEW",
  "APPROVED",
  "COMPLETED",
];

function StatusStepper({ status }: { status: ReturnStatus }) {
  const isRejected = status === "REJECTED";
  const activeIdx = isRejected
    ? 1
    : HAPPY_STEPS.indexOf(status);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ol className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
          {HAPPY_STEPS.map((step, idx) => {
            const done = !isRejected && idx < activeIdx;
            const current = !isRejected && idx === activeIdx;
            const reachedBeforeReject = isRejected && idx <= 1;

            return (
              <li key={step} className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    done
                      ? "bg-indigo-600 text-white"
                      : current
                        ? "border-2 border-indigo-600 bg-indigo-50 text-indigo-700"
                        : reachedBeforeReject
                          ? "bg-slate-200 text-slate-700"
                          : "border border-slate-300 bg-white text-slate-400"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                </span>
                <div className="min-w-0">
                  <p
                    className={`truncate text-xs font-semibold ${
                      current || done ? "text-slate-900" : "text-slate-500"
                    }`}
                  >
                    {STATUS_LABELS[step]}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {done
                      ? "Completed"
                      : current
                        ? "Current stage"
                        : "Upcoming"}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        {isRejected && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>Alternate Terminal State: Rejected</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function RequestDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { refreshShellData } = useDesk();

  const requestId = params.id;

  const [detail, setDetail] = useState<ReturnRequestDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editErrorBanner, setEditErrorBanner] = useState<{
    message: string;
    existingRequestId?: string;
    existingReference?: string;
  } | null>(null);
  const [noteServerError, setNoteServerError] = useState<string | null>(null);

  const [approveOpen, setApproveOpen] = useState(false);
  const [transitionTarget, setTransitionTarget] = useState<
    "IN_REVIEW" | "REJECTED" | "COMPLETED" | null
  >(null);
  const [removeOpen, setRemoveOpen] = useState(false);

  const editForm = useForm<CreateRequestInput>({
    resolver: zodFormResolver(createRequestSchema),
    mode: "onBlur",
  });

  const noteForm = useForm<CreateNoteInput>({
    resolver: zodFormResolver(createNoteSchema),
    defaultValues: { body: "" },
  });

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    try {
      const res = await apiFetch<ReturnRequestDetailDTO>(
        `/api/requests/${requestId}`
      );
      setDetail(res.data);
      editForm.reset({
        customerName: res.data.customerName,
        customerEmail: res.data.customerEmail,
        customerPhone: res.data.customerPhone,
        orderNumber: res.data.orderNumber,
        itemName: res.data.itemName,
        quantity: res.data.quantity,
        reason: res.data.reason,
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(getErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  }, [editForm, requestId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const onSaveDetails = async (values: CreateRequestInput) => {
    if (!detail) return;
    setEditErrorBanner(null);

    try {
      const res = await apiFetch<ReturnRequestDetailDTO>(
        `/api/requests/${detail.id}`,
        {
          method: "PATCH",
          body: JSON.stringify(values),
        }
      );
      toast.success("Request details updated", `${res.data.reference} saved.`);
      await Promise.all([loadDetail(), refreshShellData()]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "VALIDATION_ERROR" && err.details?.fields) {
          const fields = err.details.fields as Record<string, string[]>;
          for (const [key, msgs] of Object.entries(fields)) {
            if (msgs[0]) {
              editForm.setError(key as keyof CreateRequestInput, {
                type: "server",
                message: msgs[0],
              });
            }
          }
        }
        setEditErrorBanner({
          message: err.message,
          existingRequestId:
            typeof err.details?.existingRequestId === "string"
              ? err.details.existingRequestId
              : undefined,
          existingReference:
            typeof err.details?.existingReference === "string"
              ? err.details.existingReference
              : undefined,
        });
        toast.error("Update refused", err.message);
      } else {
        const msg = getErrorMessage(err);
        setEditErrorBanner({ message: msg });
        toast.error("Update refused", msg);
      }
    }
  };

  const onAddNote = async (values: CreateNoteInput) => {
    if (!detail) return;
    setNoteServerError(null);
    try {
      await apiFetch<RequestNoteDTO>(`/api/requests/${detail.id}/notes`, {
        method: "POST",
        body: JSON.stringify(values),
      });
      noteForm.reset({ body: "" });
      toast.success("Note added", "Appended to chronological ticket log.");
      await Promise.all([loadDetail(), refreshShellData()]);
    } catch (err) {
      const msg = getErrorMessage(err);
      setNoteServerError(msg);
      toast.error("Could not add note", msg);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Skeleton className="h-80 w-full rounded-xl lg:col-span-2" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
        <h1 className="text-lg font-semibold text-slate-900">
          Return request not found
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          This return request does not exist or has been removed from the active
          returns desk.
        </p>
        <Link
          href="/requests"
          className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Requests
        </Link>
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <ErrorBanner
        title="Unable to load return request"
        message={loadError ?? "Unknown error"}
        onRetry={() => void loadDetail()}
      />
    );
  }

  const locked = isRequestLocked(detail.status);
  const allowedNext = ALLOWED_TRANSITIONS[detail.status];
  const canDelete = isRequestDeletable(detail.status);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            href="/requests"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            All Requests
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight text-slate-900">
              {detail.reference}
            </h1>
            <StatusBadge status={detail.status} />
            <ReasonBadge reason={detail.reason} />
            {detail.resolution && (
              <ResolutionBadge resolution={detail.resolution} />
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Created {formatDateTime(detail.createdAt)} · Last updated{" "}
            {formatDateTime(detail.updatedAt)}
          </p>
        </div>

        {/* Legal Contextual Actions ONLY */}
        <div className="flex flex-wrap items-center gap-2">
          {allowedNext.includes("IN_REVIEW") && (
            <button
              type="button"
              onClick={() => setTransitionTarget("IN_REVIEW")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start Review
            </button>
          )}

          {allowedNext.includes("APPROVED") && (
            <button
              type="button"
              onClick={() => setApproveOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Approve…
            </button>
          )}

          {allowedNext.includes("REJECTED") && (
            <button
              type="button"
              onClick={() => setTransitionTarget("REJECTED")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Reject…
            </button>
          )}

          {allowedNext.includes("COMPLETED") && (
            <button
              type="button"
              onClick={() => setTransitionTarget("COMPLETED")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Mark Completed
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => setRemoveOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:border-rose-200 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove
            </button>
          )}

          {FINAL_STATUSES.includes(detail.status) && (
            <span className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-100 px-3 text-xs font-medium text-slate-600">
              Finalized state
            </span>
          )}
        </div>
      </div>

      {/* Lifecycle Stepper */}
      <StatusStepper status={detail.status} />

      {/* Resolution Summary Banner when Approved / Completed */}
      {detail.resolution && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <p className="text-xs font-medium text-emerald-950">
              Resolution recorded:{" "}
              <span className="font-semibold">{detail.resolution}</span>
              {detail.resolution === "REFUND" && detail.refundAmount !== null
                ? ` — Refund amount ${formatCurrency(detail.refundAmount)}`
                : ""}
            </p>
          </div>
          <span className="text-xs font-medium text-emerald-800">
            {detail.status === "COMPLETED"
              ? "Closed & settled"
              : "Awaiting completion"}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Customer & Item Edit Form */}
        <div className="space-y-5 lg:col-span-7">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Request Details
                </h2>
                <p className="text-xs text-slate-500">
                  {locked
                    ? "Locked once decided (Rule 4)."
                    : "Editable while status is Open or In Review."}
                </p>
              </div>
              {locked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Read-only ({STATUS_LABELS[detail.status]})
                </span>
              )}
            </div>

            {locked && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  Customer and item details are locked because this request has
                  reached <strong>{STATUS_LABELS[detail.status]}</strong>. You can
                  still append internal notes in the panel to the right.
                </span>
              </div>
            )}

            {editErrorBanner && (
              <div
                role="alert"
                className="mt-4 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                  <span>{editErrorBanner.message}</span>
                </div>
                {editErrorBanner.existingRequestId && (
                  <Link
                    href={`/requests/${editErrorBanner.existingRequestId}`}
                    className="inline-flex items-center gap-1 font-semibold text-rose-800 underline"
                  >
                    View {editErrorBanner.existingReference ?? "conflicting request"}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}

            <form
              onSubmit={editForm.handleSubmit(onSaveDetails)}
              noValidate
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-customerName"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Customer Name
                  </label>
                  <input
                    id="edit-customerName"
                    type="text"
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(editForm.formState.errors.customerName)}
                    {...editForm.register("customerName")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.customerName && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.customerName.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-customerEmail"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Customer Email
                  </label>
                  <input
                    id="edit-customerEmail"
                    type="email"
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(
                      editForm.formState.errors.customerEmail
                    )}
                    {...editForm.register("customerEmail")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.customerEmail && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.customerEmail.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-customerPhone"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Customer Phone
                  </label>
                  <input
                    id="edit-customerPhone"
                    type="tel"
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(
                      editForm.formState.errors.customerPhone
                    )}
                    {...editForm.register("customerPhone")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.customerPhone && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.customerPhone.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-orderNumber"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Order Number
                  </label>
                  <input
                    id="edit-orderNumber"
                    type="text"
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(editForm.formState.errors.orderNumber)}
                    {...editForm.register("orderNumber")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.orderNumber && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.orderNumber.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="edit-quantity"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Quantity
                  </label>
                  <input
                    id="edit-quantity"
                    type="number"
                    min={1}
                    max={1000}
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(editForm.formState.errors.quantity)}
                    {...editForm.register("quantity", { valueAsNumber: true })}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.quantity && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.quantity.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-itemName"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Item Name
                  </label>
                  <input
                    id="edit-itemName"
                    type="text"
                    disabled={locked || editForm.formState.isSubmitting}
                    aria-invalid={Boolean(editForm.formState.errors.itemName)}
                    {...editForm.register("itemName")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  />
                  {editForm.formState.errors.itemName && (
                    <p className="mt-1 text-xs text-rose-600">
                      {editForm.formState.errors.itemName.message}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-reason"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Return Reason
                  </label>
                  <select
                    id="edit-reason"
                    disabled={locked || editForm.formState.isSubmitting}
                    {...editForm.register("reason")}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                  >
                    {RETURN_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {REASON_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!locked && (
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={!editForm.formState.isDirty || editForm.formState.isSubmitting}
                    onClick={() => {
                      setEditErrorBanner(null);
                      editForm.reset({
                        customerName: detail.customerName,
                        customerEmail: detail.customerEmail,
                        customerPhone: detail.customerPhone,
                        orderNumber: detail.orderNumber,
                        itemName: detail.itemName,
                        quantity: detail.quantity,
                        reason: detail.reason,
                      });
                    }}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                  >
                    Reset
                  </button>
                  <button
                    type="submit"
                    disabled={editForm.formState.isSubmitting}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {editForm.formState.isSubmitting
                      ? "Saving…"
                      : "Save Changes"}
                  </button>
                </div>
              )}
            </form>
          </section>

          {/* Audit Timeline */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="text-sm font-semibold text-slate-900">
              Audit Event Log
            </h2>
            <p className="text-xs text-slate-500">
              Immutable lifecycle history recorded in PostgreSQL.
            </p>
            <ol className="mt-4 space-y-3 border-l border-slate-200 pl-4">
              {detail.events.map((ev) => (
                <li key={ev.id} className="relative text-xs">
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-white bg-indigo-500"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {ev.eventType === "CREATED" && "Request created (Open)"}
                      {ev.eventType === "STATUS_CHANGED" &&
                        `Status: ${ev.fromStatus ? STATUS_LABELS[ev.fromStatus] : ""} → ${ev.toStatus ? STATUS_LABELS[ev.toStatus] : ""}`}
                      {ev.eventType === "DETAILS_UPDATED" &&
                        "Customer / item details updated"}
                      {ev.eventType === "NOTE_ADDED" && "Agent note added"}
                    </span>
                    <time
                      dateTime={ev.createdAt}
                      className="text-[11px] tabular-nums text-slate-400"
                    >
                      {formatDateTime(ev.createdAt)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-slate-500">
                    {ev.actorName ? `By ${ev.actorName}` : "System"}
                    {ev.eventType === "STATUS_CHANGED" &&
                      typeof ev.metadata?.resolution === "string" && (
                        <>
                          {" "}
                          · Resolution: {ev.metadata.resolution}
                          {typeof ev.metadata?.refundAmount === "number" &&
                            ` (${formatCurrency(ev.metadata.refundAmount)})`}
                        </>
                      )}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Right Column: Append-Only Agent Notes */}
        <div className="lg:col-span-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Agent Notes ({detail.notes.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Append-only at all lifecycle stages, including final states.
                </p>
              </div>
            </div>

            {detail.notes.length === 0 ? (
              <div className="my-5 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-5 text-center">
                <Clock
                  className="mx-auto h-5 w-5 text-slate-400"
                  aria-hidden="true"
                />
                <p className="mt-2 text-xs font-medium text-slate-700">
                  No notes recorded yet
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Log inspection results, carrier tracking, or customer follow-up
                  below.
                </p>
              </div>
            ) : (
              <ol className="my-4 space-y-3">
                {detail.notes.map((note) => (
                  <li
                    key={note.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">
                          {getInitials(note.authorName)}
                        </span>
                        <span className="text-xs font-semibold text-slate-900">
                          {note.authorName}
                        </span>
                      </div>
                      <time
                        dateTime={note.createdAt}
                        title={formatDateTime(note.createdAt)}
                        className="text-[11px] text-slate-500"
                      >
                        {formatRelativeTime(note.createdAt)}
                      </time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      {note.body}
                    </p>
                  </li>
                ))}
              </ol>
            )}

            <form
              onSubmit={noteForm.handleSubmit(onAddNote)}
              noValidate
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              {noteServerError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800"
                >
                  {noteServerError}
                </div>
              )}
              <div>
                <label
                  htmlFor="new-note-body"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Add Internal Note
                </label>
                <textarea
                  id="new-note-body"
                  rows={3}
                  placeholder="Write an immutable note (warehouse inspection, carrier update, customer contact)…"
                  aria-invalid={Boolean(noteForm.formState.errors.body)}
                  aria-describedby={
                    noteForm.formState.errors.body
                      ? "note-body-error"
                      : "note-body-hint"
                  }
                  {...noteForm.register("body")}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600"
                />
                <p id="note-body-hint" className="mt-1 text-[11px] text-slate-400">
                  Notes are append-only and enforced immutable by a PostgreSQL
                  trigger.
                </p>
                {noteForm.formState.errors.body && (
                  <p id="note-body-error" className="mt-1 text-xs text-rose-600">
                    {noteForm.formState.errors.body.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={noteForm.formState.isSubmitting}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {noteForm.formState.isSubmitting ? "Posting…" : "Append Note"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* Action Modals */}
      <ApproveRequestDialog
        request={detail}
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        onSuccess={(updated) => {
          toast.success(
            `Approved ${updated.reference}`,
            `Resolution: ${updated.resolution}`
          );
          void Promise.all([loadDetail(), refreshShellData()]);
        }}
      />

      <ConfirmTransitionDialog
        request={detail}
        targetStatus={transitionTarget}
        open={Boolean(transitionTarget)}
        onClose={() => setTransitionTarget(null)}
        onSuccess={(updated) => {
          toast.success(
            `${updated.reference} → ${STATUS_LABELS[updated.status]}`
          );
          void Promise.all([loadDetail(), refreshShellData()]);
        }}
      />

      <RemoveRequestDialog
        request={detail}
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        onSuccess={(removed) => {
          toast.success(
            `Removed ${removed.reference}`,
            "Request soft-deleted from active desk."
          );
          void refreshShellData();
          router.push("/requests");
        }}
      />
    </div>
  );
}
