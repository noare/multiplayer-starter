import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { mutateFile } from '@/lib/gitlab';
import {
  extractCommentBlock,
  serializeComments,
  newCommentId,
  newReplyId,
  type Comment,
  type CommentAnchor,
  type Reaction,
} from '@/lib/comments';
import { assignmentText, currentAssignment, extractMentions, participants } from '@/lib/assignment';
import { notifyMentions } from '@/lib/slack';
import { findMember, loadTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

type AddBody = {
  action: 'add';
  anchor: CommentAnchor;
  body: string;
  /** Email of the person the new thread is assigned to. */
  assignee?: string;
};

type ReplyBody = {
  action: 'reply';
  commentId: string;
  /** May be empty when `assignee` is set. */
  body: string;
  /** Email of the person this reply hands the thread to. */
  assignee?: string;
};

type ResolveBody = {
  action: 'resolve';
  commentId: string;
};

type ReopenBody = {
  action: 'reopen';
  commentId: string;
};

type DeleteReplyBody = {
  action: 'delete-reply';
  commentId: string;
  replyId: string;
};

type EditBody = {
  action: 'edit';
  commentId: string;
  body: string;
};

type EditReplyBody = {
  action: 'edit-reply';
  commentId: string;
  replyId: string;
  body: string;
};

type DeleteBody = {
  action: 'delete';
  commentId: string;
};

type ReactBody = {
  action: 'react';
  commentId: string;
  /** When set, target the reply within the thread; otherwise target the top-level comment. */
  replyId?: string;
  emoji: string;
};

type Body =
  | AddBody
  | ReplyBody
  | ResolveBody
  | ReopenBody
  | DeleteReplyBody
  | EditBody
  | EditReplyBody
  | DeleteBody
  | ReactBody;

/** Permission/business-rule failure that should surface as a 4xx, not a 500. */
class CommentActionError extends Error {
  readonly status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export async function POST(req: Request, { params }: { params: { path: string[] } }) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const path = params.path.join('/');
  if (!path.endsWith('.md')) {
    return NextResponse.json({ error: 'not a markdown file' }, { status: 400 });
  }

  let payload: Body;
  try {
    payload = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 });
  }

  const actorEmail = session.user.email;
  const actorName = session.user.name ?? actorEmail.split('@')[0];

  // Notification metadata captured during transform — we fire Slack after the
  // commit succeeds so a notification failure never blocks the comment.
  type NotifyMeta = {
    mentions: string[];
    assignee?: string;
    commentId: string;
    body: string;
    quote: string;
  };
  const notifyRef: { current: NotifyMeta | null } = { current: null };
  const updatedRef: { current: Comment[] } = { current: [] };

  // Looked up before the write so the transform stays synchronous.
  const assigneeEmail =
    (payload.action === 'add' || payload.action === 'reply') && typeof payload.assignee === 'string'
      ? payload.assignee.trim().toLowerCase()
      : '';
  const member = assigneeEmail ? findMember(await loadTeam(), assigneeEmail) : undefined;

  try {
    const { commitId } = await mutateFile({
      path,
      actorEmail,
      actorName,
      message: commitMessage(payload, path),
      transform: (current: string) => {
        const { body, comments } = extractCommentBlock(current);
        const { next, fired } = applyAction(
          comments,
          payload,
          { email: actorEmail, name: actorName },
          assigneeEmail ? { email: assigneeEmail, name: member?.name, onRoster: Boolean(member) } : null,
        );
        // Overwrite rather than set: a retried write must not keep the
        // notification of the attempt that lost.
        notifyRef.current = fired ?? null;
        updatedRef.current = next;
        return serializeComments(body, next);
      },
    });

    const n = notifyRef.current;
    if (n) {
      const proto = req.headers.get('x-forwarded-proto') ?? 'https';
      const host = req.headers.get('host') ?? '';
      const appUrl = process.env.NEXTAUTH_URL ?? `${proto}://${host}`;
      notifyMentions({
        mentionedEmails: n.mentions,
        assigneeEmail: n.assignee,
        fromName: actorName,
        fromEmail: actorEmail,
        docPath: path,
        commentId: n.commentId,
        body: n.body,
        quote: n.quote,
        appUrl,
      }).catch((e) => console.error('Slack notify failed:', e));
    }

    return NextResponse.json({
      ok: true,
      commitId,
      comments: updatedRef.current,
    });
  } catch (err) {
    if (err instanceof CommentActionError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'unknown';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function commitMessage(payload: Body, path: string): string {
  switch (payload.action) {
    case 'add':
      return `comment(${path}): new thread${payload.assignee ? `, assigned to ${payload.assignee}` : ''}`;
    case 'reply':
      return payload.assignee
        ? `comment(${path}): assign ${payload.commentId} to ${payload.assignee}`
        : `comment(${path}): reply on ${payload.commentId}`;
    case 'resolve':
      return `comment(${path}): resolve ${payload.commentId}`;
    case 'reopen':
      return `comment(${path}): reopen ${payload.commentId}`;
    case 'delete-reply':
      return `comment(${path}): delete reply ${payload.replyId} on ${payload.commentId}`;
    case 'edit':
      return `comment(${path}): edit ${payload.commentId}`;
    case 'edit-reply':
      return `comment(${path}): edit reply ${payload.replyId} on ${payload.commentId}`;
    case 'delete':
      return `comment(${path}): delete ${payload.commentId}`;
    case 'react':
      return payload.replyId
        ? `comment(${path}): react ${payload.emoji} on reply ${payload.replyId}`
        : `comment(${path}): react ${payload.emoji} on ${payload.commentId}`;
  }
}

type ActionResult = {
  next: Comment[];
  fired?: { mentions: string[]; assignee?: string; commentId: string; body: string; quote: string };
};

type AssigneeRequest = { email: string; name?: string; onRoster: boolean };

/**
 * The fields an assigning message carries. Only someone who can be reached
 * qualifies: on the roster, already in the thread, or named in the message.
 */
function assignmentFields(
  request: AssigneeRequest | null,
  text: string,
  actor: { email: string; name: string },
  thread?: Comment,
): { assignee?: string; assigneeName?: string } {
  if (!request) return {};
  const known = [...(thread ? participants(thread) : []), actor].find(
    (p) => p.email.toLowerCase() === request.email,
  );
  const named = extractMentions(text).some((m) => m.toLowerCase() === request.email);
  if (!request.onRoster && !known && !named) {
    throw new CommentActionError(`${request.email} is not on the team roster.`, 400);
  }
  const name = request.name ?? known?.name;
  return { assignee: request.email, ...(name ? { assigneeName: name } : {}) };
}

function applyAction(
  comments: Comment[],
  payload: Body,
  actor: { email: string; name: string },
  assigneeRequest: AssigneeRequest | null,
): ActionResult {
  const now = new Date().toISOString();

  switch (payload.action) {
    case 'add': {
      const text = (payload.body ?? '').trim();
      if (!text) return { next: comments };
      // Store all mentions (including self) so they show in /inbox.
      // Notification-time self-filter prevents Slack pings to yourself.
      const mentions = extractMentions(text);
      const mentionsForNotify = mentions.filter(
        (m) => m.toLowerCase() !== actor.email.toLowerCase(),
      );
      const assignment = assignmentFields(assigneeRequest, text, actor);
      const assigneeForNotify = notifiable(assignment.assignee, actor.email);
      const newComment: Comment = {
        id: newCommentId(),
        anchor: payload.anchor,
        author: actor.email,
        authorName: actor.name,
        created: now,
        body: text,
        mentions,
        ...assignment,
        thread: [],
        resolved: false,
      };
      return {
        next: [...comments, newComment],
        fired: mentionsForNotify.length || assigneeForNotify
          ? {
              mentions: mentionsForNotify,
              assignee: assigneeForNotify,
              commentId: newComment.id,
              body: text,
              quote: payload.anchor.quote,
            }
          : undefined,
      };
    }
    case 'reply': {
      const target = comments.find((c) => c.id === payload.commentId);
      if (!target) throw new CommentActionError('Comment not found.', 404);
      const already = currentAssignment(target)?.email.toLowerCase() === assigneeRequest?.email;
      const request = already ? null : assigneeRequest;
      if (request && target.resolved) {
        throw new CommentActionError('This thread was closed. Reopen it to assign it.', 409);
      }
      const written = (payload.body ?? '').trim();
      const assignment = assignmentFields(request, written, actor, target);
      const assigneeForNotify = notifiable(assignment.assignee, actor.email);
      const text = written || (assignment.assignee ? assignmentText(assignment.assignee) : '');
      if (!text) return { next: comments };
      const mentions = extractMentions(text);
      const mentionsForNotify = mentions.filter(
        (m) => m.toLowerCase() !== actor.email.toLowerCase(),
      );
      const next = comments.map((c) =>
        c.id === payload.commentId
          ? {
              ...c,
              thread: [
                ...(c.thread ?? []),
                {
                  id: newReplyId(),
                  author: actor.email,
                  authorName: actor.name,
                  created: now,
                  body: text,
                  mentions,
                  ...assignment,
                },
              ],
            }
          : c,
      );
      return {
        next,
        fired: mentionsForNotify.length || assigneeForNotify
          ? {
              mentions: mentionsForNotify,
              assignee: assigneeForNotify,
              commentId: target.id,
              body: text,
              quote: target.anchor.quote,
            }
          : undefined,
      };
    }
    case 'resolve': {
      // The thread stays in the file, marked resolved, so the reasoning
      // behind the doc remains readable by people and agents.
      return {
        next: comments.map((c) =>
          c.id === payload.commentId
            ? {
                ...c,
                resolved: true,
                resolvedAt: now,
                resolvedBy: actor.email,
                resolvedByName: actor.name,
              }
            : c,
        ),
      };
    }
    case 'reopen': {
      const target = comments.find((c) => c.id === payload.commentId);
      if (!target) throw new CommentActionError('Comment not found.', 404);
      return {
        next: comments.map((c) => {
          if (c.id !== payload.commentId) return c;
          const { resolvedAt: _at, resolvedBy: _by, resolvedByName: _name, ...rest } = c;
          return { ...rest, resolved: false };
        }),
      };
    }
    case 'delete-reply': {
      const target = comments.find((c) => c.id === payload.commentId);
      const reply = target?.thread?.find((r) => r.id === payload.replyId);
      if (!target || !reply) {
        throw new CommentActionError('Reply not found.', 404);
      }
      if (reply.author.toLowerCase() !== actor.email.toLowerCase()) {
        throw new CommentActionError('You can only delete your own replies.', 403);
      }
      return {
        next: comments.map((c) =>
          c.id === payload.commentId
            ? {
                ...c,
                thread: (c.thread ?? []).filter((r) => r.id !== payload.replyId),
              }
            : c,
        ),
      };
    }
    case 'edit': {
      const text = (payload.body ?? '').trim();
      if (!text) throw new CommentActionError('Comment body cannot be empty.', 400);
      const target = comments.find((c) => c.id === payload.commentId);
      if (!target) throw new CommentActionError('Comment not found.', 404);
      if (target.author.toLowerCase() !== actor.email.toLowerCase()) {
        throw new CommentActionError('You can only edit your own comments.', 403);
      }
      const newMentions = extractMentions(text);
      const oldMentionSet = new Set((target.mentions ?? []).map((m) => m.toLowerCase()));
      const addedMentions = newMentions.filter(
        (m) => !oldMentionSet.has(m.toLowerCase()) && m.toLowerCase() !== actor.email.toLowerCase(),
      );
      const next = comments.map((c) =>
        c.id === payload.commentId
          ? { ...c, body: text, mentions: newMentions, edited: now }
          : c,
      );
      return {
        next,
        fired: addedMentions.length
          ? {
              mentions: addedMentions,
              commentId: target.id,
              body: text,
              quote: target.anchor.quote,
            }
          : undefined,
      };
    }
    case 'edit-reply': {
      const text = (payload.body ?? '').trim();
      if (!text) throw new CommentActionError('Reply body cannot be empty.', 400);
      const target = comments.find((c) => c.id === payload.commentId);
      const reply = target?.thread?.find((r) => r.id === payload.replyId);
      if (!target || !reply) throw new CommentActionError('Reply not found.', 404);
      if (reply.author.toLowerCase() !== actor.email.toLowerCase()) {
        throw new CommentActionError('You can only edit your own replies.', 403);
      }
      const newMentions = extractMentions(text);
      const oldMentionSet = new Set((reply.mentions ?? []).map((m) => m.toLowerCase()));
      const addedMentions = newMentions.filter(
        (m) => !oldMentionSet.has(m.toLowerCase()) && m.toLowerCase() !== actor.email.toLowerCase(),
      );
      const next = comments.map((c) =>
        c.id === payload.commentId
          ? {
              ...c,
              thread: (c.thread ?? []).map((r) =>
                r.id === payload.replyId
                  ? { ...r, body: text, mentions: newMentions, edited: now }
                  : r,
              ),
            }
          : c,
      );
      return {
        next,
        fired: addedMentions.length
          ? {
              mentions: addedMentions,
              commentId: target.id,
              body: text,
              quote: target.anchor.quote,
            }
          : undefined,
      };
    }
    case 'delete': {
      const target = comments.find((c) => c.id === payload.commentId);
      if (!target) throw new CommentActionError('Comment not found.', 404);
      if (target.author.toLowerCase() !== actor.email.toLowerCase()) {
        throw new CommentActionError('You can only delete your own comments.', 403);
      }
      if ((target.thread?.length ?? 0) > 0) {
        throw new CommentActionError(
          'This thread has replies. Resolve it instead.',
          409,
        );
      }
      return {
        next: comments.filter((c) => c.id !== payload.commentId),
      };
    }
    case 'react': {
      const emoji = (payload.emoji ?? '').trim();
      if (!emoji) throw new CommentActionError('Emoji required.', 400);
      const target = comments.find((c) => c.id === payload.commentId);
      if (!target) throw new CommentActionError('Comment not found.', 404);
      if (payload.replyId) {
        const reply = target.thread?.find((r) => r.id === payload.replyId);
        if (!reply) throw new CommentActionError('Reply not found.', 404);
      }
      const next = comments.map((c) =>
        c.id === payload.commentId
          ? payload.replyId
            ? {
                ...c,
                thread: (c.thread ?? []).map((r) =>
                  r.id === payload.replyId
                    ? { ...r, reactions: toggleReaction(r.reactions, emoji, actor, now) }
                    : r,
                ),
              }
            : { ...c, reactions: toggleReaction(c.reactions, emoji, actor, now) }
          : c,
      );
      return { next };
    }
  }
}

/** Nobody is notified about what they did themselves. */
function notifiable(assignee: string | undefined, actorEmail: string): string | undefined {
  return assignee && assignee !== actorEmail.toLowerCase() ? assignee : undefined;
}

function toggleReaction(
  existing: Reaction[] | undefined,
  emoji: string,
  actor: { email: string; name: string },
  now: string,
): Reaction[] | undefined {
  const arr = existing ?? [];
  const mine = arr.findIndex(
    (r) => r.emoji === emoji && r.author.toLowerCase() === actor.email.toLowerCase(),
  );
  if (mine !== -1) {
    const next = arr.slice(0, mine).concat(arr.slice(mine + 1));
    return next.length === 0 ? undefined : next;
  }
  return [...arr, { emoji, author: actor.email, authorName: actor.name, created: now }];
}
