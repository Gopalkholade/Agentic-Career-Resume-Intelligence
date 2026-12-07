'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  analyzeResume,
  ApiError,
  approveResume,
  checkHealth,
  deleteSession as deleteRemoteSession,
  fetchTrace,
  listSessions,
  saveSession,
} from './api';
import { createBlankSession, createDemoSession } from './demo';
import { DEFAULT_FONT_ID, isFontId } from './fonts';
import type {
  AnalyzeResponse,
  ApprovalStatus,
  BulletDiff,
  FontId,
  Phase,
  PreviewMode,
  ResumeInputs,
  Session,
  TemplateId,
  ToastMessage,
  TraceEvent,
} from './types';
import {
  buildAcceptedMarkdown,
  buildTraceEvents,
  computeLiveAtsScore,
  countPlaceholders,
  deriveBulletDiffs,
  deriveKeywordGaps,
  effectiveDiffText,
  hasAnyPlaceholder,
  stepsForPhase,
} from './utils';

const STORAGE_KEY = 'acri.workspace.v1';

interface WorkspaceState {
  sessions: Session[];
  activeId: string;
  toasts: ToastMessage[];
}

type Action =
  | { type: 'HYDRATE'; sessions: Session[]; activeId: string }
  | { type: 'MERGE_REMOTE_SESSIONS'; sessions: Session[] }
  | { type: 'SELECT_SESSION'; id: string }
  | { type: 'CREATE_SESSION' }
  | { type: 'DELETE_SESSION'; id: string }
  | { type: 'PATCH_INPUT'; patch: Partial<ResumeInputs> }
  | { type: 'PATCH_SESSION'; patch: Partial<Session> }
  | { type: 'ANALYZE_START'; sessionId: string; runId: string }
  | { type: 'ADVANCE_STEPS'; sessionId: string; runId: string }
  | {
      type: 'ANALYZE_SUCCESS';
      sessionId: string;
      runId: string;
      response: AnalyzeResponse;
      elapsedMs: number;
    }
  | { type: 'ANALYZE_ERROR'; sessionId: string; runId: string; message: string }
  | { type: 'ANALYZE_ABORT'; sessionId: string; runId: string }
  | { type: 'APPROVE_START'; sessionId: string }
  | { type: 'APPROVE_SUCCESS'; sessionId: string; response: AnalyzeResponse }
  | { type: 'APPROVE_ERROR'; sessionId: string; message: string }
  | { type: 'SET_ARTIFACT'; sessionId: string; artifactId: string }
  | { type: 'LOCAL_APPROVE'; approved: boolean }
  | { type: 'SET_DIFF_STATUS'; id: string; status: BulletDiff['status'] }
  | { type: 'EDIT_DIFF'; id: string; text: string }
  | { type: 'ACCEPT_ALL_VERIFIED' }
  | { type: 'REJECT_ALL' }
  | { type: 'RESET_DIFFS' }
  | { type: 'SET_PREVIEW_MODE'; mode: PreviewMode }
  | { type: 'SET_AUTOFIT'; value: boolean }
  | { type: 'SET_TEMPLATE'; template: TemplateId }
  | { type: 'SET_FONT_ID'; fontId: FontId }
  | { type: 'SET_FONT_SCALE'; value: number }
  | { type: 'SET_ACTIVE_GAP'; keyword: string | null }
  | {
      type: 'SET_TRACE';
      sessionId: string;
      runId: string;
      traceId: string;
      events: TraceEvent[];
      langfuseConfigured: boolean;
    }
  | { type: 'SET_ACTION'; sessionId: string; message: string; status: Session['actionStatus'] }
  | { type: 'ADD_TOAST'; toast: ToastMessage }
  | { type: 'DISMISS_TOAST'; id: string };

function mapActive(state: WorkspaceState, updater: (session: Session) => Session): WorkspaceState {
  return {
    ...state,
    sessions: state.sessions.map((session) =>
      session.id === state.activeId ? updater(session) : session,
    ),
  };
}

