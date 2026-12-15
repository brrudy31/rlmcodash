import { NextRequest, NextResponse } from 'next/server';

/** True when the request carries the Vercel cron bearer token. */
export function cronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get('authorization') === `Bearer ${secret}`;
}

/** 401 unless CRON_SECRET is set and the bearer matches. Returns null when allowed. */
export function unauthorizedCron(request: NextRequest): NextResponse | null {
  if (cronAuthorized(request)) return null;
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
