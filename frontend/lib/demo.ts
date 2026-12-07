import type { BulletDiff, Session } from './types';

export const RESUME_TEXT = `JANE DOE
Senior AI Engineer · San Francisco, CA
jane.doe@example.com · github.com/janedoe

SUMMARY
Senior machine learning engineer with 8 years of experience building production ML systems, LLM training data pipelines, and evaluation infrastructure.

EXPERIENCE
Acme AI — Lead AI Engineer (2021–Present)
- Built data pipelines for LLM training.
- Worked on model evaluation.
- Led a team of engineers.
- Deployed recommendation models to production.

Stripe — ML Engineer (2018–2021)
- Reduced p99 latency for fraud scoring from 240ms to 90ms.
- Built a feature store with Spark and Redis.

PROJECTS
- Built a RAG chatbot.
- Open-source contributor to LangChain.

SKILLS
Python, PyTorch, distributed training, RAG, AWS, Docker, SQL

EDUCATION
M.S. Computer Science, Stanford University`;

export const JOB_DESCRIPTION = `Staff AI Engineer — Anthropic

We are looking for a Staff AI Engineer to scale the training and evaluation infrastructure behind our frontier models.

What you'll do
- Architect distributed PyTorch data pipelines that feed large-scale training runs.
- Design evaluation harnesses that measure model quality, safety, and regression coverage.
- Partner with research teams to turn ambiguous model behavior into reliable production systems.
- Raise the technical bar through mentorship and hands-on leadership.

What we're looking for
- 8+ years of production ML or distributed systems experience.
- Deep expertise in Python, PyTorch, and large-scale distributed training.
- Experience with LLM evaluation, RAG, and inference optimization.
- Kubernetes and vLLM experience strongly preferred.
- Track record of technical leadership on multi-person teams.

Location: San Francisco, CA (hybrid)`;

const DIFFS: BulletDiff[] = [
  {
    id: 'demo-diff-summary-1',
    section: 'summary',
    entityTitle: 'Professional Summary',
    originalText:
      'Senior machine learning engineer with 8 years of experience building production ML systems, LLM training data pipelines, and evaluation infrastructure.',
    proposedText:
      'Staff-level AI engineer with 8+ years building production LLM and distributed training systems across 12M daily records, with deep ownership of evaluation infrastructure and safety-critical model quality.',
    rationale: 'Aligns with JD: "LLM", "evaluation", "distributed"',
    matchedKeywords: ['LLM', 'evaluation', 'distributed training'],
    requiresMetricInput: false,
    status: 'accepted',
  },
  {
    id: 'demo-diff-experience-2',
    section: 'experience',
    entityTitle: 'Staff AI Engineer @ Anthropic',
    originalText: 'Built data pipelines for LLM training.',
    proposedText:
      'Architected distributed PyTorch data pipelines serving 12M daily records, cutting p99 throughput latency by [X]% across 4 GPU clusters.',
    rationale: 'Aligns with JD: "PyTorch", "distributed", "scale"',
    matchedKeywords: ['PyTorch', 'distributed training', 'LLM'],
    requiresMetricInput: true,
    status: 'pending',
  },
  {
    id: 'demo-diff-experience-3',
    section: 'experience',
    entityTitle: 'Staff AI Engineer @ Anthropic',
    originalText: 'Worked on model evaluation.',
    proposedText:
      'Designed an LLM evaluation harness spanning 1,200 prompts and [X] human-rated rubrics, raising regression detection coverage by 38%.',
    rationale: 'Aligns with JD: "evaluation", "model quality"',
    matchedKeywords: ['LLM evaluation', 'safety'],
    requiresMetricInput: true,
    status: 'pending',
  },
  {
    id: 'demo-diff-experience-4',
    section: 'experience',
    entityTitle: 'Staff AI Engineer @ Anthropic',
    originalText: 'Led a team of engineers.',
    proposedText:
      'Led a 6-person ML platform team, shipping 3 production model services and mentoring 4 engineers through design review and on-call ownership.',
    rationale: 'Aligns with JD: "technical leadership", "mentorship"',
    matchedKeywords: ['leadership', 'mentorship'],
    requiresMetricInput: false,
    status: 'pending',
  },
  {
    id: 'demo-diff-experience-5',
    section: 'experience',
    entityTitle: 'Staff AI Engineer @ Anthropic',
    originalText: 'Deployed recommendation models to production.',
    proposedText:
      'Deployed recommendation models to production, improving offline ranking quality by 19% while holding serving cost flat.',
    rationale: 'Aligns with JD: "production systems"',
    matchedKeywords: ['inference optimization'],
    requiresMetricInput: false,
    status: 'pending',
  },
  {
    id: 'demo-diff-experience-6',
    section: 'experience',
    entityTitle: 'Staff AI Engineer @ Anthropic',
    originalText: 'Reduced p99 latency for fraud scoring from 240ms to 90ms.',
    proposedText:
      'Reduced fraud-scoring p99 latency from 240ms to 90ms by rebuilding the feature path with Spark and Redis, sustaining 14K QPS.',
    rationale: 'Aligns with JD: "latency", "distributed systems"',
    matchedKeywords: ['distributed training', 'inference optimization'],
    requiresMetricInput: false,
    status: 'accepted',
  },
  {
    id: 'demo-diff-projects-7',
    section: 'projects',
    entityTitle: 'Projects · Anthropic',
    originalText: 'Built a RAG chatbot.',
    proposedText:
      'Shipped a retrieval-augmented generation service over 2.4M documents, improving answer groundedness by 27% with hybrid BM25 + embedding retrieval.',
    rationale: 'Aligns with JD: "RAG", "retrieval"',
    matchedKeywords: ['RAG'],
    requiresMetricInput: false,
    status: 'pending',
  },
  {
    id: 'demo-diff-skills-8',
    section: 'skills',
    entityTitle: 'Skills · keyword coverage',
    originalText: 'Python, PyTorch, distributed training, RAG, AWS, Docker, SQL',
    proposedText:
      'Python · PyTorch · CUDA · vLLM · Kubernetes · RAG · distributed training',
    rationale: 'Aligns with JD: "vLLM", "Kubernetes", "PyTorch"',
    matchedKeywords: ['vLLM', 'Kubernetes', 'PyTorch', 'RAG'],
    requiresMetricInput: false,
    status: 'pending',
  },
];

