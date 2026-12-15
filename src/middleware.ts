import { NextRequest, NextResponse } from 'next/server';
import { validateSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';
import { cronAuthorized } from '@/lib/cron-auth';

const PUBLIC_PATHS = [
  '/',
  '/unsubscribe',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/unsubscribe',
  '/api/email/webhook',
  '/api/signin',
  '/signin',
  // Route removed. Still skipped by auth so a request 404s instead of 401.
  '/api/debug-env',
  '/signup',
  '/api/auth/signup',
  '/raffle',
  '/api/raffle-entry',
  '/api/raffle-events',
  '/api/open-house-info',
  '/api/google-calendar/callback',
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Vercel cron calls these with Authorization: Bearer $CRON_SECRET and no session cookie.
  if (pathname.startsWith('/api/cron/')) {
    if (cronAuthorized(request)) return NextResponse.next();
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // The morning cron posts here with the same bearer. A browser session still works below.
  if (pathname === '/api/briefing' && request.method === 'POST' && cronAuthorized(request)) {
    return NextResponse.next();
  }

  const isPublic = PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + '/') || pathname.startsWith(p + '?')
  );
  if (isPublic) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token || !(await validateSessionToken(token))) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/api/:path*', '/raffle/:path*'],
};
