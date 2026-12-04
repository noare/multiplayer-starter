'use client';

import { getProviders, signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { cfg } from '@/lib/config';

function SignInContent() {
  const params = useSearchParams();
  const error = params.get('error');
  const callbackUrl = params.get('callbackUrl') ?? '/';
  // Which sign-in methods this deployment has switched on (lib/auth.ts).
  const [methods, setMethods] = useState<Array<{ id: string; name: string }> | null>(null);
  useEffect(() => {
    getProviders()
      .then((p) => setMethods(Object.values(p ?? {}).map((m) => ({ id: m.id, name: m.name }))))
      .catch(() => setMethods([]));
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-50 px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink-900 mb-2">
            {cfg.brand.name}
          </h1>
          <p className="text-sm text-ink-600">
            Sign in with your <span className="font-medium">@{cfg.team.allowedDomain}</span> account.
          </p>
        </div>

        <div className="rounded-xl border border-ink-200 bg-white p-6 shadow-soft">
          <div className="space-y-2">
            {(methods ?? []).map((m) => (
              <button
                key={m.id}
                onClick={() => signIn(m.id, { callbackUrl })}
                className="w-full inline-flex items-center justify-center gap-2.5 bg-ink-900 text-white py-2.5 text-sm font-medium hover:bg-ink-800 transition-colors"
              >
                {m.id === 'google' && <GoogleIcon />}
                Continue with {m.name}
              </button>
            ))}
            {methods !== null && methods.length === 0 && (
              <p className="text-sm text-ink-600">
                No sign-in method is set up yet. Add Google or SSO credentials to this deployment&apos;s environment; the README has the steps.
              </p>
            )}
          </div>

          {error && (
            <p className="text-xs text-red-600 mt-4 text-center">
              {error === 'AccessDenied'
                ? `Only @${cfg.team.allowedDomain} accounts can sign in.`
                : `Sign-in error: ${error}`}
            </p>
          )}
        </div>

        <p className="text-[11px] text-ink-400 text-center mt-6">
          Comments and edits are saved to the team&apos;s repo under your name.
        </p>
      </div>
    </div>
  );
}

export default function SignIn() {
  return (
    <Suspense fallback={null}>
      <SignInContent />
    </Suspense>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#fff"
        d="M21.6 12.227c0-.709-.064-1.39-.182-2.045H12v3.868h5.382a4.604 4.604 0 0 1-1.996 3.018v2.51h3.232c1.89-1.741 2.982-4.305 2.982-7.351Z"
      />
      <path
        fill="#fff"
        d="M12 22c2.7 0 4.964-.895 6.618-2.422l-3.232-2.51c-.895.6-2.04.954-3.386.954-2.605 0-4.81-1.759-5.595-4.123H3.064v2.59A9.996 9.996 0 0 0 12 22Z"
        opacity=".75"
      />
      <path
        fill="#fff"
        d="M6.405 13.9a5.997 5.997 0 0 1 0-3.8V7.51H3.064a10 10 0 0 0 0 8.98l3.34-2.59Z"
        opacity=".5"
      />
      <path
        fill="#fff"
        d="M12 5.977c1.468 0 2.786.504 3.823 1.495l2.868-2.868C16.96 2.991 14.695 2 12 2A9.996 9.996 0 0 0 3.064 7.51l3.34 2.59C7.19 7.736 9.395 5.977 12 5.977Z"
        opacity=".9"
      />
    </svg>
  );
}
