import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isCoachesPublicHost } from '@/lib/coaching-host';

export function middleware(request: NextRequest) {
  const hostHeader = request.headers.get('host') || '';
  const host = hostHeader.split(':')[0]?.toLowerCase() || '';
  const { pathname } = request.nextUrl;

  if (!isCoachesPublicHost(host)) {
    return NextResponse.next();
  }

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/find-coaches') ||
    pathname.startsWith('/coaching')
  ) {
    return NextResponse.next();
  }

  if (pathname === '/' || pathname === '') {
    const url = request.nextUrl.clone();
    url.pathname = '/find-coaches';
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};