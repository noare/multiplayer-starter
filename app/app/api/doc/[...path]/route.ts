import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { blobUrl, commitsUrl, listTree, readFile } from '@/lib/gitlab';
import { extractCommentBlock } from '@/lib/comments';
import { LOCAL_MODE } from '@/lib/local-mode';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { path: string[] } }) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const path = params.path.join('/');
  if (!path.endsWith('.md')) {
    return NextResponse.json({ error: 'not a markdown file' }, { status: 400 });
  }
  try {
    const file = await readFile(path);
    if (!file) {
      return NextResponse.json({ error: 'not found' }, { status: 404 });
    }
    // Change check. An open page asks "anything since <token>?" every few
    // seconds; when nothing has, the answer is this one line and no content.
    const since = new URL(req.url).searchParams.get('since');
    if (since && since === file.lastCommitId) {
      return NextResponse.json({ changed: false, lastCommitId: file.lastCommitId });
    }
    const { body, comments } = extractCommentBlock(file.content);
    // Visual companion page: a committed `.html` next to the doc with the same
    // basename (see .claude/skills/visual-page/SKILL.md). Served at /visual/<path>.
    const visualPath = path.replace(/\.md$/, '.html');
    const visualUrl = await listTree()
      .then((tree) => (tree.some((e) => e.type === 'blob' && e.path === visualPath) ? `/visual/${visualPath}` : undefined))
      .catch(() => undefined);
    return NextResponse.json({
      path,
      body,
      comments,
      lastCommitId: file.lastCommitId,
      // Local mode has no remote repo: no Source / History links (the header hides empty ones).
      gitlabUrl: LOCAL_MODE ? '' : blobUrl(path),
      historyUrl: LOCAL_MODE ? '' : commitsUrl(path),
      visualUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
