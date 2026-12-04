/**
 * lib/local-mode.ts — run the app on your own machine with no sign-in.
 *
 * Local mode is for trying the app and for working on it. When it is on:
 *   - middleware lets every request through, as long as it was addressed to
 *     this machine (localhost), and `getSession()` in lib/auth.ts returns
 *     LOCAL_USER, so every page and API sees one fixed user;
 *   - /signin redirects home;
 *   - the two scheduled routes (/api/cron/*) answer without the secret.
 *
 * It turns on in two ways:
 *   - by itself under `npm run dev` when no Google sign-in is configured
 *     (GOOGLE_CLIENT_ID is blank), so a fresh clone runs with no setup;
 *   - explicitly with LOCAL_MODE=1 (LOCAL_MODE=0 forces it off).
 *
 * It never turns on in a deployment: it is refused when VERCEL is set, and in
 * a production build unless NEXTAUTH_URL is a localhost address. A refused
 * flag behaves like an unset one: the normal sign-in applies.
 *
 * Pure and edge-safe (no node imports): middleware imports this file.
 * Server-only in effect: client components read `session.local` instead.
 */
import config from '@/team-os.config';

const env = (name: string): string | undefined => {
  const v = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  return v && v.trim() ? v.trim() : undefined;
};

/** Who you are in local mode. Defaults to the owner in team-os.config.ts. */
export const LOCAL_USER = {
  name: env('LOCAL_USER_NAME') ?? config.team.owner.name,
  email: (env('LOCAL_USER_EMAIL') ?? config.team.owner.email).toLowerCase(),
} as const;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** True for localhost, 127.0.0.1 and [::1], with or without a port. */
export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const h = host.trim().toLowerCase();
  const bare = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.split(':')[0];
  return LOCAL_HOSTS.has(bare) || LOCAL_HOSTS.has(h);
}

/** True when the request was addressed to this machine (Host header). */
export function isLocalRequest(req: Request): boolean {
  return isLocalHost(req.headers.get('host'));
}

/** Why local mode must not turn on here, or null when it may. */
export function localModeRefusal(e: Record<string, string | undefined> = process.env): string | null {
  if (e.VERCEL) return 'VERCEL is set (this is a hosted deployment)';
  if (e.NODE_ENV === 'production') {
    let host = '';
    try {
      host = new URL(e.NEXTAUTH_URL ?? '').hostname;
    } catch {
      /* unset or malformed: refused below */
    }
    if (!isLocalHost(host)) return `NODE_ENV is production and NEXTAUTH_URL is not localhost (${e.NEXTAUTH_URL || 'unset'})`;
  }
  return null;
}

function resolve(): boolean {
  const raw = env('LOCAL_MODE');
  if (raw === '0' || raw === 'false') return false;
  const asked = raw === '1' || raw === 'true';
  const implied = !raw && env('NODE_ENV') === 'development' && !env('GOOGLE_CLIENT_ID');
  if (!asked && !implied) return false;
  const refusal = localModeRefusal();
  if (refusal) {
    if (asked) {
      console.error(
        `\n[local-mode] LOCAL_MODE IS SET BUT REFUSED: ${refusal}.\n` +
          '[local-mode] Sign-in stays ON. Remove LOCAL_MODE from this environment.\n',
      );
    }
    return false;
  }
  return true;
}

/** True only when local mode is on and nothing refuses it. Decided once per process. */
export const LOCAL_MODE: boolean = resolve();

export type LocalSession = {
  user: { name: string; email: string; image: null; id: string };
  expires: string;
  /** Lets client components tell a local session from a signed-in one. */
  local: true;
};

/** The session every page and API sees in local mode. */
export function localSession(): LocalSession {
  return {
    user: { name: LOCAL_USER.name, email: LOCAL_USER.email, image: null, id: 'local' },
    expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    local: true,
  };
}
