import type {
  AgentStep,
  BackendGeneration,
  BackendMatch,
  BackendRequirements,
  BulletDiff,
  KeywordGap,
  PreviewSection,
  Session,
} from './types';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it',
  'of', 'on', 'or', 'our', 'that', 'the', 'their', 'to', 'using', 'with', 'while', 'we',
  'this', 'these', 'those', 'was', 'were', 'will', 'has', 'have', 'had', 'across', 'over',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/[\s/]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

export function textSimilarity(a: string, b: string): number {
  const left = new Set(tokenize(a));
  const right = new Set(tokenize(b));
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) {
    if (right.has(token)) intersection += 1;
  }
  return intersection / (left.size + right.size - intersection);
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function titleCase(text: string): string {
  return text.replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1));
}

export function truncate(text: string, max = 140): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

// Only explicit placeholders count. Bracketed facts like [C++], [Remote], or
// [2024] are legitimate resume text and must not block approval.
export const PLACEHOLDER_PATTERN = String.raw`\[\s*(?:x{1,3}|n|number|metric|value|insert[^\]]*|\d{1,3}\s*%)\s*\]|\{\{\s*[^}]+\s*\}\}`;
const PLACEHOLDER_RE = new RegExp(PLACEHOLDER_PATTERN, 'i');

export function isPlaceholderText(text: string): boolean {
  return PLACEHOLDER_RE.test(text);
}

export function hasAnyPlaceholder(text: string): boolean {
  return isPlaceholderText(text);
}

export function placeholderParts(text: string): string[] {
  return text.split(new RegExp(`(${PLACEHOLDER_PATTERN})`, 'gi'));
}

export function isPlaceholderPart(part: string): boolean {
  return new RegExp(`^(?:${PLACEHOLDER_PATTERN})$`, 'i').test(part);
}

export function effectiveDiffText(diff: BulletDiff): string {
  if (diff.status === 'edited') return diff.editedText ?? diff.proposedText;
  return diff.proposedText;
}

export function diffIsExportable(diff: BulletDiff): boolean {
  if (diff.status !== 'accepted' && diff.status !== 'edited') return false;
  return !hasAnyPlaceholder(effectiveDiffText(diff));
}

export type SectionKind = 'summary' | 'experience' | 'projects' | 'skills' | 'education' | 'other';

export function sectionKind(heading: string): SectionKind {
  const value = heading.toLowerCase();
  if (/summary|objective|profile|about/.test(value)) return 'summary';
  if (/project|portfolio|selected work/.test(value)) return 'projects';
  if (/skill|technolog|stack|tool/.test(value)) return 'skills';
  if (/education|degree|academic/.test(value)) return 'education';
  if (/experience|employment|work|career|role/.test(value)) return 'experience';
  return 'other';
}

