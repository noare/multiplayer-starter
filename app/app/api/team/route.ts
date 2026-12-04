import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { loadTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const members = await loadTeam();
  // Strip slack IDs before sending to client — server-only concern
  const publicMembers = members.map(({ slack: _slack, ...rest }) => rest);
  return NextResponse.json({ members: publicMembers });
}
