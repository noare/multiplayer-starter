'use client';

import type { Session } from 'next-auth';
import { SessionProvider as NextAuthProvider } from 'next-auth/react';

/** `session` is only passed in local mode, so the first paint already has the local user. */
export function SessionProvider({ children, session }: { children: React.ReactNode; session?: Session | null }) {
  return <NextAuthProvider session={session}>{children}</NextAuthProvider>;
}
