import { NextResponse, type NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 12 * 1024 * 1024;

function flattenJson(value: unknown, lines: string[] = [], depth = 0): string[] {
  if (depth > 12) return lines;
  if (typeof value === 'string') {
    if (value.trim()) lines.push(value.trim());
    return lines;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    lines.push(String(value));
    return lines;
  }
  if (Array.isArray(value)) {
    for (const item of value) flattenJson(item, lines, depth + 1);
    return lines;
  }
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string' || typeof item === 'number') {
        lines.push(`${key}: ${item}`);
      } else {
        flattenJson(item, lines, depth + 1);
      }
    }
  }
  return lines;
}

export async function POST(request: NextRequest): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ detail: 'Expected multipart/form-data upload.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ detail: 'Missing "file" field.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ detail: 'File is larger than 12 MB.' }, { status: 413 });
  }

  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const buffer = new Uint8Array(await file.arrayBuffer());

  try {
    let text = '';
    let kind = extension;

    if (extension === 'pdf') {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(buffer, { maxImageSize: 16_777_216 });
      if (pdf.numPages > 80) {
        return NextResponse.json(
          { detail: 'PDF has more than 80 pages; paste the relevant resume text instead.' },
          { status: 422 },
        );
      }
      const result = await extractText(pdf, { mergePages: true });
      text = Array.isArray(result.text) ? result.text.join('\n\n') : result.text;
    } else if (extension === 'docx' || extension === 'doc') {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ buffer: Buffer.from(buffer) });
      text = result.value;
      kind = 'docx';
    } else if (extension === 'json') {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(buffer));
      text = flattenJson(parsed).join('\n');
    } else if (['txt', 'md', 'markdown', 'text'].includes(extension)) {
      text = new TextDecoder().decode(buffer);
      kind = extension === 'md' || extension === 'markdown' ? 'md' : 'txt';
    } else {
      return NextResponse.json(
        { detail: 'Unsupported file type. Upload PDF, DOCX, JSON, TXT, or Markdown.' },
        { status: 415 },
      );
    }

    text = text.replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').trim();
    if (!text) {
      return NextResponse.json(
        {
          detail:
            'No selectable text found (the file may be scanned). Paste the resume text manually instead.',
        },
        { status: 422 },
      );
    }

    return NextResponse.json({ text, fileName: file.name, kind, characters: text.length });
  } catch (error) {
    return NextResponse.json(
      {
        detail: `Could not extract text from ${file.name}.`,
        cause: error instanceof Error ? error.message : String(error),
      },
      { status: 422 },
    );
  }
}