export function normalizeHeading(heading: string): string {
  return heading
    .replace(/^#+\s*/, '')
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/:\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedSection {
  heading: string;
  bullets: string[];
}

const HEADING_RE =
  /^(summary|professional summary|profile|objective|experience|work experience|professional experience|employment|projects?|selected projects?|skills?|technical skills|core skills|education|certifications?|awards?|publications?|leadership)\b/i;

export function parseResumeSections(text: string): ParsedSection[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const sections: ParsedSection[] = [];
  let current: ParsedSection = { heading: 'Experience', bullets: [] };

  for (const raw of lines) {
    const clean = normalizeHeading(raw);
    const isHeading =
      HEADING_RE.test(clean) &&
      clean.length < 64 &&
      !/[.!?]$/.test(clean) &&
      (clean === titleCase(clean) || /^#+\s/.test(raw) || /^[A-Z\s&/]+$/.test(clean));

    if (isHeading) {
      if (current.bullets.length) sections.push(current);
      current = { heading: titleCase(clean.toLowerCase()), bullets: [] };
      continue;
    }

    const bullet = raw
      .replace(/^[-*•●▪◦]\s*/, '')
      .replace(/^\d+[.)]\s*/, '')
      .replace(/^#+\s*/, '')
      .trim();
    if (bullet) current.bullets.push(bullet);
  }

  if (current.bullets.length) sections.push(current);
  return sections.length ? sections : [{ heading: 'Experience', bullets: lines }];
}

function headingSimilarity(a: string, b: string): number {
  if (sectionKind(a) === sectionKind(b)) return 1;
  return textSimilarity(a, b);
}

const TOOL_HINTS = [
  'python', 'typescript', 'javascript', 'react', 'next.js', 'node', 'pytorch', 'tensorflow',
  'cuda', 'kubernetes', 'docker', 'terraform', 'aws', 'gcp', 'azure', 'sql', 'postgres',
  'redis', 'kafka', 'spark', 'airflow', 'mlflow', 'wandb', 'vllm', 'ray', 'langchain',
  'langgraph', 'fastapi', 'git', 'linux', 'bash',
];

const LEADERSHIP_HINTS = [
  'leadership', 'lead', 'mentor', 'manage', 'manager', 'director', 'staff', 'principal',
  'team', 'hiring', 'coaching', 'roadmap', 'stakeholder', 'ownership',
];

const DOMAIN_HINTS = [
  'llm', 'genai', 'generative', 'rag', 'retrieval', 'inference', 'distributed', 'training',
  'evaluation', 'safety', 'healthcare', 'fintech', 'saas', 'search', 'recommendation',
  'computer vision', 'nlp', 'speech', 'platform', 'infrastructure',
];

export function keywordCategory(
  keyword: string,
  domain = '',
): KeywordGap['category'] {
  const value = keyword.toLowerCase();
  if (LEADERSHIP_HINTS.some((hint) => value.includes(hint))) return 'leadership';
  if (TOOL_HINTS.some((hint) => value === hint || value.includes(hint))) return 'tool';
  if (
    DOMAIN_HINTS.some((hint) => value.includes(hint)) ||
    (domain && value.includes(domain.toLowerCase()))
  ) {
    return 'domain';
  }
  return 'hard_skill';
}

export function deriveKeywordGaps(
  match: BackendMatch | null,
  requirements: BackendRequirements | null,
): KeywordGap[] {
  if (!requirements && !match) return [];

  const required = new Set((requirements?.required_skills ?? []).map((s) => s.toLowerCase()));
  const preferred = new Set((requirements?.preferred_skills ?? []).map((s) => s.toLowerCase()));
  const domain = requirements?.domain ?? '';
  const ordered = [
    ...(match?.matched_skills ?? []),
    ...(match?.partial_skills ?? []),
    ...(match?.missing_skills ?? []),
    ...(requirements?.required_skills ?? []),
    ...(requirements?.preferred_skills ?? []),
    ...(requirements?.keywords ?? []),
  ];

  const seen = new Set<string>();
  const gaps: KeywordGap[] = [];

  for (const raw of ordered) {
    const keyword = raw.trim();
    if (!keyword) continue;
    const key = keyword.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const matched = (match?.matched_skills ?? []).some((s) => s.toLowerCase() === key);
    const partial = (match?.partial_skills ?? []).some((s) => s.toLowerCase() === key);
    const missing = (match?.missing_skills ?? []).some((s) => s.toLowerCase() === key);

    gaps.push({
      keyword,
      category: keywordCategory(keyword, domain),
      status: matched ? 'matched' : partial ? 'partial' : missing ? 'missing' : 'missing',
      importance: required.has(key) ? 'required' : preferred.has(key) ? 'preferred' : 'preferred',
    });
  }

  return gaps.sort((a, b) => {
    const weight = { missing: 0, partial: 1, matched: 2 } as const;
    const importance = { required: 0, preferred: 1 } as const;
    return (
      weight[a.status] - weight[b.status] ||
      importance[a.importance] - importance[b.importance] ||
      a.keyword.localeCompare(b.keyword)
    );
  });
}

export function keywordsPresentIn(text: string, candidates: string[]): string[] {
  const haystack = ` ${text.toLowerCase()} `;
  return candidates.filter((keyword) => {
    const needle = keyword.toLowerCase().trim();
    if (!needle) return false;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(haystack);
  });
}

function generatedSections(generation: BackendGeneration): ParsedSection[] {
  if (generation.resume_json?.some((section) => section.bullets?.length)) {
    return generation.resume_json.map((section) => ({
      heading: normalizeHeading(section.heading),
      bullets: section.bullets.map((bullet) => bullet.trim()).filter(Boolean),
    }));
  }
  return parseResumeSections(generation.resume_markdown);
}

function entityTitleFor(kind: SectionKind, requirements: BackendRequirements | null): string {
  const role = requirements?.title || 'Target role';
  const company = requirements?.company || 'Target company';
  switch (kind) {
    case 'summary':
      return 'Professional Summary';
    case 'skills':
      return 'Skills · keyword coverage';
    case 'projects':
      return `Projects · ${company}`;
    case 'experience':
      return `${role} @ ${company}`;
    default:
      return `${titleCase(kind)} · ${company}`;
  }
}

export function deriveBulletDiffs(
  generation: BackendGeneration | null,
  resumeText: string,
  gaps: KeywordGap[],
  requirements: BackendRequirements | null,
): BulletDiff[] {
  if (!generation) return [];
  const proposedSections = generatedSections(generation);
  const sourceSections = parseResumeSections(resumeText);
  const allKeywords = gaps.map((gap) => gap.keyword);
  const diffs: BulletDiff[] = [];
  let sequence = 0;

  for (const section of proposedSections) {
    if (!section.bullets.length) continue;
    const kind = sectionKind(section.heading);
    const diffSection: BulletDiff['section'] =
      kind === 'summary' ||
      kind === 'projects' ||
      kind === 'skills' ||
      kind === 'education' ||
      kind === 'experience'
        ? kind
        : 'other';

    const source = [...sourceSections]
      .sort((a, b) => headingSimilarity(b.heading, section.heading) - headingSimilarity(a.heading, section.heading))
      .find((candidate) => headingSimilarity(candidate.heading, section.heading) > 0.3);

    if (kind === 'skills' && section.bullets.length > 1) {
      const proposed = section.bullets.join(' · ');
      const original = source?.bullets.join(' · ') ?? '';
      const matchedKeywords = keywordsPresentIn(proposed, allKeywords);
      sequence += 1;
      diffs.push({
        id: `diff-${diffSection}-${sequence}`,
        section: diffSection,
        entityTitle: entityTitleFor(kind, requirements),
        originalText: original,
        proposedText: proposed,
        rationale: matchedKeywords.length
          ? `Aligns with JD: ${matchedKeywords.slice(0, 4).map((k) => `"${k}"`).join(', ')}`
          : 'Groups verified skills under the target role keywords.',
        matchedKeywords,
        requiresMetricInput: isPlaceholderText(proposed),
        status: 'pending',
      });
      continue;
    }

    const used = new Set<number>();
    for (const bullet of section.bullets) {
      let bestIndex = -1;
      let bestScore = 0;
      if (source) {
        source.bullets.forEach((candidate, index) => {
          if (used.has(index)) return;
          const score = textSimilarity(candidate, bullet);
          if (score > bestScore) {
            bestScore = score;
            bestIndex = index;
          }
        });
      }
      let original = bestIndex >= 0 && bestScore >= 0.12 ? source?.bullets[bestIndex] ?? '' : '';
      if (bestIndex >= 0) used.add(bestIndex);
      if (!original && kind === 'summary' && source?.bullets.length) {
        original = source.bullets[0];
      }
      const matchedKeywords = keywordsPresentIn(bullet, allKeywords);
      const placeholder = isPlaceholderText(bullet);
      sequence += 1;
      diffs.push({
        id: `diff-${diffSection}-${sequence}`,
        section: diffSection,
        entityTitle: entityTitleFor(kind, requirements),
        originalText: original,
        proposedText: bullet,
        rationale: matchedKeywords.length
          ? `Aligns with JD: ${matchedKeywords.slice(0, 4).map((k) => `"${k}"`).join(', ')}`
          : placeholder
            ? 'Adds quantified scope. Replace the placeholder with a verified metric before export.'
            : 'Tightens phrasing while preserving grounded facts.',
        matchedKeywords,
        requiresMetricInput: placeholder,
        status: 'pending',
      });
    }
  }

  return diffs;
}

function previewTextForDiff(diff: BulletDiff): string {
  switch (diff.status) {
    case 'accepted':
    case 'edited':
      return diff.editedText ?? diff.proposedText;
    case 'rejected':
      return diff.originalText;
    case 'pending':
    default:
      return diff.originalText;
  }
}

export function getPreviewSections(
  generation: BackendGeneration | null,
  diffs: BulletDiff[],
  resumeText: string,
): PreviewSection[] {
  const sections = generation ? generatedSections(generation) : parseResumeSections(resumeText);
  if (!sections.length) return [];

  const byProposed = new Map<string, BulletDiff>();
  for (const diff of diffs) {
    byProposed.set(`${sectionKind(diff.section)}::${diff.proposedText.trim()}`, diff);
  }
  const byJoinedSection = new Map<string, BulletDiff>();
  for (const diff of diffs) {
    byJoinedSection.set(diff.section, diff);
  }

  const output: PreviewSection[] = [];
  for (const section of sections) {
    const kind = sectionKind(section.heading);
    const bullets = section.bullets
      .map((bullet) => {
        const diff =
          byProposed.get(`${kind}::${bullet.trim()}`) ??
          (kind === 'skills'
            ? byJoinedSection.get('skills')
            : undefined);
        if (!diff) {
          return { text: bullet, status: 'unchanged' as const, isPlaceholder: isPlaceholderText(bullet) };
        }
        const text = previewTextForDiff(diff).trim();
        if (!text) return null;
        return {
          text,
          diffId: diff.id,
          status: diff.status,
          isPlaceholder: hasAnyPlaceholder(text),
        };
      })
      .filter((bullet): bullet is NonNullable<typeof bullet> => bullet !== null);

    if (bullets.length) {
      output.push({
        heading: section.heading,
        kind,
        bullets,
      });
    }
  }
  return output;
}

export function getOriginalPreviewSections(resumeText: string): PreviewSection[] {
  return parseResumeSections(resumeText).map((section) => ({
    heading: section.heading,
    kind: sectionKind(section.heading),
    bullets: section.bullets.map((text) => ({
      text,
      status: 'unchanged' as const,
      isPlaceholder: isPlaceholderText(text),
    })),
  }));
}

export function computeLiveAtsScore(session: Session): number {
  const baseline = session.baselineAtsScore;
  if (!session.diffs.length) return baseline;
  const accepted = session.diffs.filter(
    (diff) => diff.status === 'accepted' || diff.status === 'edited',
  );
  const progress = accepted.length / session.diffs.length;
  const acceptedKeywords = new Set(
    accepted.flatMap((diff) => diff.matchedKeywords.map((keyword) => keyword.toLowerCase())),
  );
  const openGaps = session.keywordGaps.filter((gap) => gap.status !== 'matched').length;
  const coverage = openGaps ? clamp(acceptedKeywords.size / openGaps, 0, 1) : progress;
  const target = session.phase === 'approved' ? 97 : 96;
  const score = baseline + (target - baseline) * clamp(0.6 * progress + 0.4 * coverage, 0, 1);
  return Math.round(clamp(score, baseline, target));
}

export function countPlaceholders(diffs: BulletDiff[]): number {
  return diffs.filter(
    (diff) =>
      (diff.status === 'accepted' || diff.status === 'edited') &&
      hasAnyPlaceholder(effectiveDiffText(diff)),
  ).length;
}

export function buildAcceptedMarkdown(session: Session): string {
  const sections = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
  const fallback = getOriginalPreviewSections(session.inputs.resumeText);
  const source = sections.length ? sections : fallback;
  const title = session.requirements?.title || session.role || 'Tailored Resume';
  const lines = [`# ${title}`, ''];
  for (const section of source) {
    lines.push(`## ${section.heading}`, '');
    for (const bullet of section.bullets) {
      lines.push(`- ${bullet.text}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([{}%$&#_^~])/g, '\\$1');
}

export function buildLatex(session: Session): string {
  const sections = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
  const source = sections.length ? sections : getOriginalPreviewSections(session.inputs.resumeText);
  const title = escapeLatex(session.requirements?.title || session.role || 'Tailored Resume');
  const lines: string[] = [
    '\\documentclass[11pt]{article}',
    '\\usepackage[margin=0.7in]{geometry}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage{enumitem}',
    '\\usepackage[hidelinks]{hyperref}',
    '\\setlength{\\parindent}{0pt}',
    '\\setlist[itemize]{leftmargin=1.2em,itemsep=2pt,topsep=2pt}',
    `\\title{${title}}`,
    '\\date{}',
    '\\begin{document}',
    '\\maketitle',
    '',
  ];

  for (const section of source) {
    lines.push(`\\section*{${escapeLatex(section.heading)}}`);
    if (section.bullets.length) {
      lines.push('\\begin{itemize}');
      for (const bullet of section.bullets) {
        lines.push(`  \\item ${escapeLatex(bullet.text)}`);
      }
      lines.push('\\end{itemize}');
    }
    lines.push('');
  }

  const cover = session.generation?.cover_letter_markdown?.trim();
  if (cover) {
    lines.push('\\newpage', '\\section*{Cover Letter}', '');
    for (const raw of cover.split('\n')) {
      const line = raw.replace(/^#+\s*/, '').trim();
      if (!line) {
        lines.push('');
        continue;
      }
      lines.push(`${escapeLatex(line)}\\\\`);
    }
  }

  lines.push('\\end{document}', '');
  return lines.join('\n');
}

export function buildTraceEvents(
  requirements: BackendRequirements | null,
  match: BackendMatch | null,
  generation: BackendGeneration | null,
): string[] {
  const events: string[] = [];
  if (requirements) {
    events.push(
      `Parsed ${requirements.required_skills.length + requirements.preferred_skills.length} requirements for ${requirements.title || 'role'}.`,
    );
  }
  if (match) {
    events.push(
      `${match.matched_skills.length} matched · ${match.partial_skills.length} partial · ${match.missing_skills.length} missing keywords.`,
    );
  }
  if (generation) {
    events.push(
      `${generation.resume_json.length} grounded sections · ${generation.grounded_fact_ids.length} fact ids · ${generation.ungrounded_flags.length} flags.`,
    );
  }
  return events;
}

export function stepsForPhase(phase: Session['phase'], elapsedMs: number): AgentStep[] {
  const definitions: Array<Pick<AgentStep, 'agentName' | 'label' | 'summary'>> = [
    {
      agentName: 'JD_DECONSTRUCTOR',
      label: 'JD Deconstructor',
      summary: 'Extracts must-have skills, domain KPIs, and seniority signals.',
    },
    {
      agentName: 'GAP_MAPPER',
      label: 'Evidence & Gap Mapper',
      summary: 'Maps verified resume facts to requirements using hybrid retrieval.',
    },
    {
      agentName: 'REWRITE_AGENT',
      label: 'STAR Rewrite Agent',
      summary: 'Rewrites bullets with grounded, quantified, keyword-aligned phrasing.',
    },
    {
      agentName: 'ATS_AUDITOR',
      label: 'Hallucination & ATS Auditor',
      summary: 'Flags unverified metrics, missing skills, and parser risks.',
    },
  ];

  return definitions.map((definition, index) => {
    const id = `step-${definition.agentName.toLowerCase()}`;
    if (phase === 'idle') {
      return { id, ...definition, status: 'queued' };
    }
    if (phase === 'error') {
      return {
        id,
        ...definition,
        status: index === 0 ? 'error' : 'queued',
        durationMs: index === 0 ? elapsedMs : undefined,
      };
    }
    const completed = phase !== 'analyzing';
    return {
      id,
      ...definition,
      status: completed ? 'completed' : index === 0 ? 'running' : 'queued',
      durationMs: completed ? Math.max(420, Math.round(elapsedMs / 4) + index * 260) : undefined,
    };
  });
}
