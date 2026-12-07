export interface DiffSegment {
  text: string;
  type: 'same' | 'add' | 'del';
}

function splitWords(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

function lcsTable(a: string[], b: string[]): Uint32Array[] {
  const table: Uint32Array[] = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] =
        a[i].trim().toLowerCase() === b[j].trim().toLowerCase()
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  return table;
}

export function wordDiff(
  original: string,
  proposed: string,
): { original: DiffSegment[]; proposed: DiffSegment[] } {
  if (!original.trim()) {
    return {
      original: [],
      proposed: [{ text: proposed, type: 'add' }],
    };
  }

  const a = splitWords(original);
  const b = splitWords(proposed);
  const table = lcsTable(a, b);
  const originalSegments: DiffSegment[] = [];
  const proposedSegments: DiffSegment[] = [];
  let i = 0;
  let j = 0;

  const push = (segments: DiffSegment[], text: string, type: DiffSegment['type']) => {
    const last = segments[segments.length - 1];
    if (last && last.type === type) last.text += text;
    else segments.push({ text, type });
  };

  while (i < a.length && j < b.length) {
    if (a[i].trim().toLowerCase() === b[j].trim().toLowerCase()) {
      push(originalSegments, a[i], 'same');
      push(proposedSegments, b[j], 'same');
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      push(originalSegments, a[i], 'del');
      i += 1;
    } else {
      push(proposedSegments, b[j], 'add');
      j += 1;
    }
  }

  while (i < a.length) {
    push(originalSegments, a[i], 'del');
    i += 1;
  }
  while (j < b.length) {
    push(proposedSegments, b[j], 'add');
    j += 1;
  }

  return { original: originalSegments, proposed: proposedSegments };
}

import { PLACEHOLDER_PATTERN } from './utils';

export function replacePlaceholders(text: string, value: string): string {
  const cleaned = value.trim().replace(/%$/, '');
  if (!cleaned) return text;
  return text.replace(new RegExp(PLACEHOLDER_PATTERN, 'gi'), (match, offset: number) => {
    const wantsPercent =
      match.includes('%') || text.charAt(offset + match.length) === '%';
    return wantsPercent ? `${cleaned}%` : cleaned;
  });
}
