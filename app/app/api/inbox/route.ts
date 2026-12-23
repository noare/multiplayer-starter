import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { GitLabRateLimitError, readAllMarkdown } from '@/lib/gitlab';
import { extractCommentBlock } from '@/lib/comments';
import { buildInboxItem, type InboxItem } from '@/lib/inbox';
import { cached } from '@/lib/cache';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Cache aggressively — commit/reply/resolve paths call invalidatePrefix('inbox:')
// after every write, so freshness is event-driven, not TTL-driven. The TTL only
// matters when nothing has been written; in that window a 5-min hit is safe.
// The scan itself reads every .md through readAllMarkdown (GraphQL, 100 files
// per request), not one files-API call per doc, so even a cold lambda stays
// far below the git provider's rate limit.
const INBOX_TTL_MS = 5 * 60_000;

const EXCLUDE = new Set(['CLAUDE.md', 'BACKLOG.md', 'README.md']);
const EXCLUDE_DIR = new Set(['.git', '.vitepress', 'node_modules', '.next', '.vercel', '.claude']);

export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const me = session.user.email.toLowerCase();

  try {
    const results = await cached(`inbox:${me}`, INBOX_TTL_MS, async () => {
      const files = await readAllMarkdown();
      const items: InboxItem[] = [];
      for (const [p, content] of files) {
        const name = p.slice(p.lastIndexOf('/') + 1);
        if (EXCLUDE.has(name)) continue;
        if (p.split('/').some((s) => EXCLUDE_DIR.has(s) || s.startsWith('.'))) continue;
        const { comments } = extractCommentBlock(content);
        for (const c of comments) {
          const item = buildInboxItem(p, c, me);
          if (item) items.push(item);
        }
      }
      // Sort by latest activity desc, so newest noise is on top.
      items.sort((a, b) => b.latestActivityAt.localeCompare(a.latestActivityAt));
      return items;
    });

    return NextResponse.json({ items: results });
  } catch (err) {
    if (err instanceof GitLabRateLimitError) {
      // Tell the client when to come back instead of failing as a generic 500.
      return NextResponse.json(
        { error: err.message },
        { status: 503, headers: { 'Retry-After': String(Math.ceil(err.retryAfterMs / 1000)) } },
      );
    }
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
