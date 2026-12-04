import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { commitFile, readFile } from '@/lib/gitlab';
import { invalidate } from '@/lib/cache';
import {
  extractCommentBlock,
  locateAnchorFuzzy,
  renderAnchorQuote,
  serializeComments,
  type Comment,
} from '@/lib/comments';
import { normalizeMarkdown } from '@/lib/markdown-normalize';
import { splitFrontmatter, prependFrontmatter } from '@/lib/markdown-frontmatter';

export const dynamic = 'force-dynamic';

type EditBody = {
  body: string;
  /** The lastCommitId the client based their edit on. We reject the save
   *  if the file has changed since, so two editors can't silently clobber. */
  baseCommitId: string;
};

export async function POST(req: Request, { params }: { params: { path: string[] } }) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const path = params.path.join('/');
  if (!path.endsWith('.md')) {
    return NextResponse.json({ error: 'not a markdown file' }, { status: 400 });
  }

  let payload: EditBody;
  try {
    payload = (await req.json()) as EditBody;
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }
  if (typeof payload.body !== 'string') {
    return NextResponse.json({ error: 'body must be a string' }, { status: 400 });
  }
  if (typeof payload.baseCommitId !== 'string' || !payload.baseCommitId) {
    return NextResponse.json({ error: 'baseCommitId is required' }, { status: 400 });
  }

  const actorEmail = session.user.email;
  const actorName = session.user.name ?? actorEmail.split('@')[0];

  try {
    // Concurrent-edit gate: read current state and compare commit IDs.
    // Must bypass cache here so we never compare against a stale read.
    invalidate(`file:${path}`);
    const current = await readFile(path);
    if (!current) {
      return NextResponse.json({ error: 'file not found' }, { status: 404 });
    }
    if (current.lastCommitId !== payload.baseCommitId) {
      return NextResponse.json(
        {
          error: 'stale',
          message:
            'This doc was updated by someone else while you were editing. Refresh to see the latest, then re-apply your changes.',
          currentCommitId: current.lastCommitId,
        },
        { status: 409 },
      );
    }

    // Preserve the existing comment block — clients only ever see/edit the body
    const { body: currentBody, comments } = extractCommentBlock(current.content);
    const clientBody = extractCommentBlock(payload.body).body;

    // Preserve the server's YAML frontmatter on every save. The Tiptap editor
    // mangles frontmatter on its markdown roundtrip — collapses `tags:` and
    // `date:` into single-line H2 headers in the body, destroying the YAML.
    // Defensive guard: extract the server's frontmatter, strip whatever
    // (possibly mangled) frontmatter the client included, and re-prepend the
    // server copy. The body editor never reaches frontmatter through this
    // path — only the body content can change.
    const { frontmatter: serverFrontmatter } = splitFrontmatter(currentBody);
    const cleanedNewBody = prependFrontmatter(serverFrontmatter, clientBody);

    // Round-trip noop guard. The editor's markdown serializer isn't byte-
    // stable (`\<` → `&lt;`, blank-line collapsing, etc.), so even a doc
    // nobody touched re-emits a slightly different body on its next save.
    // If the only differences are serializer churn, skip the commit — that's
    // what was filling git history with `+1 -1` phantom commits and leaving
    // ` 2.md` sync artifacts on disk.
    if (normalizeMarkdown(cleanedNewBody) === normalizeMarkdown(currentBody)) {
      return NextResponse.json({ ok: true, commitId: current.lastCommitId, noop: true });
    }

    // Re-locate each anchor in the new body and refresh its before/after
    // context. Without this, edits anywhere in the file shift whitespace and
    // every comment falls through to the fuzzy fallback on subsequent loads.
    const migrated = migrateAnchors(comments, cleanedNewBody);
    const nextContent = serializeComments(cleanedNewBody, migrated);

    if (nextContent === current.content) {
      return NextResponse.json({ ok: true, commitId: current.lastCommitId, noop: true });
    }

    const { commitId } = await commitFile({
      path,
      content: nextContent,
      message: `edit(${path})`,
      actorEmail,
      actorName,
      lastCommitId: current.lastCommitId,
    });
    return NextResponse.json({ ok: true, commitId });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const CONTEXT_CHARS = 30;

function migrateAnchors(comments: Comment[], newBody: string): Comment[] {
  return comments.map((c) => {
    // A resolved thread keeps the quote it was resolved on. It is a record of
    // what was discussed, so it must not drift onto whatever the text became.
    if (c.resolved) return c;
    const loc = locateAnchorFuzzy(newBody, c.anchor);
    if (!loc) return c;
    const quoteRaw = newBody.slice(loc.start, loc.end);
    return {
      ...c,
      anchor: {
        quote: renderAnchorQuote(quoteRaw),
        quoteRaw,
        before: newBody.slice(Math.max(0, loc.start - CONTEXT_CHARS), loc.start),
        after: newBody.slice(loc.end, Math.min(newBody.length, loc.end + CONTEXT_CHARS)),
      },
    };
  });
}
