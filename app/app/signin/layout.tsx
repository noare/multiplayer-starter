import { redirect } from 'next/navigation';
import { LOCAL_MODE } from '@/lib/local-mode';

export const dynamic = 'force-dynamic';

/** In local mode (lib/local-mode.ts) there is nothing to sign in to: go home. */
export default function SignInLayout({ children }: { children: React.ReactNode }) {
  if (LOCAL_MODE) redirect('/');
  return <>{children}</>;
}
