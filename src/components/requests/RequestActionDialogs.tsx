"use client";

import { useEffect, useId, useState } from "react";
import { AlertCircle } from "lucide-react";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { apiFetch, getErrorMessage } from "@/lib/api/client";
import {
  RESOLUTION_LABELS,
  RETURN_RESOLUTIONS,
  type ReturnResolution,
  type ReturnStatus,
} from "@/lib/validation/requests";
import type { ReturnRequestDTO } from "@/lib/services/types";

interface ApproveDialogProps {
  request: ReturnRequestDTO | null;
  open: boolean;
  onClose: () => void;
  onSuccess: (updated: ReturnRequestDTO) => void;
}

export function ApproveRequestDialog({
  request,
  open,
  onClose,
  onSuccess,
}: ApproveDialogProps) {
  const [resolution, setResolution] = useState<ReturnResolution | "">("");
  const [refundAmount, setRefundAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const amountId = useId();

  useEffect(() => {
    if (open) {
      setResolution("");
      setRefundAmount("");
      setServerError(null);
      setFieldErrors({});
      setSubmitting(false);
    }
  }, [open, request?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request) return;

    const nextErrors: Record<string, string> = {};
    if (!resolution) {
      nextErrors.resolution = "Select a resolution to approve this request.";
    }
    if (resolution === "REFUND") {
      const parsed = Number(refundAmount);
      if (!refundAmount.trim() || !Number.isFinite(parsed) || parsed <= 0) {
        nextErrors.refundAmount = "Enter a refund amount greater than 0.";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError(null);
    setFieldErrors({});

    try {
      const payload =
        resolution === "REFUND"
          ? {
              to: "APPROVED",
              resolution,
              refundAmount: Number(Number(refundAmount).toFixed(2)),
            }
          : {
              to: "APPROVED",
              resolution,
            };

      const res = await apiFetch<ReturnRequestDTO>(
        `/api/requests/${request.id}/status`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      onSuccess(res.data);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={request ? `Approve ${request.reference}` : "Approve Request"}
      description={
        request
          ? `Select how ${request.customerName}'s return for ${request.itemName} will be resolved.`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-slate-700">
            Resolution <span className="text-rose-600">*</span>
          </legend>
          <div className="grid gap-2">
            {RETURN_RESOLUTIONS.map((option) => {
              const checked = resolution === option;
              return (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                    checked
                      ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                      : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="resolution"
                      value={option}
                      checked={checked}
                      onChange={() => {
                        setResolution(option);
                        setFieldErrors({});
                        if (option !== "REFUND") {
                          setRefundAmount("");
                        }
                      }}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    <span className="font-medium">
                      {RESOLUTION_LABELS[option]}
                    </span>
                  </span>
                  <span className="text-xs text-slate-500">
                    {option === "REFUND"
                      ? "Requires amount > $0"
                      : option === "REPLACEMENT"
                        ? "Ship replacement unit"
                        : "Issue store credit"}
                  </span>
                </label>
              );
            })}
          </div>
          {fieldErrors.resolution && (
            <p className="text-xs text-rose-600">{fieldErrors.resolution}</p>
          )}
        </fieldset>

        {resolution === "REFUND" && (
          <div className="space-y-1.5">
            <label
              htmlFor={amountId}
              className="block text-xs font-semibold text-slate-700"
            >
              Refund Amount (USD) <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-500"
              >
                $
              </span>
              <input
                id={amountId}
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                autoFocus
                required
                value={refundAmount}
                onChange={(e) => {
                  setRefundAmount(e.target.value);
                  if (fieldErrors.refundAmount) {
                    setFieldErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.refundAmount;
                      return copy;
                    });
                  }
                }}
                aria-invalid={Boolean(fieldErrors.refundAmount)}
                aria-describedby={
                  fieldErrors.refundAmount ? `${amountId}-err` : undefined
                }
                placeholder="0.00"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-7 text-sm tabular-nums text-slate-900 focus:border-indigo-600"
              />
            </div>
            {fieldErrors.refundAmount && (
              <p id={`${amountId}-err`} className="text-xs text-rose-600">
                {fieldErrors.refundAmount}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? "Approving…" : "Confirm Approval"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

interface TransitionConfirmProps {
  request: ReturnRequestDTO | null;
  targetStatus: Extract<ReturnStatus, "IN_REVIEW" | "REJECTED" | "COMPLETED"> | null;
  open: boolean;
  onClose: () => void;
  onSuccess: (updated: ReturnRequestDTO) => void;
}

export function ConfirmTransitionDialog({
  request,
  targetStatus,
  open,
  onClose,
  onSuccess,
}: TransitionConfirmProps) {
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setServerError(null);
      setSubmitting(false);
    }
  }, [open, request?.id, targetStatus]);

  const copy =
    targetStatus === "IN_REVIEW"
      ? {
          title: `Move ${request?.reference ?? "request"} to In Review`,
          desc: "Signal that an agent has picked up this request for inspection. Customer and item details remain editable until a final decision is made.",
          confirmLabel: "Start Review",
          confirmClass: "bg-indigo-600 hover:bg-indigo-700",
        }
      : targetStatus === "REJECTED"
        ? {
            title: `Reject ${request?.reference ?? "request"}`,
            desc: "Rejecting is final: the request cannot move to another status and details will lock. The customer may raise a new return request later if needed.",
            confirmLabel: "Reject Request",
            confirmClass: "bg-rose-600 hover:bg-rose-700",
          }
        : {
            title: `Complete ${request?.reference ?? "request"}`,
            desc: "Marking Completed closes out the approved resolution. Completed requests are final and cannot be edited or removed.",
            confirmLabel: "Mark Completed",
            confirmClass: "bg-teal-600 hover:bg-teal-700",
          };

  const handleConfirm = async () => {
    if (!request || !targetStatus) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const res = await apiFetch<ReturnRequestDTO>(
        `/api/requests/${request.id}/status`,
        {
          method: "POST",
          body: JSON.stringify({ to: targetStatus }),
        }
      );
      onSuccess(res.data);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={copy.title}
      description={copy.desc}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus={targetStatus === "REJECTED"}
            onClick={onClose}
            disabled={submitting}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`h-9 rounded-lg px-4 text-xs font-semibold text-white shadow-xs disabled:opacity-50 ${copy.confirmClass}`}
          >
            {submitting ? "Updating…" : copy.confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

interface RemoveDialogProps {
  request: ReturnRequestDTO | null;
  open: boolean;
  onClose: () => void;
  onSuccess: (removed: { id: string; reference: string }) => void;
}

export function RemoveRequestDialog({
  request,
  open,
  onClose,
  onSuccess,
}: RemoveDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setServerError(null);
      setSubmitting(false);
    }
  }, [open, request?.id]);

  const handleRemove = async () => {
    if (!request) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const res = await apiFetch<{ id: string; reference: string }>(
        `/api/requests/${request.id}`,
        { method: "DELETE" }
      );
      onSuccess(res.data);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={request ? `Remove ${request.reference} from desk?` : "Remove Request"}
      description="This soft-deletes the request from the active queue, analytics, and lookup endpoints while retaining the audit record in PostgreSQL."
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            disabled={submitting}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Keep Request
          </button>
          <button
            type="button"
            onClick={handleRemove}
            disabled={submitting}
            className="h-9 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
          >
            {submitting ? "Removing…" : "Remove from Desk"}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