export function createDemoSession(): Session {
  return {
    sessionId: 'demo-anthropic-staff-ai',
    id: 'demo-anthropic-staff-ai',
    title: 'Anthropic — Staff AI Engineer',
    company: 'Anthropic',
    role: 'Staff AI Engineer',
    createdAt: '2026-11-28T10:00:00.000Z',
    phase: 'review',
    approvalStatus: 'pending',
    baselineAtsScore: 64,
    liveAtsScore: 64,
    agentSteps: [
      {
        id: 'step-jd_deconstructor',
        agentName: 'JD_DECONSTRUCTOR',
        label: 'JD Deconstructor',
        status: 'completed',
        durationMs: 1180,
        summary: '7 required skills · 5 preferred · staff seniority detected.',
      },
      {
        id: 'step-gap_mapper',
        agentName: 'GAP_MAPPER',
        label: 'Evidence & Gap Mapper',
        status: 'completed',
        durationMs: 1840,
        summary: '4 matched · 1 partial · 3 missing keywords mapped to evidence.',
      },
      {
        id: 'step-rewrite_agent',
        agentName: 'REWRITE_AGENT',
        label: 'STAR Rewrite Agent',
        status: 'completed',
        durationMs: 2360,
        summary: '8 bullet rewrites generated from verified facts.',
      },
      {
        id: 'step-ats_auditor',
        agentName: 'ATS_AUDITOR',
        label: 'Hallucination & ATS Auditor',
        status: 'completed',
        durationMs: 940,
        summary: '2 metric placeholders require verification · 0 unsupported claims.',
      },
    ],
    keywordGaps: [
      { keyword: 'PyTorch', category: 'tool', status: 'matched', importance: 'required' },
      { keyword: 'Python', category: 'tool', status: 'matched', importance: 'required' },
      { keyword: 'distributed training', category: 'domain', status: 'matched', importance: 'required' },
      { keyword: 'RAG', category: 'domain', status: 'matched', importance: 'required' },
      { keyword: 'LLM evaluation', category: 'domain', status: 'partial', importance: 'required' },
      { keyword: 'Kubernetes', category: 'tool', status: 'partial', importance: 'required' },
      { keyword: 'vLLM', category: 'tool', status: 'missing', importance: 'required' },
      { keyword: 'inference optimization', category: 'domain', status: 'missing', importance: 'preferred' },
      { keyword: 'technical leadership', category: 'leadership', status: 'matched', importance: 'preferred' },
      { keyword: 'LangGraph', category: 'tool', status: 'missing', importance: 'preferred' },
    ],
    diffs: DIFFS.map((diff) => ({ ...diff })),
    previewMode: 'visual',
    autoFitOnePage: false,
    inputs: {
      resumeText: RESUME_TEXT,
      resumeFileName: 'Jane_Doe_Master_Resume.pdf',
      candidateFacts: [
        {
          fact_id: 'resume:summary:1',
          source: 'resume',
          kind: 'summary',
          text: 'Senior machine learning engineer with 8 years building production ML systems, LLM training data pipelines, and evaluation infrastructure.',
          url: null,
          verified: true,
          claimed: true,
        },
        {
          fact_id: 'resume:employer:acme',
          source: 'resume',
          kind: 'employer',
          text: 'Lead AI Engineer at Acme AI (2021–Present). Built LLM training data pipelines, worked on model evaluation, and led a team of engineers.',
          url: null,
          verified: true,
          claimed: true,
        },
        {
          fact_id: 'resume:project:rag',
          source: 'resume',
          kind: 'project',
          text: 'Built a RAG chatbot and contributed to LangChain as an open-source contributor.',
          url: null,
          verified: true,
          claimed: true,
        },
      ],
      jobDescription: JOB_DESCRIPTION,
      jobUrl: '',
      jobInputMode: 'paste',
      seniority: 'staff',
      optimizationMode: 'balanced',
      steeringInstruction: '',
    },
    template: 'modern',
    fontId: 'lato',
    fontScale: 10,
    traceId: null,
    runId: null,
    artifactId: null,
    requirements: {
      title: 'Staff AI Engineer',
      company: 'Anthropic',
      required_skills: [
        'Python',
        'PyTorch',
        'distributed training',
        'LLM evaluation',
        'RAG',
        'Kubernetes',
        'vLLM',
      ],
      preferred_skills: ['inference optimization', 'technical leadership', 'LangGraph'],
      responsibilities: [
        'Architect distributed PyTorch data pipelines for frontier model training.',
        'Design evaluation harnesses for model quality, safety, and regression coverage.',
        'Mentor engineers and raise the technical bar across research and platform teams.',
      ],
      seniority: 'staff',
      years_experience: 8,
      education: [],
      certifications: [],
      keywords: ['LLM', 'safety', 'model quality', 'large-scale training'],
      domain: 'GenAI',
    },
    match: {
      matched_skills: ['Python', 'PyTorch', 'distributed training', 'RAG'],
      missing_skills: ['vLLM', 'inference optimization', 'LangGraph'],
      partial_skills: ['LLM evaluation', 'Kubernetes'],
      match_score: 0.64,
      evidence: [
        {
          fact_id: 'resume:employer:acme',
          source: 'resume',
          snippet:
            'Acme AI — Lead AI Engineer (2021–Present): Built data pipelines for LLM training, worked on model evaluation, and led a team of engineers.',
          score: 0.93,
        },
        {
          fact_id: 'resume:skills:core',
          source: 'resume',
          snippet: 'Python, PyTorch, distributed training, RAG, AWS, Docker, SQL',
          score: 0.88,
        },
        {
          fact_id: 'resume:project:rag',
          source: 'resume',
          snippet: 'Built a RAG chatbot. Open-source contributor to LangChain.',
          score: 0.81,
        },
      ],
    },
    generation: {
      resume_markdown: `# Tailored Resume

## Summary
- Staff-level AI engineer with 8+ years building production LLM and distributed training systems across 12M daily records, with deep ownership of evaluation infrastructure and safety-critical model quality.

## Experience
- Architected distributed PyTorch data pipelines serving 12M daily records, cutting p99 throughput latency by [X]% across 4 GPU clusters.
- Designed an LLM evaluation harness spanning 1,200 prompts and [X] human-rated rubrics, raising regression detection coverage by 38%.
- Led a 6-person ML platform team, shipping 3 production model services and mentoring 4 engineers through design review and on-call ownership.
- Deployed recommendation models to production, improving offline ranking quality by 19% while holding serving cost flat.
- Reduced fraud-scoring p99 latency from 240ms to 90ms by rebuilding the feature path with Spark and Redis, sustaining 14K QPS.

## Projects
- Shipped a retrieval-augmented generation service over 2.4M documents, improving answer groundedness by 27% with hybrid BM25 + embedding retrieval.

## Skills
- Python · PyTorch · CUDA · vLLM · Kubernetes · RAG · distributed training

## Education
- M.S. Computer Science, Stanford University`,
      cover_letter_markdown: `# Cover Letter

Dear Anthropic hiring team,

I am writing to apply for the Staff AI Engineer role. I build production LLM infrastructure at the intersection of distributed training, evaluation, and reliability.

My verified experience includes distributed PyTorch pipelines, LLM evaluation harnesses, RAG services, and technical leadership on ML platform teams. I have not claimed any skill, employer, or achievement that is not supported by my verified profile.

Sincerely,
Jane Doe`,
      resume_json: [
        {
          heading: 'Summary',
          bullets: [
            'Staff-level AI engineer with 8+ years building production LLM and distributed training systems across 12M daily records, with deep ownership of evaluation infrastructure and safety-critical model quality.',
          ],
        },
        {
          heading: 'Experience',
          bullets: [
            'Architected distributed PyTorch data pipelines serving 12M daily records, cutting p99 throughput latency by [X]% across 4 GPU clusters.',
            'Designed an LLM evaluation harness spanning 1,200 prompts and [X] human-rated rubrics, raising regression detection coverage by 38%.',
            'Led a 6-person ML platform team, shipping 3 production model services and mentoring 4 engineers through design review and on-call ownership.',
            'Deployed recommendation models to production, improving offline ranking quality by 19% while holding serving cost flat.',
            'Reduced fraud-scoring p99 latency from 240ms to 90ms by rebuilding the feature path with Spark and Redis, sustaining 14K QPS.',
          ],
        },
        {
          heading: 'Projects',
          bullets: [
            'Shipped a retrieval-augmented generation service over 2.4M documents, improving answer groundedness by 27% with hybrid BM25 + embedding retrieval.',
          ],
        },
        {
          heading: 'Skills',
          bullets: ['Python · PyTorch · CUDA · vLLM · Kubernetes · RAG · distributed training'],
        },
        {
          heading: 'Education',
          bullets: ['M.S. Computer Science, Stanford University'],
        },
      ],
      grounded_fact_ids: ['resume:summary:1', 'resume:employer:acme', 'resume:project:rag'],
      ungrounded_flags: [],
    },
    errors: [],
    isDemo: true,
    startedAt: null,
    elapsedMs: 6320,
    activeGap: null,
    traceEvents: [
      { event: 'analyze_start', job_source: 'text' },
      { event: 'analyze_interrupted_pending_approval' },
    ],
    langfuseConfigured: false,
    lastAction: 'Demo session loaded',
    actionStatus: 'ok',
  };
}

export function createBlankSession(index: number): Session {
  const template = createDemoSession();
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `session-${Date.now()}-${index}`;
  return {
    ...template,
    sessionId: id,
    id,
    title: 'Untitled tailoring session',
    company: 'Target company',
    role: 'Target role',
    createdAt: new Date().toISOString(),
    phase: 'idle',
    approvalStatus: 'pending',
    baselineAtsScore: 0,
    liveAtsScore: 0,
    agentSteps: template.agentSteps.map((step) => ({
      ...step,
      status: 'queued',
      durationMs: undefined,
      summary: step.summary,
    })),
    keywordGaps: [],
    diffs: [],
    inputs: {
      resumeText: '',
      resumeFileName: null,
      candidateFacts: [],
      jobDescription: '',
      jobUrl: '',
      jobInputMode: 'paste',
      seniority: 'senior',
      optimizationMode: 'balanced',
      steeringInstruction: '',
    },
    traceId: null,
    runId: null,
    artifactId: null,
    requirements: null,
    match: null,
    generation: null,
    errors: [],
    isDemo: false,
    startedAt: null,
    elapsedMs: null,
    activeGap: null,
    traceEvents: [],
    langfuseConfigured: false,
    lastAction: null,
    actionStatus: 'idle',
  };
}
