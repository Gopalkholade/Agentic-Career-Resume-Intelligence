// ---------------------------------------------------------------------------
// Canonical UI contract (verbatim from Guide/frontend_architecture_typeui_specification.md)
// ---------------------------------------------------------------------------

export type DiffStatus = 'pending' | 'accepted' | 'rejected' | 'edited';

export interface AgentStep {
  id: string;
  agentName: 'JD_DECONSTRUCTOR' | 'GAP_MAPPER' | 'REWRITE_AGENT' | 'ATS_AUDITOR';
  label: string;
  status: 'queued' | 'running' | 'completed' | 'error';
  durationMs?: number;
  summary?: string;
}

export interface KeywordGap {
  keyword: string;
  category: 'hard_skill' | 'domain' | 'leadership' | 'tool';
  status: 'matched' | 'partial' | 'missing';
  importance: 'required' | 'preferred';
}

export interface BulletDiff {
  id: string;
  section: 'experience' | 'projects' | 'summary' | 'skills' | 'education' | 'other';
  entityTitle: string; // e.g., "Senior AI Engineer @ Acme"
  originalText: string;
  proposedText: string;
  editedText?: string;
  rationale: string;
  matchedKeywords: string[];
  requiresMetricInput: boolean; // True if proposedText contains placeholders like [X]%
  status: DiffStatus;
}

export interface ResumeIntelligenceState {
  sessionId: string;
  baselineAtsScore: number;
  liveAtsScore: number;
  agentSteps: AgentStep[];
  keywordGaps: KeywordGap[];
  diffs: BulletDiff[];
  previewMode: 'visual' | 'ats_xray';
  autoFitOnePage: boolean;
}

// ---------------------------------------------------------------------------
// Backend contract (src/agent/schemas.py + src/agent/api/app.py)
// ---------------------------------------------------------------------------

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface BackendRequirements {
  title: string;
  company: string;
  required_skills: string[];
  preferred_skills: string[];
  responsibilities: string[];
  seniority: string;
  years_experience: number | null;
  education: string[];
  certifications: string[];
  keywords: string[];
  domain: string;
}

export interface BackendEvidence {
  fact_id: string;
  source: string;
  snippet: string;
  score: number;
}

export interface BackendMatch {
  matched_skills: string[];
  missing_skills: string[];
  partial_skills: string[];
  match_score: number;
  evidence: BackendEvidence[];
}

export interface BackendResumeSection {
  heading: string;
  bullets: string[];
}

export interface BackendGeneration {
  resume_markdown: string;
  cover_letter_markdown: string;
  resume_json: BackendResumeSection[];
  grounded_fact_ids: string[];
  ungrounded_flags: string[];
}

export interface CandidateFact {
  fact_id: string;
  source: string;
  kind: string;
  text: string;
  url?: string | null;
  verified: boolean;
  claimed: boolean;
}

export interface AnalyzeResponse {
  trace_id: string;
  approval_status: string;
  interrupted: boolean;
  requirements: BackendRequirements | null;
  match: BackendMatch | null;
  generation: BackendGeneration | null;
  errors: string[];
}

export interface TraceEvent {
  event: string;
  [key: string]: unknown;
}

export interface TraceResponse {
  trace_id: string;
  events: TraceEvent[];
  next: string[];
  approval_status: string | null;
  langfuse_configured: boolean;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface WorkspaceSessionRecord {
  id: string;
  title: string;
  company: string;
  role: string;
  trace_id: string | null;
  snapshot: Session;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Workspace model
// ---------------------------------------------------------------------------

export type Phase = 'idle' | 'analyzing' | 'review' | 'approved' | 'rejected' | 'error';
export type PreviewMode = 'visual' | 'ats_xray';
export type JobInputMode = 'paste' | 'url';
export type OptimizationMode = 'balanced' | 'strict_one_page' | 'keyword_aggressive';
export type SeniorityOption = 'auto' | 'mid' | 'senior' | 'staff';
export type TemplateId = 'modern' | 'academic' | 'executive';
export type FontId = 'lato' | 'carlito' | 'pt-serif' | 'crimson-text';

export interface ResumeInputs {
  resumeText: string;
  resumeFileName: string | null;
  candidateFacts: CandidateFact[];
  jobDescription: string;
  jobUrl: string;
  jobInputMode: JobInputMode;
  seniority: SeniorityOption;
  optimizationMode: OptimizationMode;
  steeringInstruction: string;
}

export interface SessionMeta {
  id: string;
  title: string;
  company: string;
  role: string;
  createdAt: string;
}

export interface Session extends ResumeIntelligenceState {
  id: string;
  title: string;
  company: string;
  role: string;
  createdAt: string;
  phase: Phase;
  approvalStatus: ApprovalStatus;
  inputs: ResumeInputs;
  template: TemplateId;
  fontId: FontId;
  fontScale: number;
  traceId: string | null;
  runId: string | null;
  artifactId: string | null;
  requirements: BackendRequirements | null;
  match: BackendMatch | null;
  generation: BackendGeneration | null;
  errors: string[];
  isDemo: boolean;
  startedAt: number | null;
  elapsedMs: number | null;
  activeGap: string | null;
  traceEvents: TraceEvent[];
  langfuseConfigured: boolean;
  lastAction: string | null;
  actionStatus: 'idle' | 'working' | 'ok' | 'error';
}

export interface PreviewBullet {
  text: string;
  diffId?: string;
  status: DiffStatus | 'unchanged';
  isPlaceholder: boolean;
}

export interface PreviewSection {
  heading: string;
  kind: 'summary' | 'experience' | 'projects' | 'skills' | 'education' | 'other';
  bullets: PreviewBullet[];
}

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}
