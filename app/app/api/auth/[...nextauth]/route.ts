import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { LOCAL_MODE, localSession } from '@/lib/local-mode';

const handler = NextAuth(authOptions);

type Ctx = { params: { nextauth: string[] } };

/**
 * In local mode nobody signs in: the browser's `useSession()` gets the local user,
 * and every other NextAuth call (its error log, csrf, providers) gets an empty answer
 * instead of reaching NextAuth, which has no secret or provider configured here.
 */
function localAnswer(ctx: Ctx) {
  return NextResponse.json(ctx.params.nextauth?.[0] === 'session' ? localSession() : {});
}

export async function GET(req: Request, ctx: Ctx) {
  if (LOCAL_MODE) return localAnswer(ctx);
  return handler(req, ctx);
}

export async function POST(req: Request, ctx: Ctx) {
  if (LOCAL_MODE) return localAnswer(ctx);
  return handler(req, ctx);
}
