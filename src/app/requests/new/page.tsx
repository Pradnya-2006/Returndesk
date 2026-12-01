"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/validation/rhf-zod";
import { AlertCircle, ArrowLeft, ArrowRight, ShieldAlert } from "lucide-react";
import {
  REASON_LABELS,
  RETURN_REASONS,
  createRequestSchema,
  type CreateRequestInput,
} from "@/lib/validation/requests";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api/client";
import type { ReturnRequestDTO } from "@/lib/services/types";
import { useToast } from "@/components/ui/ToastProvider";
import { useDesk } from "@/components/layout/DeskContext";

const REASON_HINTS: Record<(typeof RETURN_REASONS)[number], string> = {
  DAMAGED: "Item arrived broken, cracked, or defective.",
  WRONG_ITEM: "Fulfillment shipped a different SKU or variant.",
  SIZE_ISSUE: "Fit or dimensions did not match customer needs.",
  NOT_AS_DESCRIBED: "Product differed from store listing photos or specs.",
  CHANGED_MIND: "Unwanted item returned within return policy window.",
};

export default function NewRequestPage() {
  const router = useRouter();
  const toast = useToast();
  const { refreshShellData } = useDesk();

  const [serverBanner, setServerBanner] = useState<{
    message: string;
    existingRequestId?: string;
    existingReference?: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateRequestInput>({
    resolver: zodFormResolver(createRequestSchema),
    mode: "onBlur",
    defaultValues: {
      customerName: "",
      customerEmail: "",
      customerPhone: "",
      orderNumber: "",
      itemName: "",
      quantity: 1,
      reason: undefined,
    },
  });

  const selectedReason = watch("reason");

  const onSubmit = async (values: CreateRequestInput) => {
    setServerBanner(null);
    try {
      const res = await apiFetch<ReturnRequestDTO>("/api/requests", {
        method: "POST",
        body: JSON.stringify(values),
      });
      toast.success(
        `Created ${res.data.reference}`,
        "Return request added to the Open queue."
      );
      await refreshShellData();
      router.push(`/requests/${res.data.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "VALIDATION_ERROR" && err.details?.fields) {
          const fields = err.details.fields as Record<string, string[]>;
          for (const [key, messages] of Object.entries(fields)) {
            if (messages[0]) {
              setError(key as keyof CreateRequestInput, {
                type: "server",
                message: messages[0],
              });
            }
          }
        }
        setServerBanner({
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
        toast.error("Could not create request", err.message);
      } else {
        const msg = getErrorMessage(err);
        setServerBanner({ message: msg });
        toast.error("Could not create request", msg);
      }
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link
            href="/requests"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to requests
          </Link>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900">
            New Return Request
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Log an RMA against a customer order. A unique{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              RD-YYYY-NNNNN
            </code>{" "}
            reference is generated automatically by the server.
          </p>
        </div>
      </div>

      {serverBanner && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
        >
          <div className="flex items-start gap-2.5">
            {serverBanner.existingRequestId ? (
              <ShieldAlert
                className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
                aria-hidden="true"
              />
            )}
            <div className="space-y-2">
              <p className="font-semibold">Server refused this request</p>
              <p className="text-rose-800">{serverBanner.message}</p>
              {serverBanner.existingRequestId && (
                <Link
                  href={`/requests/${serverBanner.existingRequestId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  Open existing request{" "}
                  {serverBanner.existingReference
                    ? `(${serverBanner.existingReference})`
                    : ""}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6"
      >
        <section className="space-y-4">
          <div className="border-b border-slate-100 pb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Customer Information
            </h2>
            <p className="text-xs text-slate-500">
              Contact details used to verify order ownership and prevent
              duplicate live returns.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="customerName"
                className="block text-xs font-semibold text-slate-700"
              >
                Customer Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="customerName"
                type="text"
                autoComplete="name"
                required
                aria-invalid={Boolean(errors.customerName)}
                aria-describedby={
                  errors.customerName ? "customerName-error" : undefined
                }
                placeholder="e.g. Elena Rostova"
                {...register("customerName")}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600"
              />
              {errors.customerName && (
                <p
                  id="customerName-error"
                  className="mt-1 text-xs text-rose-600"
                >
                  {errors.customerName.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="customerEmail"
                className="block text-xs font-semibold text-slate-700"
              >
                Email Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="customerEmail"
                type="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={Boolean(errors.customerEmail)}
                aria-describedby={
                  errors.customerEmail ? "customerEmail-error" : undefined
                }
                placeholder="elena@example.com"
                {...register("customerEmail")}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600"
              />
              {errors.customerEmail && (
                <p
                  id="customerEmail-error"
                  className="mt-1 text-xs text-rose-600"
                >
                  {errors.customerEmail.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="customerPhone"
                className="block text-xs font-semibold text-slate-700"
              >
                Phone Number <span className="text-rose-600">*</span>
              </label>
              <input
                id="customerPhone"
                type="tel"
                autoComplete="tel"
                required
                aria-invalid={Boolean(errors.customerPhone)}
                aria-describedby={
                  errors.customerPhone ? "customerPhone-error" : undefined
                }
                placeholder="+1 (415) 555-0192"
                {...register("customerPhone")}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600"
              />
              {errors.customerPhone && (
                <p
                  id="customerPhone-error"
                  className="mt-1 text-xs text-rose-600"
                >
                  {errors.customerPhone.message}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="border-b border-slate-100 pb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Order & Item Details
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label
                htmlFor="orderNumber"
                className="block text-xs font-semibold text-slate-700"
              >
                Order Number <span className="text-rose-600">*</span>
              </label>
              <input
                id="orderNumber"
                type="text"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                aria-invalid={Boolean(errors.orderNumber)}
                aria-describedby={
                  errors.orderNumber ? "orderNumber-error" : undefined
                }
                placeholder="ORD-2026-5012"
                {...register("orderNumber")}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-indigo-600"
              />
              {errors.orderNumber && (
                <p
                  id="orderNumber-error"
                  className="mt-1 text-xs text-rose-600"
                >
                  {errors.orderNumber.message}
                </p>
              )}
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="itemName"
                className="block text-xs font-semibold text-slate-700"
              >
                Item Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="itemName"
                type="text"
                required
                aria-invalid={Boolean(errors.itemName)}
                aria-describedby={
                  errors.itemName ? "itemName-error" : undefined
                }
                placeholder="Merino Wool Crewneck Sweater (Navy, M)"
                {...register("itemName")}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600"
              />
              {errors.itemName && (
                <p id="itemName-error" className="mt-1 text-xs text-rose-600">
                  {errors.itemName.message}
                </p>
              )}
            </div>

            <div className="sm:col-span-1">
              <label
                htmlFor="quantity"
                className="block text-xs font-semibold text-slate-700"
              >
                Qty <span className="text-rose-600">*</span>
              </label>
              <input
                id="quantity"
                type="number"
                min={1}
                max={1000}
                step={1}
                inputMode="numeric"
                required
                aria-invalid={Boolean(errors.quantity)}
                aria-describedby={
                  errors.quantity ? "quantity-error" : undefined
                }
                {...register("quantity", { valueAsNumber: true })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-indigo-600"
              />
              {errors.quantity && (
                <p id="quantity-error" className="mt-1 text-xs text-rose-600">
                  {errors.quantity.message}
                </p>
              )}
            </div>
          </div>
        </section>

        <fieldset className="space-y-3">
          <legend className="text-xs font-semibold text-slate-700">
            Return Reason <span className="text-rose-600">*</span>
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {RETURN_REASONS.map((reason) => {
              const checked = selectedReason === reason;
              return (
                <label
                  key={reason}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                    checked
                      ? "border-indigo-600 bg-indigo-50/70"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    value={reason}
                    {...register("reason")}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                  />
                  <div>
                    <span className="block text-sm font-medium text-slate-900">
                      {REASON_LABELS[reason]}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {REASON_HINTS[reason]}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
          {errors.reason && (
            <p className="text-xs text-rose-600">{errors.reason.message}</p>
          )}
        </fieldset>

        <div className="flex flex-col-reverse items-stretch justify-end gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <Link
            href="/requests"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {isSubmitting ? "Submitting…" : "Create Return Request"}
          </button>
        </div>
      </form>
    </div>
  );
}
