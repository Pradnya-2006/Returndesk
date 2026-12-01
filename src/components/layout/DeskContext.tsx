"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "@/lib/api/client";
import type { AgentDTO, StatusCounts } from "@/lib/services/types";
import type { AnalyticsOverviewDTO } from "@/lib/services/analytics";

interface DeskContextValue {
  agent: AgentDTO | null;
  statusCounts: StatusCounts;
  recentActivity: AnalyticsOverviewDTO["recentActivity"];
  loadingShell: boolean;
  refreshShellData: () => Promise<void>;
  setAgent: (agent: AgentDTO) => void;
}

const DEFAULT_COUNTS: StatusCounts = {
  all: 0,
  OPEN: 0,
  IN_REVIEW: 0,
  APPROVED: 0,
  REJECTED: 0,
  COMPLETED: 0,
};

const DeskContext = createContext<DeskContextValue | null>(null);

export function DeskProvider({ children }: { children: ReactNode }) {
  const [agent, setAgent] = useState<AgentDTO | null>(null);
  const [statusCounts, setStatusCounts] = useState<StatusCounts>(DEFAULT_COUNTS);
  const [recentActivity, setRecentActivity] = useState<
    AnalyticsOverviewDTO["recentActivity"]
  >([]);
  const [loadingShell, setLoadingShell] = useState(true);

  const refreshShellData = useCallback(async () => {
    try {
      const [agentRes, overviewRes] = await Promise.all([
        apiFetch<AgentDTO>("/api/agent"),
        apiFetch<AnalyticsOverviewDTO>("/api/analytics/overview?days=30"),
      ]);
      setAgent(agentRes.data);
      const s = overviewRes.data.summary;
      setStatusCounts({
        all: s.totalRequests,
        OPEN: s.openCount,
        IN_REVIEW: s.inReviewCount,
        APPROVED: s.approvedCount,
        REJECTED: s.rejectedCount,
        COMPLETED: s.completedCount,
      });
      setRecentActivity(overviewRes.data.recentActivity);
    } catch {
      // Non-fatal: individual pages surface explicit DB errors with retry
    } finally {
      setLoadingShell(false);
    }
  }, []);

  useEffect(() => {
    void refreshShellData();
  }, [refreshShellData]);

  return (
    <DeskContext.Provider
      value={{
        agent,
        statusCounts,
        recentActivity,
        loadingShell,
        refreshShellData,
        setAgent,
      }}
    >
      {children}
    </DeskContext.Provider>
  );
}

export function useDesk(): DeskContextValue {
  const ctx = useContext(DeskContext);
  if (!ctx) {
    throw new Error("useDesk must be used within DeskProvider");
  }
  return ctx;
}
