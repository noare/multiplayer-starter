import { cfg } from '@/lib/config';
import { getServerSession, type NextAuthOptions, type Session } from 'next-auth';
import { LOCAL_MODE, localSession } from '@/lib/local-mode';
import GoogleProvider from 'next-auth/providers/google';
import type { Provider } from 'next-auth/providers/index';

const ALLOWED_DOMAIN = cfg.team.allowedDomain;

/**
 * Sign-in providers, each switched on by its env vars (see .env.example):
 *   - Google:        GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET
 *   - Any OIDC SSO:  OIDC_ISSUER + OIDC_CLIENT_ID + OIDC_CLIENT_SECRET
 *                    (Okta, Microsoft Entra ID, Auth0, Keycloak, ...)
 * Whichever is used, only emails on the allowed domain get in.
 */
function providers(): Provider[] {
  const list: Provider[] = [];
  if (process.env.GOOGLE_CLIENT_ID) {
    list.push(
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
        // `hd` asks Google to offer only accounts from this Workspace domain.
        authorization: { params: { prompt: 'select_account', hd: ALLOWED_DOMAIN } },
      }),
    );
  }
  if (process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID) {
    list.push({
      id: 'sso',
      name: process.env.OIDC_NAME?.trim() || 'single sign-on',
      type: 'oauth',
      wellKnown: `${process.env.OIDC_ISSUER.replace(/\/$/, '')}/.well-known/openid-configuration`,
      clientId: process.env.OIDC_CLIENT_ID,
      clientSecret: process.env.OIDC_CLIENT_SECRET ?? '',
      authorization: { params: { scope: 'openid email profile' } },
      idToken: true,
      checks: ['pkce', 'state'],
      profile(profile: { sub: string; name?: string; email?: string; preferred_username?: string; picture?: string }) {
        return { id: profile.sub, name: profile.name ?? null, email: profile.email ?? profile.preferred_username ?? null, image: profile.picture ?? null };
      },
    });
  }
  return list;
}

export const authOptions: NextAuthOptions = {
  providers: providers(),
  session: { strategy: 'jwt' },
  callbacks: {
    async signIn({ user, profile }) {
      // The provider may already restrict who can sign in; the email domain is
      // checked here as well, so the rule holds whichever provider is used.
      const email = ((profile as { email?: string } | undefined)?.email ?? user?.email ?? '').toLowerCase();
      const ok = email.endsWith(`@${ALLOWED_DOMAIN}`);
      if (!ok) console.warn('signIn rejected: email outside the allowed domain:', email);
      return ok;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        (session.user as { id?: string }).id = token.sub;
      }
      return session;
    },
  },
  pages: {
    signIn: '/signin',
  },
};

/**
 * The session for the current request. Every page and API route reads the
 * session through this one function, so local mode (lib/local-mode.ts) has a single
 * place to answer with the local user instead of a signed-in session.
 */
export async function getSession(): Promise<Session | null> {
  if (LOCAL_MODE) return localSession();
  return getServerSession(authOptions);
}

export type TeamUser = {
  email: string;
  name?: string | null;
  image?: string | null;
};

export function userFromSession(session: { user?: { email?: string | null; name?: string | null; image?: string | null } } | null | undefined): TeamUser | null {
  if (!session?.user?.email) return null;
  return {
    email: session.user.email,
    name: session.user.name ?? null,
    image: session.user.image ?? null,
  };
}