/** Route async results to the session that started them, not the active one. */
function mapSession(
  state: WorkspaceState,
  sessionId: string,
  updater: (session: Session) => Session,
): WorkspaceState {
  return {
    ...state,
    sessions: state.sessions.map((session) =>
      session.id === sessionId ? updater(session) : session,
    ),
  };
}

function approvalToPhase(status: string): Phase {
  if (status === 'approved') return 'approved';
  if (status === 'rejected') return 'rejected';
  return 'review';
}

function approvalToStatus(status: string): ApprovalStatus {
  if (status === 'approved') return 'approved';
  if (status === 'rejected') return 'rejected';
  return 'pending';
}

function withLiveScore(session: Session): Session {
  return { ...session, liveAtsScore: computeLiveAtsScore(session) };
}

function reviewLocked(session: Session): boolean {
  return session.phase === 'approved' || session.phase === 'rejected';
}

/**
 * Snapshots written by older clients can miss newer fields. Merge them over a
 * blank session so hydration never crashes a pane on undefined arrays.
 */
function normalizeSession(session: Session): Session {
  const fallback = createBlankSession(0);
  const id = session.id || fallback.id;
  return {
    ...fallback,
    ...session,
    id,
    sessionId: session.sessionId || id,
    runId: session.runId ?? null,
    artifactId: session.artifactId ?? null,
    fontId: isFontId(session.fontId) ? session.fontId : DEFAULT_FONT_ID,
    inputs: {
      ...fallback.inputs,
      ...(session.inputs ?? {}),
      candidateFacts: session.inputs?.candidateFacts ?? [],
    },
    agentSteps: session.agentSteps ?? fallback.agentSteps,
    keywordGaps: session.keywordGaps ?? [],
    diffs: session.diffs ?? [],
    errors: session.errors ?? [],
    traceEvents: session.traceEvents ?? [],
  };
}

function applyAnalysis(
  session: Session,
  response: AnalyzeResponse,
  elapsedMs: number,
): Session {
  const gaps = deriveKeywordGaps(response.match, response.requirements);
  const diffs = deriveBulletDiffs(
    response.generation,
    session.inputs.resumeText,
    gaps,
    response.requirements,
  );
  const baseline =
    response.match?.match_score != null
      ? Math.round(response.match.match_score * 100)
      : session.baselineAtsScore;
  const phase = approvalToPhase(response.approval_status);
  const steps = stepsForPhase(phase, elapsedMs).map((step, index) => ({
    ...step,
    durationMs: Math.max(380, Math.round(elapsedMs * (0.18 + index * 0.08))),
  }));
  const summaries = buildTraceEvents(response.requirements, response.match, response.generation);
  const next: Session = {
    ...session,
    title: `${response.requirements?.company || 'Target company'} — ${
      response.requirements?.title || 'Tailored role'
    }`,
    company: response.requirements?.company || 'Target company',
    role: response.requirements?.title || 'Target role',
    phase,
    approvalStatus: approvalToStatus(response.approval_status),
    traceId: response.trace_id,
    requirements: response.requirements,
    match: response.match,
    generation: response.generation,
    keywordGaps: gaps,
    diffs,
    baselineAtsScore: baseline,
    agentSteps: steps.map((step, index) => ({
      ...step,
      summary: summaries[index] ?? step.summary,
      durationMs:
        response.approval_status === 'pending' || phase === 'review'
          ? Math.max(420, Math.round(elapsedMs / 4) + index * 210)
          : step.durationMs,
    })),
    errors: response.errors,
    elapsedMs,
    artifactId: null,
    traceEvents: [],
    isDemo: false,
    startedAt: null,
    actionStatus: response.errors.length ? 'error' : 'ok',
    lastAction: response.errors.length
      ? 'Pipeline completed with warnings'
      : 'Pipeline complete · awaiting human approval',
    activeGap: null,
  };
  return withLiveScore(next);
}

