import { NextRequest, NextResponse } from 'next/server';
import { readFile } from '@/lib/gitlab';

/**
 * Serve hand-crafted visual pages straight from the repo.
 *
 * Any `.html` file committed anywhere in the repo is available at
 * `/visual/<repo-path>` — e.g. `product/strategy/pulse/2026-11-06.html`
 * renders at `/visual/product/strategy/pulse/2026-11-06.html`.
 *
 * Convention: a visual page lives next to the markdown doc it illustrates,
 * same basename, `.html` extension. See `.claude/skills/visual-page/SKILL.md`
 * for how to build one.
 *
 * Auth: session-gated by the global middleware like every other page.
 * Content is trusted (it comes from the repo, same as every doc we render).
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: { path: string[] } },
) {
  const rel = params.path.join('/');
  if (!rel.endsWith('.html') || rel.split('/').some((seg) => seg === '..' || seg === '')) {
    return new NextResponse('Not found', { status: 404 });
  }
  const file = await readFile(rel);
  if (!file) {
    return new NextResponse('Not found', { status: 404 });
  }
  return new NextResponse(file.content, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Git-backed content already has a short server-side cache in
      // lib/git; don't double-cache in the browser so pushes show up.
      'Cache-Control': 'no-store',
    },
  });
}
