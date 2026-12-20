import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "../api/client";
import { checkHealth, listCorpusPapers } from "../api/researchApi";
import type {
  CorpusPapersResponse,
  InvestigationHistoryEntry,
  WorkflowResponse,
} from "../types/api";

const HISTORY_STORAGE_KEY = "researchpilot_investigation_history_v1";
const RESEARCH_MODE_STORAGE_KEY = "researchpilot_mode_v1";
const MAX_HISTORY_ITEMS = 12;

export type ResearchMode = "simple" | "advanced";

function loadResearchMode(): ResearchMode {
  try {
    const raw = window.localStorage.getItem(RESEARCH_MODE_STORAGE_KEY);
    return raw === "advanced" ? "advanced" : "simple";
  } catch {
    return "simple";
  }
}

function persistResearchMode(mode: ResearchMode): void {
  try {
    window.localStorage.setItem(RESEARCH_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or private-mode failures gracefully.
  }
}

function loadHistory(): InvestigationHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : [];
  } catch {
    return [];
  }
}

function persistHistory(entries: InvestigationHistoryEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota or private-mode failures gracefully.
  }
}

export type BackendStatus = "checking" | "online" | "offline";

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (err instanceof ApiError && err.detail === "aborted");
}

interface SessionContextValue {
  researchMode: ResearchMode;
  setResearchMode: (mode: ResearchMode) => void;
  isAdvancedMode: boolean;
  backendStatus: BackendStatus;
  corpus: CorpusPapersResponse | null;
  corpusLoading: boolean;
  corpusError: string | null;
  refreshHealth: (signal?: AbortSignal) => Promise<void>;
  refreshCorpus: (signal?: AbortSignal) => Promise<void>;
  verifyHandoff: { question: string; answer: string } | null;
  setVerifyHandoff: (payload: { question: string; answer: string } | null) => void;
  latestInvestigation: WorkflowResponse | null;
  setLatestInvestigation: (res: WorkflowResponse | null) => void;
  history: InvestigationHistoryEntry[];
  recordInvestigation: (res: WorkflowResponse) => void;
  selectHistoryEntry: (id: string) => void;
  clearHistory: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const mountedRef = useRef(true);
  const [researchMode, setResearchModeState] = useState<ResearchMode>(() => loadResearchMode());
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [corpus, setCorpus] = useState<CorpusPapersResponse | null>(null);
  const [corpusLoading, setCorpusLoading] = useState<boolean>(true);
  const [corpusError, setCorpusError] = useState<string | null>(null);
  const [verifyHandoff, setVerifyHandoff] = useState<{
    question: string;
    answer: string;
  } | null>(null);
  const [historyState, setHistoryState] = useState<{
    history: InvestigationHistoryEntry[];
    latestInvestigation: WorkflowResponse | null;
  }>(() => {
    const initial = loadHistory();
    return {
      history: initial,
      latestInvestigation: initial.length > 0 ? initial[0].response : null,
    };
  });

  const refreshHealth = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await checkHealth(signal);
      if (!mountedRef.current || signal?.aborted) return;
      setBackendStatus(res.status === "healthy" ? "online" : "offline");
    } catch (err) {
      if (!mountedRef.current || isAbortError(err, signal)) return;
      setBackendStatus("offline");
    }
  }, []);

  const refreshCorpus = useCallback(async (signal?: AbortSignal) => {
    if (mountedRef.current && !signal?.aborted) {
      setCorpusLoading(true);
      setCorpusError(null);
    }
    try {
      const data = await listCorpusPapers(signal);
      if (!mountedRef.current || signal?.aborted) return;
      setCorpus(data);
    } catch (err) {
      if (!mountedRef.current || isAbortError(err, signal)) return;
      setCorpusError(
        err instanceof Error ? err.message : "Unable to load indexed corpus papers.",
      );
    } finally {
      if (mountedRef.current && !signal?.aborted) {
        setCorpusLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    void refreshHealth(controller.signal);
    void refreshCorpus(controller.signal);

    return () => {
      mountedRef.current = false;
      controller.abort();
    };
  }, [refreshHealth, refreshCorpus]);

  const setLatestInvestigation = useCallback((res: WorkflowResponse | null) => {
    setHistoryState((prev) => ({
      ...prev,
      latestInvestigation: res,
    }));
  }, []);

  const recordInvestigation = useCallback((response: WorkflowResponse) => {
    const entry: InvestigationHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      question: response.question,
      timestamp: new Date().toISOString(),
      status: response.status,
      total_llm_calls: response.total_llm_calls,
      total_duration_ms: response.total_duration_ms,
      response,
    };
    setHistoryState((prev) => {
      const nextHistory = [entry, ...prev.history].slice(0, MAX_HISTORY_ITEMS);
      persistHistory(nextHistory);
      return {
        history: nextHistory,
        latestInvestigation: response,
      };
    });
  }, []);

  const selectHistoryEntry = useCallback((id: string) => {
    setHistoryState((prev) => {
      const match = prev.history.find((entry) => entry.id === id);
      if (!match) return prev;
      return {
        ...prev,
        latestInvestigation: match.response,
      };
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistoryState({ history: [], latestInvestigation: null });
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const setResearchMode = useCallback((mode: ResearchMode) => {
    setResearchModeState(mode);
    persistResearchMode(mode);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      researchMode,
      setResearchMode,
      isAdvancedMode: researchMode === "advanced",
      backendStatus,
      corpus,
      corpusLoading,
      corpusError,
      refreshHealth,
      refreshCorpus,
      verifyHandoff,
      setVerifyHandoff,
      latestInvestigation: historyState.latestInvestigation,
      setLatestInvestigation,
      history: historyState.history,
      recordInvestigation,
      selectHistoryEntry,
      clearHistory,
    }),
    [
      researchMode,
      setResearchMode,
      backendStatus,
      corpus,
      corpusLoading,
      corpusError,
      refreshHealth,
      refreshCorpus,
      verifyHandoff,
      historyState,
      setLatestInvestigation,
      recordInvestigation,
      selectHistoryEntry,
      clearHistory,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside a SessionProvider.");
  }
  return ctx;
}
