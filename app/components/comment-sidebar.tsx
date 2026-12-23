'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightToLine,
  Check,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  SmilePlus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { formatDistanceToNow } from 'date-fns';
import { assignmentText, currentAssignment, extractMentions, participants } from '@/lib/assignment';
import type { Comment, CommentAnchor, CommentReply, Reaction } from '@/lib/comments';
import { MentionInput } from './mention-input';

const QUICK_REACTIONS = ['👍', '❤️', '🎉', '🚀', '👀', '✅', '❓'];

type Props = {
  /** Open threads. */
  comments: Comment[];
  /** Resolved threads, newest first. They stay in the file and show under
   *  the Resolved tab, read-only, with who closed them and when. */
  resolvedComments?: Comment[];
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onReply: (commentId: string, body: string, assignee?: string) => Promise<void>;
  onResolve: (commentId: string) => Promise<void>;
  onReopen?: (commentId: string) => Promise<void>;
  onEditComment: (commentId: string, body: string) => Promise<void>;
  onEditReply: (commentId: string, replyId: string, body: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onDeleteReply: (commentId: string, replyId: string) => Promise<void>;
  onToggleReaction: (commentId: string, replyId: string | null, emoji: string) => Promise<void>;
  /** Email of the signed-in viewer. Used to show owner-only controls. */
  currentUserEmail: string | null;
  draftAnchor: CommentAnchor | null;
  /** Vertical pixel offset where the user's current selection sits in the
   *  article. Used to place the draft card next to that text. */
  draftTop?: number | null;
  onSubmitDraft: (body: string, assignee?: string) => Promise<void>;
  onDismissDraft: () => void;
  /** When true, the doc is in edit mode — show "jump to anchor" affordances */
  editing?: boolean;
  onJumpToAnchor?: (anchor: CommentAnchor) => void;
  /** Map of commentId → vertical pixel offset of the anchor in the article.
   *  When present, cards are positioned next to their text (Google Docs style).
   *  When empty, falls back to a stacked layout. */
  anchorTops?: Record<string, number>;
  /** When false (mobile), force the stacked layout regardless of anchorTops. */
  positioningAllowed?: boolean;
};

const CARD_MIN_HEIGHT = 110;
const DRAFT_MIN_HEIGHT = 180;
const CARD_GAP = 12;
const ACTIVE_BUMP = 60;
const DRAFT_KEY = '__draft__';

export function CommentSidebar({
  comments,
  resolvedComments = [],
  activeId,
  onSelect,
  onReply,
  onResolve,
  onReopen,
  onEditComment,
  onEditReply,
  onDeleteComment,
  onDeleteReply,
  onToggleReaction,
  currentUserEmail,
  draftAnchor,
  draftTop,
  onSubmitDraft,
  onDismissDraft,
  editing,
  onJumpToAnchor,
  anchorTops,
  positioningAllowed = true,
}: Props) {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  // Starting a new comment always belongs on the Open tab.
  useEffect(() => {
    if (draftAnchor) setTab('open');
  }, [draftAnchor]);
  // A link to a closed thread opens the tab it is on, once.
  const openedHashRef = useRef('');
  useEffect(() => {
    const { hash } = window.location;
    if (hash === openedHashRef.current || !resolvedComments.some((c) => hash === `#comment-${c.id}`)) return;
    openedHashRef.current = hash;
    setTab('resolved');
  }, [resolvedComments]);
  const showingResolved = tab === 'resolved';

  // Compute positioned vs orphaned vs draft layout. Resolved threads are a
  // plain stacked list: their text may have changed since, so they are not
  // pinned next to it.
  const positioningEnabled =
    !showingResolved &&
    positioningAllowed &&
    !editing &&
    !!anchorTops &&
    Object.keys(anchorTops).length > 0;

  // Measure actual rendered card heights so the stacking algorithm doesn't
  // collide tall threads (active, with replies, or long bodies) into neighbors.
  const cardRefs = useRef(new Map<string, HTMLDivElement | null>());
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});

  const layout = useMemo(() => {
    const positions = anchorTops ?? {};
    type Item =
      | { kind: 'thread'; comment: Comment; top: number }
      | { kind: 'draft'; top: number };
    const items: Item[] = [];
    const orphaned: Comment[] = [];

    for (const c of comments) {
      const t = positions[c.id];
      if (typeof t === 'number') items.push({ kind: 'thread', comment: c, top: t });
      else orphaned.push(c);
    }

    // Include the draft in the layout so it doesn't overlap with anchored threads
    if (draftAnchor && typeof draftTop === 'number') {
      items.push({ kind: 'draft', top: Math.max(0, draftTop) });
    }

    items.sort((a, b) => a.top - b.top);
    let cursor = 0;
    const resolved = items.map((item) => {
      const minTop = Math.max(item.top, cursor);
      const key = item.kind === 'draft' ? DRAFT_KEY : item.comment.id;
      const fallback = item.kind === 'draft' ? DRAFT_MIN_HEIGHT : CARD_MIN_HEIGHT;
      const height = measuredHeights[key] ?? fallback;
      cursor = minTop + height + CARD_GAP;
      return { ...item, top: minTop };
    });
    return {
      positioned: resolved.filter((i): i is Extract<typeof resolved[number], { kind: 'thread' }> => i.kind === 'thread'),
      draft: resolved.find((i): i is Extract<typeof resolved[number], { kind: 'draft' }> => i.kind === 'draft'),
      orphaned,
      lastBottom: cursor,
    };
  }, [comments, anchorTops, draftAnchor, draftTop, measuredHeights]);

  // After each render, sync measured heights so layout re-runs with real sizes.
  useLayoutEffect(() => {
    if (!positioningEnabled) {
      if (Object.keys(measuredHeights).length > 0) setMeasuredHeights({});
      return;
    }
    const next: Record<string, number> = {};
    cardRefs.current.forEach((el, key) => {
      if (el) next[key] = el.offsetHeight;
    });
    // Drop entries for cards that no longer exist
    let changed = Object.keys(next).length !== Object.keys(measuredHeights).length;
    if (!changed) {
      for (const k of Object.keys(next)) {
        if (Math.abs((measuredHeights[k] ?? 0) - next[k]) > 1) {
          changed = true;
          break;
        }
      }
    }
    if (changed) setMeasuredHeights(next);
  });

  // Active comment gets nudged slightly to draw attention without disrupting layout
  const minHeightStyle = positioningEnabled
    ? { minHeight: `${layout.lastBottom + ACTIVE_BUMP + 100}px` }
    : undefined;

  return (
    <aside
      className={clsx(
        'w-full lg:w-[360px] shrink-0 pb-12',
        positioningEnabled
          ? 'relative'
          : 'lg:sticky lg:top-20 self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto',
      )}
      style={minHeightStyle}
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-500">
          Discussion
        </h2>
        <div role="tablist" aria-label="Threads" className="flex items-center gap-1">
          <TabButton selected={!showingResolved} onClick={() => setTab('open')}>
            Open {comments.length}
          </TabButton>
          {resolvedComments.length > 0 && (
            <TabButton selected={showingResolved} onClick={() => setTab('resolved')}>
              Resolved {resolvedComments.length}
            </TabButton>
          )}
        </div>
      </div>

      {/* Draft renders inline when no positioning, or absolute when positioned */}
      {draftAnchor && !positioningEnabled && !showingResolved && (
        <DraftCard
          anchor={draftAnchor}
          onSubmit={onSubmitDraft}
          onDismiss={onDismissDraft}
        />
      )}

      {!showingResolved && comments.length === 0 && !draftAnchor && <EmptyState />}

      {showingResolved ? (
        <div className="space-y-3">
          {resolvedComments.length === 0 && (
            <p className="text-xs text-ink-500">No resolved threads on this doc.</p>
          )}
          {resolvedComments.map((c) => (
            <div key={c.id} id={`comment-${c.id}`} className="scroll-mt-24">
              <ResolvedThread comment={c} onReopen={onReopen ? () => onReopen(c.id) : undefined} />
            </div>
          ))}
        </div>
      ) : positioningEnabled ? (
        <>
          {layout.positioned.map(({ comment, top }) => (
            <div
              key={comment.id}
              id={`comment-${comment.id}`}
              ref={(el) => {
                if (el) cardRefs.current.set(comment.id, el);
                else cardRefs.current.delete(comment.id);
              }}
              className="absolute left-0 right-0 transition-[top] duration-150 ease-out scroll-mt-24"
              style={{ top }}
            >
              <Thread
                comment={comment}
                active={activeId === comment.id}
                onSelect={() => onSelect(comment.id)}
                onReply={(body, assignee) => onReply(comment.id, body, assignee)}
                onResolve={() => onResolve(comment.id)}
                onEditComment={(body) => onEditComment(comment.id, body)}
                onEditReply={(replyId, body) => onEditReply(comment.id, replyId, body)}
                onDeleteComment={() => onDeleteComment(comment.id)}
                onDeleteReply={(replyId) => onDeleteReply(comment.id, replyId)}
                onToggleReaction={(replyId, emoji) => onToggleReaction(comment.id, replyId, emoji)}
                currentUserEmail={currentUserEmail}
                editing={editing}
                onJumpToAnchor={onJumpToAnchor}
              />
            </div>
          ))}
          {draftAnchor && layout.draft && (
            <div
              ref={(el) => {
                if (el) cardRefs.current.set(DRAFT_KEY, el);
                else cardRefs.current.delete(DRAFT_KEY);
              }}
              className="absolute left-0 right-0"
              style={{ top: layout.draft.top }}
            >
              <DraftCard
                anchor={draftAnchor}
                onSubmit={onSubmitDraft}
                onDismiss={onDismissDraft}
              />
            </div>
          )}
          {layout.orphaned.length > 0 && (
            <div
              className="absolute left-0 right-0 space-y-3"
              style={{ top: layout.lastBottom + 24 }}
            >
              <div className="text-[10px] uppercase tracking-wider text-ink-400 font-semibold pt-2 border-t border-dashed border-ink-200">
                Orphaned (the commented text was removed or rewritten)
              </div>
              {layout.orphaned.map((c) => (
                <div key={c.id} id={`comment-${c.id}`} className="scroll-mt-24">
                  <Thread
                    comment={c}
                    active={activeId === c.id}
                    onSelect={() => onSelect(c.id)}
                    onReply={(body, assignee) => onReply(c.id, body, assignee)}
                    onResolve={() => onResolve(c.id)}
                    onEditComment={(body) => onEditComment(c.id, body)}
                    onEditReply={(replyId, body) => onEditReply(c.id, replyId, body)}
                    onDeleteComment={() => onDeleteComment(c.id)}
                    onDeleteReply={(replyId) => onDeleteReply(c.id, replyId)}
                    onToggleReaction={(replyId, emoji) => onToggleReaction(c.id, replyId, emoji)}
                    currentUserEmail={currentUserEmail}
                    editing={editing}
                    onJumpToAnchor={onJumpToAnchor}
                  />
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {comments.map((c) => (
            <div key={c.id} id={`comment-${c.id}`} className="scroll-mt-24">
              <Thread
                comment={c}
                active={activeId === c.id}
                onSelect={() => onSelect(c.id)}
                onReply={(body, assignee) => onReply(c.id, body, assignee)}
                onResolve={() => onResolve(c.id)}
                onEditComment={(body) => onEditComment(c.id, body)}
                onEditReply={(replyId, body) => onEditReply(c.id, replyId, body)}
                onDeleteComment={() => onDeleteComment(c.id)}
                onDeleteReply={(replyId) => onDeleteReply(c.id, replyId)}
                onToggleReaction={(replyId, emoji) => onToggleReaction(c.id, replyId, emoji)}
                currentUserEmail={currentUserEmail}
                editing={editing}
                onJumpToAnchor={onJumpToAnchor}
              />
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

function TabButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={clsx(
        'text-xs rounded-md px-2 py-1 transition-colors',
        selected ? 'bg-ink-100 text-ink-900 font-medium' : 'text-ink-500 hover:text-ink-800',
      )}
    >
      {children}
    </button>
  );
}

/**
 * A resolved thread, read-only. It stays in the doc's hidden block as the
 * record of why the text says what it says; reopening puts it back in play.
 */
function ResolvedThread({
  comment,
  onReopen,
}: {
  comment: Comment;
  onReopen?: () => Promise<void>;
}) {
  const [reopening, setReopening] = useState(false);

  async function handleReopen() {
    if (!onReopen || reopening) return;
    setReopening(true);
    try {
      await onReopen();
    } catch (err) {
      console.error(err);
      alert(`Failed to reopen.\n\n${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReopening(false);
    }
  }

  const resolver = comment.resolvedByName ?? comment.resolvedBy;

  return (
    <div className="rounded-lg border border-ink-200 bg-ink-50 p-3">
      <blockquote className="text-[11px] italic text-ink-500 border-l-2 border-thread-resolved pl-2 mb-2 line-clamp-2">
        {comment.anchor.quote}
      </blockquote>

      <Message
        author={comment.authorName ?? comment.author}
        created={comment.created}
        edited={comment.edited}
        body={comment.body}
        mentions={comment.mentions}
        assignee={comment.assignee}
        assigneeName={comment.assigneeName}
      />

      {comment.thread && comment.thread.length > 0 && (
        <div className="mt-2 pt-2 border-t border-ink-100 space-y-2">
          {comment.thread.map((r) => (
            <Message
              key={r.id}
              author={r.authorName ?? r.author}
              created={r.created}
              edited={r.edited}
              body={r.body}
              mentions={r.mentions}
              assignee={r.assignee}
              assigneeName={r.assigneeName}
            />
          ))}
        </div>
      )}

      <div className="mt-3 pt-2 border-t border-ink-100 flex items-center justify-between gap-2">
        <span className="text-[11px] text-ink-500 flex items-center gap-1 min-w-0">
          <Check className="h-3 w-3 shrink-0" />
          <span className="truncate" title={comment.resolvedAt}>
            {currentAssignment(comment) ? 'Marked done' : 'Resolved'}
            {resolver ? ` by ${resolver}` : ''}
            {comment.resolvedAt ? ` ${timeAgo(comment.resolvedAt)}` : ''}
          </span>
        </span>
        {onReopen && (
          <button
            onClick={handleReopen}
            disabled={reopening}
            className="shrink-0 text-[11px] font-medium text-ink-600 hover:text-ink-900 flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            {reopening ? 'Reopening…' : 'Reopen'}
          </button>
        )}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-lg border border-dashed border-ink-200 p-4 text-xs text-ink-500">
      <MessageSquare className="h-4 w-4 mb-2 opacity-60" />
      No comments yet. Highlight any text in the doc and a “Comment” button
      will pop up.
    </div>
  );
}

function DraftCard({
  anchor,
  onSubmit,
  onDismiss,
}: {
  anchor: CommentAnchor;
  onSubmit: (body: string, assignee?: string) => Promise<void>;
  onDismiss: () => void;
}) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const names = useTeamNames();
  // A new thread can go to anyone the comment mentions.
  const candidates = useMemo(() => assignable({ text, names }), [text, names]);
  const assignee = candidates.find((c) => c.email === picked)?.email;
  const canSubmit = text.trim().length > 0 && !submitting;

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmit(text, assignee);
      setText('');
    } catch (e) {
      console.error(e);
      const msg = e instanceof Error ? e.message : String(e);
      alert(`Failed to post comment.\n\n${msg}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mb-4 rounded-lg border border-accent/40 bg-accent/5 p-3 shadow-soft">
      <div className="flex items-center gap-2 mb-2">
        <MessageSquarePlus className="h-3.5 w-3.5 text-accent-ink" />
        <span className="text-xs font-medium text-accent-ink">New thread</span>
        <button
          onClick={onDismiss}
          className="ml-auto text-ink-400 hover:text-ink-700"
          aria-label="Dismiss draft"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <blockquote className="text-xs italic text-ink-600 border-l-2 border-accent/40 pl-2 mb-2 line-clamp-3">
        {anchor.quote}
      </blockquote>
      <MentionInput
        autoFocus
        value={text}
        onChange={setText}
        onSubmit={handleSubmit}
        placeholder="Add a comment… @ to mention"
        minHeight={64}
      />
      <AssignControl candidates={candidates} value={assignee} onChange={setPicked} verb="Assign" />
      <div className="flex items-center justify-between mt-2">
        <span className="text-[10px] text-ink-400">⌘↩ to post</span>
        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="text-xs font-medium rounded-md px-3 py-1.5 bg-ink-900 text-white disabled:opacity-40 hover:bg-ink-800"
        >
          {submitting ? 'Posting…' : assignee ? 'Assign' : 'Comment'}
        </button>
      </div>
    </div>
  );
}

function Thread({
  comment,
  active,
  onSelect,
  onReply,
  onResolve,
  onEditComment,
  onEditReply,
  onDeleteComment,
  onDeleteReply,
  onToggleReaction,
  currentUserEmail,
  editing,
  onJumpToAnchor,
}: {
  comment: Comment;
  active: boolean;
  onSelect: () => void;
  onReply: (body: string, assignee?: string) => Promise<void>;
  onResolve: () => Promise<void>;
  onEditComment: (body: string) => Promise<void>;
  onEditReply: (replyId: string, body: string) => Promise<void>;
  onDeleteComment: () => Promise<void>;
  onDeleteReply: (replyId: string) => Promise<void>;
  onToggleReaction: (replyId: string | null, emoji: string) => Promise<void>;
  currentUserEmail: string | null;
  editing?: boolean;
  onJumpToAnchor?: (anchor: CommentAnchor) => void;
}) {
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const names = useTeamNames();
  /** id of the message (comment or reply) currently being edited inline. */
  const [editingId, setEditingId] = useState<string | null>(null);

  const isOwnerOfTop = isOwner(currentUserEmail, comment.author);
  const hasReplies = (comment.thread?.length ?? 0) > 0;
  const assignment = currentAssignment(comment);
  const candidates = useMemo(
    () => assignable({ text: replyText, names, comment, me: currentUserEmail }),
    [replyText, names, comment, currentUserEmail],
  );
  const assignee = candidates.find((c) => c.email === picked)?.email;
  // Offered while someone is writing, and always on a thread that is already a task.
  const showAssign = Boolean(assignment) || replyText.trim().length > 0;
  const canReply = (replyText.trim().length > 0 || Boolean(assignee)) && !replying;

  async function submitReply() {
    if (!canReply) return;
    setReplying(true);
    try {
      await onReply(replyText, assignee);
      setReplyText('');
      setPicked(null);
    } catch (e) {
      console.error(e);
      alert(`Failed to reply.\n\n${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setReplying(false);
    }
  }

  async function handleResolve(e: React.MouseEvent) {
    e.stopPropagation();
    const question = assignment ? 'Mark this as done?' : 'Resolve this thread?';
    if (!confirm(`${question} It moves to the Resolved tab and stays with the doc.`)) return;
    try {
      await onResolve();
    } catch (err) {
      console.error(err);
      alert(`Failed to resolve.\n\n${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleDeleteTop(e: React.MouseEvent) {
    e.stopPropagation();
    if (hasReplies) {
      alert('This thread has replies — resolve it instead.');
      return;
    }
    if (!confirm('Delete this comment? This cannot be undone.')) return;
    try {
      await onDeleteComment();
    } catch (err) {
      console.error(err);
      alert(`Failed to delete.\n\n${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleDeleteReply(replyId: string) {
    if (!confirm('Delete this reply? This cannot be undone.')) return;
    try {
      await onDeleteReply(replyId);
    } catch (err) {
      console.error(err);
      alert(`Failed to delete.\n\n${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <div
      onClick={onSelect}
      className={clsx(
        'group relative rounded-lg border bg-white p-3 cursor-pointer transition-all shadow-soft',
        active ? 'border-accent/60 ring-1 ring-accent/30' : 'border-ink-200 hover:border-ink-300',
      )}
    >
      <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        {onJumpToAnchor && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onJumpToAnchor(comment.anchor);
            }}
            title="Jump to this text"
            className="h-6 w-6 rounded-md flex items-center justify-center text-ink-400 hover:text-accent-ink hover:bg-accent/10 transition-colors"
          >
            <ArrowRightToLine className="h-3.5 w-3.5" />
          </button>
        )}
        {isOwnerOfTop && editingId !== comment.id && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setEditingId(comment.id);
            }}
            title="Edit comment"
            className="h-6 w-6 rounded-md flex items-center justify-center text-ink-400 hover:text-accent-ink hover:bg-accent/10 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          onClick={handleResolve}
          title={assignment ? 'Mark as done' : 'Resolve thread'}
          className="h-6 w-6 rounded-md flex items-center justify-center text-ink-400 hover:text-green-700 hover:bg-green-50 transition-colors"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        {isOwnerOfTop && (
          <OverflowMenu
            disabled={hasReplies}
            disabledHint="Thread has replies — resolve instead"
            items={[
              {
                label: 'Delete',
                icon: <Trash2 className="h-3.5 w-3.5" />,
                onClick: handleDeleteTop,
                destructive: true,
              },
            ]}
          />
        )}
      </div>

      {assignment && (
        <div className="flex items-center gap-1.5 mb-2 pr-24 text-[11px] font-medium text-accent-ink">
          <UserCheck className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate" title={assignment.email}>
            Assigned to{' '}
            {isOwner(currentUserEmail, assignment.email)
              ? 'you'
              : names[assignment.email.toLowerCase()] ?? assignment.name ?? assignment.email}
          </span>
        </div>
      )}

      <blockquote className="text-[11px] italic text-ink-500 border-l-2 border-thread-unresolved pl-2 mb-2 line-clamp-2 pr-24">
        {comment.anchor.quote}
      </blockquote>

      <Message
        author={comment.authorName ?? comment.author}
        created={comment.created}
        edited={comment.edited}
        body={comment.body}
        mentions={comment.mentions}
        assignee={comment.assignee}
        assigneeName={comment.assigneeName}
        reactions={comment.reactions}
        currentUserEmail={currentUserEmail}
        onToggleReaction={(emoji) => onToggleReaction(null, emoji)}
        editing={editingId === comment.id}
        onSaveEdit={async (body) => {
          await onEditComment(body);
          setEditingId(null);
        }}
        onCancelEdit={() => setEditingId(null)}
      />

      {comment.thread && comment.thread.length > 0 && (
        <div className="mt-2 pt-2 border-t border-ink-100 space-y-2">
          {comment.thread.map((r) => (
            <ReplyRow
              key={r.id}
              reply={r}
              isOwner={isOwner(currentUserEmail, r.author)}
              currentUserEmail={currentUserEmail}
              editing={editingId === r.id}
              onStartEdit={() => setEditingId(r.id)}
              onSaveEdit={async (body) => {
                await onEditReply(r.id, body);
                setEditingId(null);
              }}
              onCancelEdit={() => setEditingId(null)}
              onDelete={() => handleDeleteReply(r.id)}
              onToggleReaction={(emoji) => onToggleReaction(r.id, emoji)}
            />
          ))}
        </div>
      )}

      {active && editingId === null && (
        <div className="mt-3 pt-3 border-t border-ink-100" onClick={(e) => e.stopPropagation()}>
          <MentionInput
            value={replyText}
            onChange={setReplyText}
            onSubmit={submitReply}
            placeholder="Reply… @ to mention"
            minHeight={44}
            className="bg-ink-50"
          />
          {showAssign && (
            <AssignControl
              candidates={candidates}
              value={assignee}
              onChange={setPicked}
              verb={assignment ? 'Reassign' : 'Assign'}
            />
          )}
          <div className="flex items-center justify-end gap-2 mt-2">
            {assignment && (
              <button
                onClick={handleResolve}
                className="text-xs font-medium rounded-md px-3 py-1.5 text-ink-700 hover:bg-ink-100"
              >
                Mark as done
              </button>
            )}
            <button
              onClick={submitReply}
              disabled={!canReply}
              className="text-xs font-medium rounded-md px-3 py-1.5 bg-ink-900 text-white disabled:opacity-40 hover:bg-ink-800"
            >
              {replying ? 'Posting…' : assignee ? (assignment ? 'Reassign' : 'Assign') : 'Reply'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReplyRow({
  reply,
  isOwner,
  currentUserEmail,
  editing,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onToggleReaction,
}: {
  reply: CommentReply;
  isOwner: boolean;
  currentUserEmail: string | null;
  editing: boolean;
  onStartEdit: () => void;
  onSaveEdit: (body: string) => Promise<void>;
  onCancelEdit: () => void;
  onDelete: () => void;
  onToggleReaction: (emoji: string) => Promise<void>;
}) {
  return (
    <div className="group/reply relative">
      {isOwner && !editing && (
        <div className="absolute top-0 right-0 flex items-center gap-0.5 opacity-0 group-hover/reply:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onStartEdit();
            }}
            title="Edit reply"
            className="h-6 w-6 rounded-md flex items-center justify-center text-ink-400 hover:text-accent-ink hover:bg-accent/10 transition-colors"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <OverflowMenu
            items={[
              {
                label: 'Delete',
                icon: <Trash2 className="h-3.5 w-3.5" />,
                onClick: (e) => {
                  e.stopPropagation();
                  onDelete();
                },
                destructive: true,
              },
            ]}
          />
        </div>
      )}
      <Message
        author={reply.authorName ?? reply.author}
        created={reply.created}
        edited={reply.edited}
        body={reply.body}
        mentions={reply.mentions}
        assignee={reply.assignee}
        assigneeName={reply.assigneeName}
        reactions={reply.reactions}
        currentUserEmail={currentUserEmail}
        onToggleReaction={onToggleReaction}
        editing={editing}
        onSaveEdit={onSaveEdit}
        onCancelEdit={onCancelEdit}
      />
    </div>
  );
}

function Message({
  author,
  created,
  edited,
  body,
  mentions,
  assignee,
  assigneeName,
  reactions,
  currentUserEmail,
  onToggleReaction,
  editing,
  onSaveEdit,
  onCancelEdit,
}: {
  author: string;
  created: string;
  edited?: string;
  body: string;
  mentions?: string[];
  /** Set when this message assigned the thread to someone. */
  assignee?: string;
  assigneeName?: string;
  reactions?: Reaction[];
  currentUserEmail?: string | null;
  onToggleReaction?: (emoji: string) => Promise<void>;
  editing?: boolean;
  onSaveEdit?: (body: string) => Promise<void>;
  onCancelEdit?: () => void;
}) {
  const names = useTeamNames();
  const initials = author
    .split(/[\s.@]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <div className="h-5 w-5 rounded-full bg-accent/20 text-accent-ink text-[10px] font-semibold flex items-center justify-center">
          {initials}
        </div>
        <span className="text-xs font-medium text-ink-900">{author}</span>
        <span className="text-[10px] text-ink-400" title={created}>
          {timeAgo(created)}
        </span>
        {edited && (
          <span
            className="text-[10px] text-ink-400 italic"
            title={`Edited ${edited}`}
          >
            (edited)
          </span>
        )}
      </div>
      {editing && onSaveEdit && onCancelEdit ? (
        <EditMessageForm initial={body} onSave={onSaveEdit} onCancel={onCancelEdit} />
      ) : (
        <>
          <p className="text-sm text-ink-800 whitespace-pre-wrap">
            {renderWithMentions(body, mentions)}
          </p>
          {assignee && body !== assignmentText(assignee) && (
            <p className="mt-1 text-[11px] text-ink-500">
              Assigned to {names[assignee.toLowerCase()] ?? assigneeName ?? assignee}
            </p>
          )}
          {onToggleReaction && (
            <ReactionsBar
              reactions={reactions}
              currentUserEmail={currentUserEmail ?? null}
              onToggle={onToggleReaction}
            />
          )}
        </>
      )}
    </div>
  );
}

function ReactionsBar({
  reactions,
  currentUserEmail,
  onToggle,
}: {
  reactions?: Reaction[];
  currentUserEmail: string | null;
  onToggle: (emoji: string) => Promise<void>;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function onDoc(e: MouseEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setPickerOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [pickerOpen]);

  const grouped = useMemo(() => groupReactions(reactions ?? []), [reactions]);
  const me = currentUserEmail?.toLowerCase() ?? null;

  async function handleToggle(e: React.MouseEvent, emoji: string) {
    e.stopPropagation();
    setPickerOpen(false);
    try {
      await onToggle(emoji);
    } catch (err) {
      console.error(err);
    }
  }

  const hasAny = grouped.length > 0;

  return (
    <div className="flex items-center flex-wrap gap-1 mt-2">
      {grouped.map((g) => {
        const mine = me ? g.authors.some((a) => a.email.toLowerCase() === me) : false;
        return (
          <button
            key={g.emoji}
            onClick={(e) => handleToggle(e, g.emoji)}
            title={g.authors.map((a) => a.name ?? a.email).join(', ')}
            className={clsx(
              'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none transition-colors',
              mine
                ? 'border-accent/50 bg-accent/10 text-accent-ink'
                : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:bg-ink-50',
            )}
          >
            <span className="text-[13px] leading-none">{g.emoji}</span>
            <span className="font-medium">{g.authors.length}</span>
          </button>
        );
      })}
      <div ref={pickerRef} className="relative">
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPickerOpen((v) => !v);
          }}
          title="Add reaction"
          className={clsx(
            'h-6 w-6 rounded-full border border-ink-200 bg-white text-ink-400 hover:text-accent-ink hover:border-ink-300 flex items-center justify-center transition-colors',
            !hasAny && 'opacity-0 group-hover:opacity-100 focus-within:opacity-100 group-hover/reply:opacity-100',
          )}
          aria-label="Add reaction"
        >
          <SmilePlus className="h-3 w-3" />
        </button>
        {pickerOpen && (
          <div
            role="menu"
            className="absolute left-0 top-7 z-10 flex items-center gap-0.5 rounded-full border border-ink-200 bg-white shadow-soft px-1.5 py-1"
          >
            {QUICK_REACTIONS.map((emoji) => {
              const mine = grouped.find((g) => g.emoji === emoji)?.authors.some(
                (a) => me && a.email.toLowerCase() === me,
              );
              return (
                <button
                  key={emoji}
                  onClick={(e) => handleToggle(e, emoji)}
                  className={clsx(
                    'h-7 w-7 rounded-full flex items-center justify-center text-base transition-colors',
                    mine ? 'bg-accent/15' : 'hover:bg-ink-100',
                  )}
                >
                  {emoji}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function groupReactions(
  reactions: Reaction[],
): { emoji: string; authors: { email: string; name?: string }[] }[] {
  const order: string[] = [];
  const map = new Map<string, { email: string; name?: string }[]>();
  for (const r of reactions) {
    if (!map.has(r.emoji)) {
      map.set(r.emoji, []);
      order.push(r.emoji);
    }
    map.get(r.emoji)!.push({ email: r.author, name: r.authorName });
  }
  return order.map((emoji) => ({ emoji, authors: map.get(emoji)! }));
}

function EditMessageForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (body: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const trimmed = text.trim();
  const canSave = trimmed.length > 0 && trimmed !== initial.trim() && !saving;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(text);
    } catch (e) {
      console.error(e);
      alert(`Failed to save edit.\n\n${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      <MentionInput
        autoFocus
        value={text}
        onChange={setText}
        onSubmit={handleSave}
        placeholder="Edit comment… @ to mention"
        minHeight={56}
      />
      <div className="flex items-center justify-end gap-2">
        <button
          onClick={onCancel}
          disabled={saving}
          className="text-xs font-medium rounded-md px-3 py-1.5 text-ink-600 hover:bg-ink-100 disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={!canSave}
          className="text-xs font-medium rounded-md px-3 py-1.5 bg-ink-900 text-white disabled:opacity-40 hover:bg-ink-800"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

type OverflowItem = {
  label: string;
  icon?: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  destructive?: boolean;
};

function OverflowMenu({
  items,
  disabled,
  disabledHint,
}: {
  items: OverflowItem[];
  disabled?: boolean;
  disabledHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setOpen((v) => !v);
        }}
        title={disabled ? disabledHint : 'More'}
        aria-haspopup="menu"
        aria-expanded={open}
        className={clsx(
          'h-6 w-6 rounded-md flex items-center justify-center transition-colors',
          disabled
            ? 'text-ink-300 cursor-not-allowed'
            : 'text-ink-400 hover:text-ink-700 hover:bg-ink-100',
        )}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
      {open && !disabled && (
        <div
          role="menu"
          className="absolute right-0 top-7 z-10 min-w-[120px] rounded-md border border-ink-200 bg-white shadow-soft py-1"
        >
          {items.map((item, i) => (
            <button
              key={i}
              role="menuitem"
              onClick={(e) => {
                setOpen(false);
                item.onClick(e);
              }}
              className={clsx(
                'w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors',
                item.destructive
                  ? 'text-red-700 hover:bg-red-50'
                  : 'text-ink-700 hover:bg-ink-100',
              )}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function isOwner(currentUserEmail: string | null, author: string): boolean {
  if (!currentUserEmail) return false;
  return currentUserEmail.toLowerCase() === author.toLowerCase();
}

let teamNames: Promise<Record<string, string>> | null = null;
/** email -> display name, fetched once per page load. */
function loadTeamNames(): Promise<Record<string, string>> {
  teamNames ??= fetch('/api/team')
    .then((r) => r.json())
    .then((d: { members?: { email: string; name: string }[] }) =>
      Object.fromEntries((d.members ?? []).map((m) => [m.email.toLowerCase(), m.name])),
    )
    .catch(() => ({}));
  return teamNames;
}

function useTeamNames(): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    void loadTeamNames().then((m) => live && setNames(m));
    return () => {
      live = false;
    };
  }, []);
  return names;
}

type Candidate = { email: string; name: string };

/**
 * Who a message can hand the thread to: people it mentions, then people
 * already in the thread, then you. Whoever has it now is left out.
 */
function assignable({
  text,
  names,
  comment,
  me,
}: {
  text: string;
  names: Record<string, string>;
  comment?: Comment;
  me?: string | null;
}): Candidate[] {
  const hasRoster = Object.keys(names).length > 0;
  // With a roster, a half-typed address is not a person yet.
  const mentioned = extractMentions(text).filter((e) => !hasRoster || names[e.toLowerCase()]);
  const inThread = comment ? participants(comment) : [];
  const isMe = (email: string) => isOwner(me ?? null, email);
  const all: { email: string; name?: string }[] = [
    ...mentioned.map((email) => ({ email })),
    ...inThread.filter((p) => !isMe(p.email)),
    ...(me ? [{ email: me }] : []),
  ];
  const current = comment ? currentAssignment(comment)?.email.toLowerCase() : undefined;
  const out = new Map<string, Candidate>();
  for (const { email, name } of all) {
    const key = email.toLowerCase();
    if (key === current || out.has(key)) continue;
    out.set(key, { email: key, name: isMe(key) ? 'me' : names[key] ?? name ?? key });
  }
  return Array.from(out.values());
}

function AssignControl({
  candidates,
  value,
  onChange,
  verb,
}: {
  candidates: Candidate[];
  value: string | undefined;
  onChange: (email: string | null) => void;
  verb: 'Assign' | 'Reassign';
}) {
  if (candidates.length === 0) return null;
  const only = candidates.length === 1 ? candidates[0] : null;
  return (
    <div className="mt-2 text-xs text-ink-700">
      <div className="flex items-center gap-2 min-w-0">
        <label className="flex items-center gap-2 min-w-0">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked ? candidates[0].email : null)}
            className="accent-current shrink-0"
          />
          <span className="truncate">
            {verb} to{only ? ` ${only.name}` : ''}
          </span>
        </label>
        {!only && (
          <select
            aria-label={`${verb} to`}
            value={value ?? candidates[0].email}
            onChange={(e) => onChange(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-ink-200 bg-white px-1.5 py-1 text-xs"
          >
            {candidates.map((c) => (
              <option key={c.email} value={c.email}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {value && (
        <p className="mt-1 text-[11px] text-ink-500">
          It stays in {candidates.find((c) => c.email === value)?.name === 'me' ? 'your' : 'their'} inbox until it is marked done.
        </p>
      )}
    </div>
  );
}

/** Shows "@Maya Patel" for a stored "@maya@company.com"; the email stays in the title. */
function Mention({ raw }: { raw: string }) {
  const email = raw.slice(1);
  const name = useTeamNames()[email.toLowerCase()];
  return (
    <span title={email} className="text-accent-ink font-medium bg-accent/10 px-1 rounded">
      @{name ?? email}
    </span>
  );
}

export function renderWithMentions(body: string, _mentions?: string[]): React.ReactNode {
  const parts = body.split(/(@[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g);
  return parts.map((p, i) => (p.startsWith('@') ? <Mention key={i} raw={p} /> : <span key={i}>{p}</span>));
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return iso;
  }
}
