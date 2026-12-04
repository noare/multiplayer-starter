import { NextResponse, type NextFetchEvent } from 'next/server';
import { withAuth, type NextRequestWithAuth } from 'next-auth/middleware';
import { LOCAL_MODE, isLocalHost } from '@/lib/local-mode';

const signedIn = withAuth({
  callbacks: {
    authorized: ({ token, req }) => {
      // The scheduled routes authenticate themselves with a Bearer secret in the
      // route handler, so the scheduler and a manual curl both work.
      if (req.nextUrl.pathname.startsWith('/api/cron/')) return true;
      return !!token;
    },
  },
  pages: {
    signIn: '/signin',
  },
});

export default async function middleware(req: NextRequestWithAuth, ev: NextFetchEvent) {
  // Local mode (lib/local-mode.ts): no sign-in, and only for requests addressed to this machine.
  if (LOCAL_MODE) {
    if (!isLocalHost(req.headers.get('host'))) {
      return new NextResponse('Local mode only answers on localhost.', { status: 403 });
    }
    return NextResponse.next();
  }
  return signedIn(req, ev);
}

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - /signin (auth UI)
     * - /api/auth/* (NextAuth endpoints)
     * - /_next/* (Next internals)
     * - static files
     */
    '/((?!signin|api/auth|_next|favicon.ico|fonts/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
