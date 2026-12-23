import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { commitFile, readFile } from '@/lib/gitlab';
import { invalidate } from '@/lib/cache';
import { extractCommentBlock, migrateAnchors, serializeComments, type Comment } from '@/lib/comments';
import { mergeBodies, rebaseOntoStored } from '@/lib/anchor-map';
import { backoffMs, isWriteConflict, sleep } from '@/lib/git/common';
import { normalizeMarkdown } from '@/lib/markdown-normalize';
import { splitFrontmatter, prependFrontmatter } from '@/lib/markdown-frontmatter';

export const dynamic = 'force-dynamic';

type EditBody = {
  /** The editor's current markdown, with frontmatter. */
  body: string;
  /** The version token (`lastCommitId`) the client loaded or last saved. */
  baseCommitId: string;
  /** The stored body at `baseCommitId`, as the client received it. With it, a
   *  save that arrives after someone else's can be merged instead of refused. */
  baseBody?: string;
  /** The editor's own serialization of that same version, taken before the
   *  person typed anything. The difference between this and `body` is exactly
   *  what the person changed. */
  baseEditorBody?: string;
};

/** How many times to re-read and re-apply when another write lands first. */
const MAX_ATTEMPTS = 4;

/**
 * Save an edit.
 *
 * Every write to a doc, edits and comment actions alike, goes through the
 * same compare-and-swap on the file's version token, so writes to one doc are
 * applied one after another and none is lost. This route decides what an edit
 * does when it finds the doc has moved on since the editor loaded it:
 *
 *   1. Only the discussion changed (someone commented, replied, resolved):
 *      the text is still what the editor started from, so the edit applies.
 *   2. The text changed too: a three-way merge by line. Edits to different
 *      parts of the doc both land, and the response carries the merged text
 *      for the editor to adopt.
 *   3. Both changed the same lines: 409, with the current text, and the
 *      person decides. Nothing is written.
 *
 * After the text is settled, each open thread's anchor is moved through the
 * edit (`migrateAnchors`) and the file is written in one commit.
 */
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
  const clientBody = extractCommentBlock(payload.body).body;
  const baseBody =
    typeof payload.baseBody === 'string' ? extractCommentBlock(payload.baseBody).body : null;
  const baseEditorBody =
    typeof payload.baseEditorBody === 'string'
      ? extractCommentBlock(payload.baseEditorBody).body
      : null;

  try {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Always a fresh read: the version token must be current.
      invalidate(`file:${path}`);
      const current = await readFile(path);
      if (!current) {
        return NextResponse.json({ error: 'file not found' }, { status: 404 });
      }

      // The comment block is the server's. Clients only ever send the body.
      const { body: currentBody, comments } = extractCommentBlock(current.content);

      // Frontmatter is the server's too. The editor mangles YAML on its
      // markdown round-trip, so whatever the client sent is dropped and the
      // stored frontmatter is put back.
      const { frontmatter: serverFrontmatter, body: currentText } = splitFrontmatter(currentBody);
      const withServerFrontmatter = (text: string) => prependFrontmatter(serverFrontmatter, text);

      let nextBody = withServerFrontmatter(clientBody);
      let merged = false;

      if (current.lastCommitId !== payload.baseCommitId) {
        const baseText = baseBody === null ? null : splitFrontmatter(baseBody).body;
        if (baseText === null) {
          // An older client that did not send its base: nothing to merge with.
          return staleResponse(current.lastCommitId, currentBody, comments);
        }
        if (normalizeMarkdown(baseText) !== normalizeMarkdown(currentText)) {
          // The text moved. Reduce the client's side to what the person
          // actually changed, then merge that with what is stored now.
          const mineText = splitFrontmatter(clientBody).body;
          const mine =
            baseEditorBody === null
              ? mineText
              : rebaseOntoStored(splitFrontmatter(baseEditorBody).body, mineText, baseText);
          const result = mergeBodies(baseText, mine, currentText);
          if (!result.ok) {
            return staleResponse(current.lastCommitId, currentBody, comments, true);
          }
          nextBody = prependFrontmatter(serverFrontmatter, result.body);
          merged = true;
        }
        // Otherwise only the discussion changed, and the edit applies as sent.
      }

      // Round-trip noop guard. The editor's markdown serializer isn't byte-
      // stable (`\<` → `&lt;`, blank-line collapsing, etc.), so even a doc
      // nobody touched re-emits a slightly different body on its next save.
      // If the only differences are serializer churn, skip the commit.
      if (normalizeMarkdown(nextBody) === normalizeMarkdown(currentBody)) {
        return NextResponse.json({
          ok: true,
          noop: true,
          commitId: current.lastCommitId,
          merged: current.lastCommitId !== payload.baseCommitId,
          body: currentBody,
          comments,
        });
      }

      const migrated = migrateAnchors(comments, currentBody, nextBody);
      const nextContent = serializeComments(nextBody, migrated);

      try {
        const { commitId } = await commitFile({
          path,
          content: nextContent,
          message: merged ? `edit(${path}): merged with a concurrent change` : `edit(${path})`,
          actorEmail,
          actorName,
          lastCommitId: current.lastCommitId,
        });
        return NextResponse.json({ ok: true, commitId, merged, body: nextBody, comments: migrated });
      } catch (err) {
        // Another write landed between the read and the commit. Go round
        // again from a fresh read; the merge above absorbs it.
        if (isWriteConflict(err) && attempt < MAX_ATTEMPTS - 1) {
          await sleep(backoffMs(attempt));
          continue;
        }
        throw err;
      }
    }
    return NextResponse.json(
      { error: 'busy', message: 'This doc is being written to heavily. Try again in a moment.' },
      { status: 503 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function staleResponse(
  currentCommitId: string,
  currentBody: string,
  comments: Comment[],
  conflict = false,
) {
  return NextResponse.json(
    {
      error: 'stale',
      conflict,
      message: conflict
        ? 'Someone else changed the same lines while you were editing. Nothing was saved. Reload to see their version; your draft is kept.'
        : 'This doc was updated by someone else while you were editing. Refresh to see the latest, then re-apply your changes.',
      currentCommitId,
      body: currentBody,
      comments,
    },
    { status: 409 },
  );
}
