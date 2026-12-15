import { NextRequest } from 'next/server';

const hits = new Map<string, number[]>();

export function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

/**
 * Fixed-window limiter kept in memory on this instance.
 * 60 sign-ins / 10 minutes per IP covers a busy open house on one network
 * and still stops a script from creating thousands of contacts.
 */
export function allowRequest(key: string, limit = 60, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
