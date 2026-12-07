import { NextResponse, type NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SEGMENT_RE = /^[A-Za-z0-9._-]{1,128}$/;

type RouteContext = { params: Promise<{ path: string[] }> };

function routeAllows(path: string[], method: string): boolean {
  const route = path.join('/');
  if (path.some((part) => !SEGMENT_RE.test(part) || part === '.' || part === '..')) return false;
  if (route === 'health') return method === 'GET';
  if (route === 'analyze' || route === 'approve') return method === 'POST';
  if (route === 'sessions') return method === 'GET';
  if (/^sessions\/[^/]+$/.test(route)) {
    return method === 'GET' || method === 'PUT' || method === 'DELETE';
  }
  if (/^artifacts\/[^/]+$/.test(route) || /^trace\/[^/]+$/.test(route)) {
    return path.length === 2 && ID_RE.test(path[1]) && method === 'GET';
  }
  if (/^finalize\/[^/]+$/.test(route)) {
    return path.length === 2 && ID_RE.test(path[1]) && method === 'GET';
  }
  return false;
}

async function proxy(request: NextRequest, context: RouteContext): Promise<Response> {
  const { path } = await context.params;
  const method = request.method.toUpperCase();
  if (!routeAllows(path, method)) {
    return NextResponse.json({ detail: 'Backend route is not allowed' }, { status: 403 });
  }

  // Build the target from a fixed origin and encoded segments so catch-all
  // segments cannot change hosts via `//` or backslashes.
  const backend = new URL(BACKEND_URL);
  const target = new URL(backend.origin);
  target.pathname = `${backend.pathname}/${path.map(encodeURIComponent).join('/')}`.replace(
    /\/+/g,
    '/',
  );
  target.search = request.nextUrl.search;
  if (target.origin !== backend.origin) {
    return NextResponse.json({ detail: 'Invalid backend URL' }, { status: 400 });
  }

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = request.headers.get('accept');
  if (accept) headers.set('accept', accept);
  headers.set('x-forwarded-by', 'agentic-resume-ui');
  if (process.env.BACKEND_API_KEY) {
    headers.set('x-api-key', process.env.BACKEND_API_KEY);
  }

  const body =
    method === 'GET' || method === 'HEAD'
      ? undefined
      : new Uint8Array(await request.arrayBuffer());

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return NextResponse.json(
      {
        detail: `Cannot reach the FastAPI backend at ${BACKEND_URL}. Start it with "python -m agent.api.app".`,
      },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers();
  for (const header of [
    'content-type',
    'content-disposition',
    'cache-control',
    'etag',
    'x-artifact-id',
    'x-artifact-sha256',
  ]) {
    const value = upstream.headers.get(header);
    if (value) responseHeaders.set(header, value);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const DELETE = proxy;
