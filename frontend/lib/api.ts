import type {
  AnalyzeResponse,
  CandidateFact,
  FontId,
  Session,
  TemplateId,
  TraceResponse,
  WorkspaceSessionRecord,
} from './types';

const BASE = '/api/backend';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof payload.detail === 'string') return payload.detail;
    if (Array.isArray(payload.detail)) {
      return payload.detail
        .map((item) =>
          typeof item === 'object' && item && 'msg' in item ? String((item as { msg: unknown }).msg) : String(item),
        )
        .join('; ');
    }
    if (typeof payload.message === 'string') return payload.message;
  } catch {
    // fall through
  }
  return response.statusText || `Request failed with status ${response.status}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
        ...init?.headers,
      },
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'Backend unreachable. Start the FastAPI server on http://127.0.0.1:8000 and retry.',
    );
  }
  if (!response.ok) {
    throw new ApiError(response.status, await readError(response));
  }
  return (await response.json()) as T;
}

export interface AnalyzeInput {
  resume_text: string;
  candidate_facts?: CandidateFact[];
  hints?: string[];
  job_description?: string;
  job_url?: string;
  trace_id?: string;
}

export function analyzeResume(input: AnalyzeInput, signal?: AbortSignal): Promise<AnalyzeResponse> {
  return request<AnalyzeResponse>('/analyze', {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
}

export interface ApproveInput {
  trace_id: string;
  approved: boolean;
  edits?: string;
  reviewer?: string;
}

export function approveResume(input: ApproveInput): Promise<AnalyzeResponse> {
  return request<AnalyzeResponse>('/approve', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchTrace(traceId: string): Promise<TraceResponse> {
  return request<TraceResponse>(`/trace/${encodeURIComponent(traceId)}`);
}

export interface FinalizeOptions {
  font?: FontId;
  template?: TemplateId;
  scale?: number;
}

export interface FinalizedPdf {
  blob: Blob;
  artifactId: string | null;
}

export async function finalizePdf(
  traceId: string,
  options: FinalizeOptions = {},
): Promise<FinalizedPdf> {
  const params = new URLSearchParams();
  if (options.font) params.set('font', options.font);
  if (options.template) params.set('template', options.template);
  if (options.scale) params.set('scale', options.scale.toFixed(1));
  const query = params.toString();
  const response = await fetch(
    `${BASE}/finalize/${encodeURIComponent(traceId)}${query ? `?${query}` : ''}`,
    { cache: 'no-store' },
  );
  if (!response.ok) {
    throw new ApiError(response.status, await readError(response));
  }
  return {
    blob: await response.blob(),
    artifactId: response.headers.get('x-artifact-id'),
  };
}

export async function fetchArtifact(artifactId: string): Promise<Blob> {
  const response = await fetch(`${BASE}/artifacts/${encodeURIComponent(artifactId)}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new ApiError(response.status, await readError(response));
  }
  return response.blob();
}

export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${BASE}/health`, { cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Durable workspace sessions (SQLite locally, Postgres in production)
// ---------------------------------------------------------------------------

export interface SessionSnapshotInput {
  title: string;
  company: string;
  role: string;
  trace_id: string | null;
  snapshot: Session;
}

export function listSessions(limit = 100): Promise<WorkspaceSessionRecord[]> {
  return request<WorkspaceSessionRecord[]>(`/sessions?limit=${limit}`);
}

export function fetchSession(sessionId: string): Promise<WorkspaceSessionRecord> {
  return request<WorkspaceSessionRecord>(`/sessions/${encodeURIComponent(sessionId)}`);
}

export function saveSession(
  sessionId: string,
  input: SessionSnapshotInput,
): Promise<WorkspaceSessionRecord> {
  return request<WorkspaceSessionRecord>(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteSession(sessionId: string): Promise<{ deleted: boolean }> {
  return request<{ deleted: boolean }>(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}
