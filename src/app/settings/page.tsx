"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodFormResolver } from "@/lib/validation/rhf-zod";
import { AlertCircle, CheckCircle2, Save } from "lucide-react";
import {
  updateAgentSchema,
  type UpdateAgentInput,
} from "@/lib/validation/requests";
import { ApiClientError, apiFetch, getErrorMessage } from "@/lib/api/client";
import type { AgentDTO } from "@/lib/services/types";
import { useToast } from "@/components/ui/ToastProvider";
import { useDesk } from "@/components/layout/DeskContext";
import { ErrorBanner, Skeleton } from "@/components/ui/States";
import { formatDateTime } from "@/lib/format";

export default function SettingsPage() {
  const toast = useToast();
  const { setAgent, refreshShellData } = useDesk();

  const [agentData, setAgentData] = useState<AgentDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<UpdateAgentInput>({
    resolver: zodFormResolver(updateAgentSchema),
    mode: "onBlur",
  });

  const loadAgent = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<AgentDTO>("/api/agent");
      setAgentData(res.data);
      reset({
        name: res.data.name,
        email: res.data.email,
        role: res.data.role,
      });
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAgent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onSubmit = async (values: UpdateAgentInput) => {
    setSaveError(null);
    setSavedAt(null);
    try {
      const res = await apiFetch<AgentDTO>("/api/agent", {
        method: "PATCH",
        body: JSON.stringify(values),
      });
      setAgentData(res.data);
      setAgent(res.data);
      setSavedAt(res.data.updatedAt);
      toast.success("Agent profile saved", "Updated in PostgreSQL.");
      await refreshShellData();
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.code === "VALIDATION_ERROR" &&
        err.details?.fields
      ) {
        const fields = err.details.fields as Record<string, string[]>;
        for (const [key, msgs] of Object.entries(fields)) {
          if (msgs[0]) {
            setError(key as keyof UpdateAgentInput, {
              type: "server",
              message: msgs[0],
            });
          }
        }
      }
      const msg = getErrorMessage(err);
      setSaveError(msg);
      toast.error("Failed to save settings", msg);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Desk Agent Settings
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Configure the active support agent profile used as author on new
          internal notes and audit events.
        </p>
      </div>

      {loadError && (
        <ErrorBanner
          title="Could not load agent settings"
          message={loadError}
          onRetry={() => void loadAgent()}
        />
      )}

      {loading && !loadError && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-1/2" />
        </div>
      )}

      {!loading && !loadError && (
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-2xs"
        >
          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{saveError}</span>
            </div>
          )}

          {savedAt && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Profile saved at {formatDateTime(savedAt)}.</span>
            </div>
          )}

          <div>
            <label
              htmlFor="agent-name"
              className="block text-xs font-semibold text-slate-700"
            >
              Agent Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="agent-name"
              type="text"
              autoComplete="name"
              required
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600"
            />
            {errors.name && (
              <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="agent-email"
              className="block text-xs font-semibold text-slate-700"
            >
              Agent Email <span className="text-rose-600">*</span>
            </label>
            <input
              id="agent-email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600"
            />
            {errors.email && (
              <p className="mt-1 text-xs text-rose-600">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="agent-role"
              className="block text-xs font-semibold text-slate-700"
            >
              Role Title
            </label>
            <input
              id="agent-role"
              type="text"
              aria-invalid={Boolean(errors.role)}
              {...register("role")}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-indigo-600"
            />
            {errors.role && (
              <p className="mt-1 text-xs text-rose-600">{errors.role.message}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              {agentData
                ? `Last updated ${formatDateTime(agentData.updatedAt)}`
                : ""}
            </p>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {isSubmitting ? "Saving…" : "Save Profile"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
