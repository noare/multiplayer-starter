import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { listTree, readFile } from '@/lib/gitlab';

export const dynamic = 'force-dynamic';

function isQuietDigest(content: string): boolean {
  return /Quiet day\.|No material doc changes/i.test(content);
}

/**
 * Return the most recent daily digest (by filename date).
 */
export async function GET() {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const entries = await listTree();
    const digests = entries
      .filter((e) => e.type === 'blob' && /^daily\/\d{4}-\d{2}-\d{2}\.md$/.test(e.path))
      .map((e) => e.path)
      .sort()
      .reverse();

    if (digests.length === 0) {
      return NextResponse.json({ digest: null });
    }

    const latestPath = digests[0];
    const file = await readFile(latestPath);
    if (!file) {
      return NextResponse.json({ digest: null });
    }

    const isQuiet = isQuietDigest(file.content);

    // If today was quiet, walk back through the recent digests until we find
    // a substantive one to surface as context.
    let lastActive: { path: string; date: string | null; body: string } | null = null;
    if (isQuiet) {
      for (const path of digests.slice(1, 14)) {
        const f = await readFile(path);
        if (!f) continue;
        if (isQuietDigest(f.content)) continue;
        const m = path.match(/(\d{4}-\d{2}-\d{2})/);
        lastActive = {
          path,
          date: m ? m[1] : null,
          body: f.content,
        };
        break;
      }
    }

    const dateMatch = latestPath.match(/(\d{4}-\d{2}-\d{2})/);
    return NextResponse.json({
      digest: {
        path: latestPath,
        date: dateMatch ? dateMatch[1] : null,
        body: file.content,
        isQuiet,
      },
      lastActive,
      recent: digests.slice(0, 60),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