const initialState: WorkspaceState = (() => {
  const demo = createDemoSession();
  return { sessions: [demo], activeId: demo.id, toasts: [] };
})();

function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case 'HYDRATE': {
      const sessions = (action.sessions.length ? action.sessions : state.sessions).map(
        normalizeSession,
      );
      const activeId = sessions.some((session) => session.id === action.activeId)
        ? action.activeId
        : sessions[0]?.id ?? state.activeId;
      return { ...state, sessions, activeId };
    }
    case 'MERGE_REMOTE_SESSIONS': {
      // Local snapshots win for ids already present: they may contain unsynced edits.
      const known = new Set(state.sessions.map((session) => session.id));
      const incoming = action.sessions
        .filter((session) => session.id && !known.has(session.id))
        .map(normalizeSession);
      if (!incoming.length) return state;
      return { ...state, sessions: [...state.sessions, ...incoming] };
    }
    case 'SELECT_SESSION':
      return state.sessions.some((session) => session.id === action.id)
        ? { ...state, activeId: action.id }
        : state;
    case 'CREATE_SESSION': {
      const created = createBlankSession(state.sessions.length + 1);
      return {
        ...state,
        sessions: [created, ...state.sessions],
        activeId: created.id,
        toasts: [
          ...state.toasts,
          {
            id: `toast-${Date.now()}`,
            tone: 'info',
            title: 'New tailoring session',
            detail: 'Paste a master resume and a target JD to begin.',
          },
        ],
      };
    }
    case 'DELETE_SESSION': {
      if (state.sessions.length <= 1) return state;
      const sessions = state.sessions.filter((session) => session.id !== action.id);
      return {
        ...state,
        sessions,
        activeId: state.activeId === action.id ? sessions[0].id : state.activeId,
      };
    }
    case 'PATCH_INPUT':
      return mapActive(state, (session) => ({
        ...session,
        inputs: { ...session.inputs, ...action.patch },
      }));
    case 'PATCH_SESSION':
      return mapActive(state, (session) => ({ ...session, ...action.patch }));
    case 'ANALYZE_START':
      return mapSession(state, action.sessionId, (session) => ({
        ...session,
        runId: action.runId,
        phase: 'analyzing',
        approvalStatus: 'pending',
        errors: [],
        startedAt: Date.now(),
        elapsedMs: null,
        traceId: null,
        artifactId: null,
        activeGap: null,
        requirements: null,
        match: null,
        generation: null,
        keywordGaps: [],
        diffs: [],
        traceEvents: [],
        agentSteps: stepsForPhase('analyzing', 0),
        actionStatus: 'working',
        lastAction: 'Running 4-stage agent pipeline…',
      }));
    case 'ADVANCE_STEPS':
      return mapSession(state, action.sessionId, (session) => {
        if (session.phase !== 'analyzing' || session.runId !== action.runId) return session;
        const steps = session.agentSteps.map((step) => ({ ...step }));
        const running = steps.findIndex((step) => step.status === 'running');
        if (running >= 0) {
          steps[running].status = 'completed';
          steps[running].durationMs = Math.round(700 + Math.random() * 900);
          const next = steps.findIndex((step) => step.status === 'queued');
          if (next >= 0) steps[next].status = 'running';
        } else {
          const next = steps.findIndex((step) => step.status === 'queued');
          if (next >= 0) steps[next].status = 'running';
        }
        return { ...session, agentSteps: steps };
      });
    case 'ANALYZE_SUCCESS':
      return mapSession(state, action.sessionId, (session) =>
        session.runId === action.runId
          ? applyAnalysis(session, action.response, action.elapsedMs)
          : session,
      );
    case 'ANALYZE_ERROR':
      return mapSession(state, action.sessionId, (session) => {
        if (session.runId !== action.runId) return session;
        return {
          ...session,
          phase: session.generation ? 'review' : 'error',
          errors: [...session.errors, action.message],
          actionStatus: 'error',
          lastAction: 'Analysis failed',
          startedAt: null,
          agentSteps: session.agentSteps.map((step, index) =>
            step.status === 'running'
              ? { ...step, status: 'error', summary: action.message }
              : index === 0 && step.status === 'queued'
                ? { ...step, status: 'error', summary: action.message }
                : step,
          ),
        };
      });
    case 'ANALYZE_ABORT':
      return mapSession(state, action.sessionId, (session) => {
        if (session.runId !== action.runId) return session;
        return {
          ...session,
          phase: session.generation ? 'review' : 'idle',
          startedAt: null,
          actionStatus: 'idle',
          lastAction: 'Generation stopped by user',
          agentSteps: stepsForPhase('idle', 0),
        };
      });
    case 'APPROVE_START':
      return mapSession(state, action.sessionId, (session) => ({
        ...session,
        actionStatus: 'working',
        lastAction: 'Recording approval decision…',
      }));
    case 'APPROVE_SUCCESS': {
      return mapSession(state, action.sessionId, (session) => {
        const next: Session = {
          ...session,
          approvalStatus: approvalToStatus(action.response.approval_status),
          phase: approvalToPhase(action.response.approval_status),
          generation: action.response.generation ?? session.generation,
          artifactId: null,
          errors: action.response.errors,
          actionStatus: action.response.errors.length ? 'error' : 'ok',
          lastAction:
            action.response.approval_status === 'approved'
              ? 'Approved · PDF export unlocked'
              : 'Rejected · nothing was exported',
        };
        return withLiveScore(next);
      });
    }
    case 'APPROVE_ERROR':
      return mapSession(state, action.sessionId, (session) => ({
        ...session,
        actionStatus: 'error',
        lastAction: action.message,
        errors: [...session.errors, action.message],
      }));
    case 'SET_ARTIFACT':
      return mapSession(state, action.sessionId, (session) => ({
        ...session,
        artifactId: action.artifactId,
      }));
    case 'LOCAL_APPROVE':
      return mapActive(state, (session) =>
        withLiveScore({
          ...session,
          approvalStatus: action.approved ? 'approved' : 'rejected',
          phase: action.approved ? 'approved' : 'rejected',
          actionStatus: 'ok',
          lastAction: action.approved
            ? 'Demo approved · PDF export unlocked'
            : 'Demo rejected · nothing will be exported',
        }),
      );
    case 'SET_DIFF_STATUS':
      return mapActive(state, (session) => {
        if (reviewLocked(session)) return session;
        return withLiveScore({
          ...session,
          diffs: session.diffs.map((diff) =>
            diff.id === action.id ? { ...diff, status: action.status } : diff,
          ),
        });
      });
    case 'EDIT_DIFF':
      return mapActive(state, (session) => {
        if (reviewLocked(session)) return session;
        return withLiveScore({
          ...session,
          diffs: session.diffs.map((diff) =>
            diff.id === action.id
              ? {
                  ...diff,
                  editedText: action.text.trim() || undefined,
                  status: action.text.trim() ? 'edited' : 'pending',
                }
              : diff,
          ),
        });
      });
    case 'ACCEPT_ALL_VERIFIED':
      return mapActive(state, (session) => {
        if (reviewLocked(session)) return session;
        return withLiveScore({
          ...session,
          diffs: session.diffs.map((diff) => {
            if (diff.status !== 'pending') return diff;
            if (hasAnyPlaceholder(effectiveDiffText(diff))) return diff;
            return { ...diff, status: 'accepted' };
          }),
        });
      });
    case 'REJECT_ALL':
      return mapActive(state, (session) => {
        if (reviewLocked(session)) return session;
        return withLiveScore({
          ...session,
          diffs: session.diffs.map((diff) =>
            diff.status === 'pending' ? { ...diff, status: 'rejected' } : diff,
          ),
        });
      });
    case 'RESET_DIFFS':
      return mapActive(state, (session) => {
        if (reviewLocked(session)) return session;
        return withLiveScore({
          ...session,
          diffs: session.diffs.map((diff) => ({
            ...diff,
            status: 'pending',
            editedText: undefined,
          })),
        });
      });
    case 'SET_PREVIEW_MODE':
      return mapActive(state, (session) => ({ ...session, previewMode: action.mode }));
    case 'SET_AUTOFIT':
      return mapActive(state, (session) => ({
        ...session,
        autoFitOnePage: action.value,
        fontScale: action.value ? 9.5 : session.fontScale,
      }));
    case 'SET_TEMPLATE':
      return mapActive(state, (session) => ({ ...session, template: action.template }));
    case 'SET_FONT_ID':
      return mapActive(state, (session) => ({ ...session, fontId: action.fontId }));
    case 'SET_FONT_SCALE':
      return mapActive(state, (session) => ({
        ...session,
        fontScale: action.value,
        autoFitOnePage: false,
      }));
    case 'SET_ACTIVE_GAP':
      return mapActive(state, (session) => ({ ...session, activeGap: action.keyword }));
    case 'SET_TRACE':
      return mapSession(state, action.sessionId, (session) => {
        if (
          session.runId !== action.runId ||
          session.traceId !== action.traceId ||
          session.phase === 'analyzing'
        ) {
          return session;
        }
        return {
          ...session,
          traceEvents: action.events,
          langfuseConfigured: action.langfuseConfigured,
        };
      });
    case 'SET_ACTION':
      return mapSession(state, action.sessionId, (session) => ({
        ...session,
        lastAction: action.message,
        actionStatus: action.status,
      }));
    case 'ADD_TOAST':
      return { ...state, toasts: [...state.toasts.slice(-3), action.toast] };
    case 'DISMISS_TOAST':
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) };
    default:
      return state;
  }
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  activeSession: Session;
  dispatch: React.Dispatch<Action>;
  notify: (tone: ToastMessage['tone'], title: string, detail?: string) => void;
  dismissToast: (id: string) => void;
  selectSession: (id: string) => void;
  createSession: () => void;
  deleteSession: (id: string) => void;
  updateInput: (patch: Partial<ResumeInputs>) => void;
  analyze: (overrides?: Partial<ResumeInputs>) => Promise<void>;
  stop: () => void;
  approve: (approved: boolean) => Promise<void>;
  setPreviewMode: (mode: PreviewMode) => void;
  setTemplate: (template: TemplateId) => void;
  setFontId: (fontId: FontId) => void;
  setFontScale: (value: number) => void;
  setAutoFit: (value: boolean) => void;
  setActiveGap: (keyword: string | null) => void;
  backendOnline: boolean | null;
  isAnalyzing: boolean;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const hydrated = useRef(false);
  const firstPersist = useRef(true);
  const remoteHydrated = useRef(false);
  const persistTimer = useRef<number | null>(null);
  const localPersistTimer = useRef<number | null>(null);
  const pendingBackendSave = useRef<{ id: string; snapshot: Session } | null>(null);

  const activeSession = useMemo(
    () => state.sessions.find((session) => session.id === state.activeId) ?? state.sessions[0],
    [state.sessions, state.activeId],
  );

  const notify = useCallback(
    (tone: ToastMessage['tone'], title: string, detail?: string) => {
      dispatch({
        type: 'ADD_TOAST',
        toast: { id: `toast-${Date.now()}-${Math.random()}`, tone, title, detail },
      });
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    dispatch({ type: 'DISMISS_TOAST', id });
  }, []);

  const flushPendingBackendSave = useCallback(() => {
    const pending = pendingBackendSave.current;
    pendingBackendSave.current = null;
    if (!pending) return;
    void saveSession(pending.id, {
      title: pending.snapshot.title,
      company: pending.snapshot.company,
      role: pending.snapshot.role,
      trace_id: pending.snapshot.traceId,
      snapshot: pending.snapshot,
    }).catch(() => undefined);
  }, []);

  // Hydrate from localStorage once, then persist.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { sessions?: Session[]; activeId?: string };
        if (Array.isArray(parsed.sessions) && parsed.sessions.length) {
          dispatch({
            type: 'HYDRATE',
            sessions: parsed.sessions,
            activeId: parsed.activeId ?? parsed.sessions[0].id,
          });
        }
      }
    } catch {
      // Corrupt storage is non-fatal; the demo session remains.
    }
    hydrated.current = true;
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    if (firstPersist.current) {
      firstPersist.current = false;
      return;
    }
    if (localPersistTimer.current !== null) window.clearTimeout(localPersistTimer.current);
    localPersistTimer.current = window.setTimeout(() => {
      localPersistTimer.current = null;
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ sessions: state.sessions, activeId: state.activeId }),
        );
      } catch {
        // Quota or privacy mode; persistence is best-effort.
      }
    }, 350);
    return () => {
      if (localPersistTimer.current !== null) {
        window.clearTimeout(localPersistTimer.current);
        localPersistTimer.current = null;
      }
    };
  }, [state.sessions, state.activeId]);

  // Merge server-side sessions once the backend is reachable. localStorage stays
  // the instant cache; the backend restores sessions on other devices/clear-cache.
  useEffect(() => {
    if (backendOnline !== true || remoteHydrated.current) return;
    let cancelled = false;
    let retryTimer: number | null = null;
    const attempt = () => {
      void listSessions(100)
        .then((records) => {
          if (cancelled) return;
          remoteHydrated.current = true;
          const sessions = records
            .filter((record) => record.snapshot && typeof record.snapshot === 'object')
            .map((record) => ({
              ...record.snapshot,
              id: record.id,
              sessionId: record.id,
            }));
          if (!sessions.length) return;
          dispatch({ type: 'MERGE_REMOTE_SESSIONS', sessions });
          notify(
            'info',
            'Workspace history restored',
            `${sessions.length} session${sessions.length === 1 ? '' : 's'} synced from the backend.`,
          );
        })
        .catch(() => {
          if (!cancelled) retryTimer = window.setTimeout(attempt, 5_000);
        });
    };
    attempt();
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [backendOnline, notify]);

  // Persist the active non-demo session to the backend, debounced so typing and
  // streaming step updates do not spam the API.
  useEffect(() => {
    if (backendOnline !== true) return;
    if (!activeSession || activeSession.isDemo || !activeSession.id) return;
    // Do not persist mid-flight state: a reload would restore a session stuck in
    // "analyzing" with no request behind it. The post-response state saves normally.
    if (activeSession.phase === 'analyzing') return;
    const snapshot = activeSession;
    pendingBackendSave.current = { id: snapshot.id, snapshot };
    if (persistTimer.current !== null) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      persistTimer.current = null;
      const pending = pendingBackendSave.current;
      pendingBackendSave.current = null;
      if (!pending) return;
      void saveSession(pending.id, {
        title: pending.snapshot.title,
        company: pending.snapshot.company,
        role: pending.snapshot.role,
        trace_id: pending.snapshot.traceId,
        snapshot: pending.snapshot,
      }).catch(() => undefined);
    }, 900);
    return () => {
      if (persistTimer.current !== null) {
        window.clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
    };
  }, [activeSession, backendOnline]);

  useEffect(() => {
    const flush = () => flushPendingBackendSave();
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flushPendingBackendSave();
    };
  }, [flushPendingBackendSave]);

  // Advance the visual timeline while the request is in flight.
  useEffect(() => {
    if (activeSession?.phase !== 'analyzing') return;
    const sessionId = activeSession.id;
    const runId = activeSession.runId;
    if (!runId) return;
    const timer = window.setInterval(
      () => dispatch({ type: 'ADVANCE_STEPS', sessionId, runId }),
      1150,
    );
    return () => window.clearInterval(timer);
  }, [activeSession?.phase, activeSession?.id, activeSession?.runId]);

  // Backend health probe.
  useEffect(() => {
    let cancelled = false;
    async function probe() {
      const online = await checkHealth();
      if (!cancelled) setBackendOnline(online);
    }
    void probe();
    const timer = window.setInterval(probe, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const analyze = useCallback(
    async (overrides?: Partial<ResumeInputs>) => {
      if (!activeSession) return;
      const sessionId = activeSession.id;
      const mergedInputs = { ...activeSession.inputs, ...overrides };
      const {
        jobDescription,
        jobUrl,
        jobInputMode,
        resumeText,
        candidateFacts,
        steeringInstruction,
        seniority,
        optimizationMode,
      } = mergedInputs;
      if (!resumeText.trim()) {
        notify('warning', 'Master resume required', 'Paste resume text or upload a PDF/DOCX/JSON file.');
        return;
      }
      const jobText = jobInputMode === 'url' ? jobUrl.trim() : jobDescription.trim();
      if (!jobText) {
        notify(
          'warning',
          jobInputMode === 'url' ? 'Job URL required' : 'Target job description required',
          'Add the role you want to tailor against.',
        );
        return;
      }

      if (overrides) dispatch({ type: 'PATCH_INPUT', patch: overrides });

      const hints = [
        seniority !== 'auto' ? `Target seniority: ${seniority}.` : '',
        optimizationMode === 'strict_one_page'
          ? 'Optimization mode: strict one page. Prefer concise, high-impact bullets.'
          : optimizationMode === 'keyword_aggressive'
            ? 'Optimization mode: keyword aggressive. Surface exact JD terminology where grounded.'
            : '',
        steeringInstruction.trim()
          ? `Additional candidate instruction: ${steeringInstruction.trim()}`
          : '',
      ].filter(Boolean);
      const structuredFacts = (candidateFacts ?? [])
        .map((fact) => ({
          ...fact,
          fact_id: fact.fact_id.trim(),
          source: fact.source.trim() || 'manual',
          kind: fact.kind.trim() || 'other',
          text: fact.text.trim(),
          url: fact.url?.trim() ? fact.url.trim() : null,
        }))
        .filter((fact) => fact.fact_id && fact.text);

      controllersRef.current.get(sessionId)?.abort();
      const controller = new AbortController();
      controllersRef.current.set(sessionId, controller);
      const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      dispatch({ type: 'ANALYZE_START', sessionId, runId });
      const started = performance.now();

      try {
        const response = await analyzeResume(
          {
            resume_text: resumeText,
            candidate_facts: structuredFacts.length ? structuredFacts : undefined,
            hints: hints.length ? hints : undefined,
            ...(jobInputMode === 'url'
              ? { job_url: jobUrl.trim() }
              : { job_description: jobDescription.trim() }),
          },
          controller.signal,
        );

        const steering = steeringInstruction.trim();
        if (steering && response.generation) {
          dispatch({
            type: 'SET_ACTION',
            sessionId,
            message: `Steering applied: ${steering}`,
            status: 'ok',
          });
        }

        const elapsed = performance.now() - started;
        dispatch({ type: 'ANALYZE_SUCCESS', sessionId, runId, response, elapsedMs: elapsed });
        const seniorityNote = seniority !== 'auto' ? ` · target ${seniority}` : '';
        notify(
          response.errors.length ? 'warning' : 'success',
          response.errors.length ? 'Pipeline completed with warnings' : 'Analysis ready for review',
          `${response.generation?.resume_json.length ?? 0} sections · ${
            response.match?.missing_skills.length ?? 0
          } missing keywords${seniorityNote}`,
        );

        void fetchTrace(response.trace_id)
          .then((trace) =>
            dispatch({
              type: 'SET_TRACE',
              sessionId,
              runId,
              traceId: response.trace_id,
              events: trace.events,
              langfuseConfigured: trace.langfuse_configured,
            }),
          )
          .catch(() => undefined);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          if (controllersRef.current.get(sessionId) === controller) {
            dispatch({ type: 'ANALYZE_ABORT', sessionId, runId });
            notify('info', 'Generation stopped', 'The in-flight request was cancelled in the browser.');
          }
          return;
        }
        const message =
          error instanceof ApiError
            ? error.detail
            : error instanceof Error
              ? error.message
              : String(error);
        dispatch({ type: 'ANALYZE_ERROR', sessionId, runId, message });
        notify('error', 'Analysis failed', message);
      } finally {
        if (controllersRef.current.get(sessionId) === controller) {
          controllersRef.current.delete(sessionId);
        }
      }
    },
    [activeSession, notify],
  );

  const stop = useCallback(() => {
    if (activeSession) controllersRef.current.get(activeSession.id)?.abort();
  }, [activeSession?.id]);

  const approve = useCallback(
    async (approved: boolean) => {
      if (!activeSession) return;
      if (activeSession.isDemo) {
        dispatch({ type: 'LOCAL_APPROVE', approved });
        notify(
          approved ? 'success' : 'info',
          approved ? 'Demo approved' : 'Demo rejected',
          approved
            ? 'PDF export is unlocked for this sample session.'
            : 'No output will be exported for this sample session.',
        );
        return;
      }
      if (!activeSession.traceId) {
        notify('warning', 'No trace to approve', 'Run the pipeline before approving output.');
        return;
      }
      if (approved) {
        const placeholders = countPlaceholders(activeSession.diffs);
        if (placeholders > 0) {
          notify(
            'error',
            'Verify placeholder metrics first',
            `${placeholders} accepted bullet${placeholders > 1 ? 's contain' : ' contains'} an unresolved [X] placeholder.`,
          );
          return;
        }
      }

      const sessionId = activeSession.id;
      const traceId = activeSession.traceId;
      const edits = approved ? buildAcceptedMarkdown(activeSession) : undefined;
      dispatch({ type: 'APPROVE_START', sessionId });
      try {
        const response = await approveResume({
          trace_id: traceId,
          approved,
          edits,
          reviewer: 'web-workbench',
        });
        dispatch({ type: 'APPROVE_SUCCESS', sessionId, response });
        notify(
          approved ? 'success' : 'info',
          approved ? 'Approved · final output unlocked' : 'Output rejected',
          approved
            ? 'The server recorded your approval. PDF export now calls /finalize.'
            : 'The server recorded the rejection. Nothing was exported.',
        );
      } catch (error) {
        const message =
          error instanceof ApiError ? error.detail : error instanceof Error ? error.message : String(error);
        dispatch({ type: 'APPROVE_ERROR', sessionId, message });
        notify('error', 'Approval failed', message);
      }
    },
    [activeSession, notify],
  );

  const value: WorkspaceContextValue = {
    state,
    activeSession,
    dispatch,
    notify,
    dismissToast,
    selectSession: (id) => {
      flushPendingBackendSave();
      dispatch({ type: 'SELECT_SESSION', id });
    },
    createSession: () => {
      flushPendingBackendSave();
      dispatch({ type: 'CREATE_SESSION' });
    },
    deleteSession: (id) => {
      flushPendingBackendSave();
      const target = state.sessions.find((session) => session.id === id);
      dispatch({ type: 'DELETE_SESSION', id });
      if (backendOnline && target && !target.isDemo) {
        void deleteRemoteSession(id).catch(() => undefined);
      }
    },
    updateInput: (patch) => dispatch({ type: 'PATCH_INPUT', patch }),
    analyze,
    stop,
    approve,
    setPreviewMode: (mode) => dispatch({ type: 'SET_PREVIEW_MODE', mode }),
    setTemplate: (template) => dispatch({ type: 'SET_TEMPLATE', template }),
    setFontId: (fontId) => dispatch({ type: 'SET_FONT_ID', fontId }),
    setFontScale: (value) => dispatch({ type: 'SET_FONT_SCALE', value }),
    setAutoFit: (value) => dispatch({ type: 'SET_AUTOFIT', value }),
    setActiveGap: (keyword) => dispatch({ type: 'SET_ACTIVE_GAP', keyword }),
    backendOnline,
    isAnalyzing: activeSession?.phase === 'analyzing',
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return context;
}
