'use client';

import { cfg, storageKey } from '@/lib/config';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { AlertTriangle, Check, ExternalLink, History, LayoutDashboard, Loader2, MessageSquarePlus } from 'lucide-react';
import clsx from 'clsx';
import { CommentSidebar } from './comment-sidebar';
import { DocEditor, type DocEditorHandle, type SelectionInfo } from './doc-editor';
import { assignmentText, extractMentions } from '@/lib/assignment';
import { anchorForSelection, type Comment, type CommentAnchor, type Reaction } from '@/lib/comments';
import { collectPlainText, plainOffsetAt } from '@/lib/tiptap-comment-decorations';
import { splitFrontmatter } from '@/lib/markdown-frontmatter';
import { displayLabelFromName } from '@/lib/tree';

type SaveStatus = 'clean' | 'unsaved' | 'saving' | 'error' | 'conflict';

/**
 * Docs that also power a dedicated functional surface. Their doc pages get a
 * prominent "open the view" button so people who land on the raw doc (shared
 * links, sidebar) discover the richer editor.
 */
const COMPANION_VIEWS: Record<string, { href: string; label: string }> = {
  ...(cfg.modules.dataModel ? { [cfg.content.dataModelDoc]: { href: '/data-model', label: 'Open model' } } : {}),
};

const AUTOSAVE_IDLE_MS = 12_000;
/** How often an open doc asks the server whether anything changed. */
const CHANGE_CHECK_MS = 15_000;

type DocPayload = {
  path: string;
  body: string;
  comments: Comment[];
  lastCommitId: string;
  gitlabUrl?: string;
  historyUrl?: string;
  /** `/visual/<path>.html` when a same-basename visual companion page is committed next to the doc. */
  visualUrl?: string;
};

type StoredDraft = {
  markdown: string;
  baseCommitId: string;
  savedAt: number;
};

const DRAFT_KEY_PREFIX = storageKey('draft:');
const DRAFT_DEBOUNCE_MS = 500;

function draftKey(path: string): string {
  return `${DRAFT_KEY_PREFIX}${path}`;
}

function readDraft(path: string): StoredDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(draftKey(path));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (typeof parsed.markdown !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeDraft(path: string, draft: StoredDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(draftKey(path), JSON.stringify(draft));
  } catch {
    /* quota or disabled storage — non-fatal */
  }
}

function clearDraft(path: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(draftKey(path));
  } catch {
    /* non-fatal */
  }
}

export function DocView({ path }: { path: string }) {
  const { data: session } = useSession();
  const [doc, setDoc] = useState<DocPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draftAnchor, setDraftAnchor] = useState<CommentAnchor | null>(null);
  const [draftTop, setDraftTop] = useState<number | null>(null);
  const [floater, setFloater] = useState<{ x: number; y: number } | null>(null);
  const [editorInitial, setEditorInitial] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('clean');
  // Track viewport so the comment sidebar can switch between Google-Docs-style
  // anchored positioning (lg+) and a stacked list below the editor (mobile/tablet).
  const [isLgUp, setIsLgUp] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(min-width: 1024px)').matches;
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsLgUp(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const editorWrapRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<DocEditorHandle | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const latestEditorMdRef = useRef<string>('');
  // Server-known baseline. Updated on every successful save so subsequent
  // saves use the latest commit id without round-tripping a full reload.
  // Comment writes (reply, resolve, react, ...) do NOT advance it: the commit
  // they return may sit on top of someone else's text edit this editor has
  // not seen, and claiming that version as the base would overwrite it on the
  // next save. The edit route tells "only the discussion changed" apart from
  // "the text changed" itself and merges accordingly.
  const baseBodyRef = useRef<string>('');
  const baseCommitIdRef = useRef<string>('');
  // The editor's *serialization* of the currently-loaded content. May differ
  // from `baseBodyRef` because tiptap-markdown's round-trip isn't byte-for-byte
  // stable (list bullets, blank lines, etc.). We compare the editor's current
  // output against this — not against the raw server body — so a fresh load
  // doesn't immediately appear dirty.
  const editorBaselineRef = useRef<string>('');
  const editorBaselineCapturedRef = useRef<boolean>(false);
  // What the server needs to merge a late save: the stored body at the base
  // version, and the editor's serialization of that same version.
  const mergeBaseRef = useRef<{ stored: string; editor: string }>({ stored: '', editor: '' });
  // Latest known version on the server, as last seen by a save or a change
  // check. Ahead of `baseCommitIdRef` while there are remote changes this
  // editor has not taken in.
  const seenCommitIdRef = useRef<string>('');
  const saveStatusRef = useRef<SaveStatus>('clean');
  // YAML frontmatter, kept out of the editor's reach. Tiptap's markdown
  // roundtrip mangles `---\nkey: val\n---` into `## key:` H2 headers, so we
  // strip it before passing content to the editor and re-prepend it on save.
  const frontmatterRef = useRef<string>('');
  // Reentrancy guards for the autosave loop.
  const saveInFlightRef = useRef<boolean>(false);
  const pendingSaveRef = useRef<boolean>(false);
  // The current selection inside the editor, used to drive the Comment floater
  // and to build new anchors at draft time.
  const selectionRef = useRef<SelectionInfo>({ text: '', from: 0, to: 0, coords: null });

  const reload = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch(`/api/doc/${path}`);
      if (!r.ok) throw new Error(`${r.status}`);
      const d = (await r.json()) as DocPayload;
      setDoc(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'load failed');
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Once the server doc has loaded, decide what the editor's initial content
  // should be: the server body, OR a recovered local draft (with the user's
  // consent). This is the always-on equivalent of the old "enter edit mode"
  // restore prompt.
  useEffect(() => {
    if (!doc || editorInitial !== null) return;
    // Split YAML frontmatter out of the doc — the editor only ever sees body.
    // Frontmatter is restored on save (server is also defensive, but this keeps
    // it from passing through Tiptap's lossy markdown roundtrip at all).
    const { frontmatter, body: bodyOnly } = splitFrontmatter(doc.body);
    frontmatterRef.current = frontmatter;

    // Server is always the baseline. Local draft (if any) sits on top.
    baseBodyRef.current = bodyOnly;
    baseCommitIdRef.current = doc.lastCommitId;
    seenCommitIdRef.current = doc.lastCommitId;
    mergeBaseRef.current = { stored: bodyOnly, editor: '' };
    // Re-capture editor baseline on the next first-emission after the editor
    // mounts/parses initialMarkdown.
    editorBaselineCapturedRef.current = false;
    editorBaselineRef.current = '';

    const draft = readDraft(path);
    // Compare draft against the body (frontmatter-stripped) so a draft that
    // pre-dates the frontmatter-split fix still matches when its content is
    // body-only. Drafts saved AFTER this fix are already body-only.
    const draftBody = draft ? splitFrontmatter(draft.markdown).body : '';
    if (draft && draftBody !== bodyOnly) {
      const ageMin = Math.max(1, Math.round((Date.now() - draft.savedAt) / 60_000));
      const sameBase = draft.baseCommitId === doc.lastCommitId;
      const msg = sameBase
        ? `You have an unsaved draft from ~${ageMin}m ago. Restore it?`
        : `You have a draft from ~${ageMin}m ago, but the doc has been updated by someone else since. Restore your draft anyway? (You'll be editing on top of their changes — review carefully.)`;
      if (window.confirm(msg)) {
        // The draft is unsaved work: the baseline stays the server's text.
        editorBaselineCapturedRef.current = true;
        editorBaselineRef.current = bodyOnly;
        latestEditorMdRef.current = draftBody;
        setEditorInitial(draftBody);
        setSaveStatus('unsaved');
        return;
      }
      clearDraft(path);
    }
    latestEditorMdRef.current = bodyOnly;
    setEditorInitial(bodyOnly);
    setSaveStatus('clean');
  }, [doc, editorInitial, path]);

  const startDraft = useCallback(() => {
    if (!doc) return;
    const sel = selectionRef.current;
    const quote = sel.text;
    if (!quote.trim()) return;

    // Find an anchor in the *current editor content* (which is what the user
    // is looking at). Anchors saved by the comments API target the server's
    // last-saved body — if the user has unsaved edits, the stored anchor may
    // not exactly match when re-rendered later, but `locateAnchorFuzzy` and
    // the editor decoration's plain-text matcher will both recover most cases.
    const body = latestEditorMdRef.current || doc.body;
    const pm = editorRef.current?.getEditor()?.state.doc;
    const { plain, map } = pm ? collectPlainText(pm) : { plain: body, map: [] };
    const anchor: CommentAnchor = anchorForSelection(body, quote, plain, plainOffsetAt(map, sel.from));

    // Position the draft card next to the selected text
    let top = 0;
    if (editorWrapRef.current && sel.coords) {
      const wrapRect = editorWrapRef.current.getBoundingClientRect();
      top = sel.coords.top - wrapRect.top;
    }
    setDraftAnchor(anchor);
    setDraftTop(top);
    setFloater(null);

    // Collapse the selection so the floater dismisses cleanly
    const ed = editorRef.current?.getEditor();
    if (ed) ed.commands.setTextSelection(sel.to);
  }, [doc]);

  const submitNewComment = useCallback(
    async (body: string, assignee?: string) => {
      if (!doc || !draftAnchor) return;
      const me = session?.user?.email ?? '';
      const meName = session?.user?.name ?? me.split('@')[0] ?? 'You';
      const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const optimistic: Comment = {
        id: tempId,
        anchor: draftAnchor,
        author: me,
        authorName: meName,
        created: new Date().toISOString(),
        body,
        mentions: extractMentions(body),
        assignee,
        thread: [],
        resolved: false,
      };
      setDoc((prev) =>
        prev ? { ...prev, comments: [...prev.comments, optimistic] } : prev,
      );
      const submittedAnchor = draftAnchor;
      setDraftAnchor(null);
      setDraftTop(null);

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'add', anchor: submittedAnchor, body, assignee }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        setDoc((prev) =>
          prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== tempId) } : prev,
        );
        throw e;
      }
    },
    [doc, draftAnchor, path, session],
  );

  const submitReply = useCallback(
    async (commentId: string, text: string, assignee?: string) => {
      const body = text.trim() || (assignee ? assignmentText(assignee) : '');
      const me = session?.user?.email ?? '';
      const meName = session?.user?.name ?? me.split('@')[0] ?? 'You';
      const tempReplyId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const optimisticReply = {
        id: tempReplyId,
        author: me,
        authorName: meName,
        created: new Date().toISOString(),
        body,
        mentions: extractMentions(body),
        assignee,
      };
      setDoc((prev) =>
        prev
          ? {
              ...prev,
              comments: prev.comments.map((c) =>
                c.id === commentId
                  ? { ...c, thread: [...(c.thread ?? []), optimisticReply] }
                  : c,
              ),
            }
          : prev,
      );

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reply', commentId, body: text, assignee }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        setDoc((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.map((c) =>
                  c.id === commentId
                    ? {
                        ...c,
                        thread: (c.thread ?? []).filter((r) => r.id !== tempReplyId),
                      }
                    : c,
                ),
              }
            : prev,
        );
        throw e;
      }
    },
    [path, session],
  );

  const editComment = useCallback(
    async (commentId: string, body: string) => {
      const newMentions = extractMentions(body);
      let snapshot: Comment | undefined;
      setDoc((prev) => {
        if (!prev) return prev;
        snapshot = prev.comments.find((c) => c.id === commentId);
        return {
          ...prev,
          comments: prev.comments.map((c) =>
            c.id === commentId
              ? { ...c, body, mentions: newMentions, edited: new Date().toISOString() }
              : c,
          ),
        };
      });

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'edit', commentId, body }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        if (snapshot) {
          const s = snapshot;
          setDoc((prev) =>
            prev
              ? {
                  ...prev,
                  comments: prev.comments.map((c) => (c.id === commentId ? s : c)),
                }
              : prev,
          );
        }
        throw e;
      }
    },
    [path],
  );

  const editReply = useCallback(
    async (commentId: string, replyId: string, body: string) => {
      const newMentions = extractMentions(body);
      let snapshot: Comment | undefined;
      setDoc((prev) => {
        if (!prev) return prev;
        snapshot = prev.comments.find((c) => c.id === commentId);
        return {
          ...prev,
          comments: prev.comments.map((c) =>
            c.id === commentId
              ? {
                  ...c,
                  thread: (c.thread ?? []).map((r) =>
                    r.id === replyId
                      ? { ...r, body, mentions: newMentions, edited: new Date().toISOString() }
                      : r,
                  ),
                }
              : c,
          ),
        };
      });

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'edit-reply', commentId, replyId, body }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        if (snapshot) {
          const s = snapshot;
          setDoc((prev) =>
            prev
              ? {
                  ...prev,
                  comments: prev.comments.map((c) => (c.id === commentId ? s : c)),
                }
              : prev,
          );
        }
        throw e;
      }
    },
    [path],
  );

  const deleteComment = useCallback(
    async (commentId: string) => {
      let removed: Comment | undefined;
      setDoc((prev) => {
        if (!prev) return prev;
        removed = prev.comments.find((c) => c.id === commentId);
        return {
          ...prev,
          comments: prev.comments.filter((c) => c.id !== commentId),
        };
      });

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', commentId }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        if (removed) {
          const r = removed;
          setDoc((prev) =>
            prev ? { ...prev, comments: [...prev.comments, r] } : prev,
          );
        }
        throw e;
      }
    },
    [path],
  );

  const deleteReply = useCallback(
    async (commentId: string, replyId: string) => {
      let snapshot: Comment | undefined;
      setDoc((prev) => {
        if (!prev) return prev;
        snapshot = prev.comments.find((c) => c.id === commentId);
        return {
          ...prev,
          comments: prev.comments.map((c) =>
            c.id === commentId
              ? { ...c, thread: (c.thread ?? []).filter((r) => r.id !== replyId) }
              : c,
          ),
        };
      });

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete-reply', commentId, replyId }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        if (snapshot) {
          const s = snapshot;
          setDoc((prev) =>
            prev
              ? {
                  ...prev,
                  comments: prev.comments.map((c) => (c.id === commentId ? s : c)),
                }
              : prev,
          );
        }
        throw e;
      }
    },
    [path],
  );

  const toggleReaction = useCallback(
    async (commentId: string, replyId: string | null, emoji: string) => {
      const me = session?.user?.email ?? '';
      const meName = session?.user?.name ?? me.split('@')[0] ?? 'You';
      if (!me) return;
      const now = new Date().toISOString();

      let snapshot: Comment | undefined;
      setDoc((prev) => {
        if (!prev) return prev;
        snapshot = prev.comments.find((c) => c.id === commentId);
        return {
          ...prev,
          comments: prev.comments.map((c) =>
            c.id === commentId
              ? replyId
                ? {
                    ...c,
                    thread: (c.thread ?? []).map((r) =>
                      r.id === replyId
                        ? { ...r, reactions: applyToggle(r.reactions, emoji, me, meName, now) }
                        : r,
                    ),
                  }
                : { ...c, reactions: applyToggle(c.reactions, emoji, me, meName, now) }
              : c,
          ),
        };
      });

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'react', commentId, replyId: replyId ?? undefined, emoji }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        if (snapshot) {
          const s = snapshot;
          setDoc((prev) =>
            prev
              ? {
                  ...prev,
                  comments: prev.comments.map((c) => (c.id === commentId ? s : c)),
                }
              : prev,
          );
        }
        console.error(e);
      }
    },
    [path, session],
  );

  const resolveComment = useCallback(
    async (commentId: string) => {
      // Resolving keeps the thread: it moves to the Resolved tab and stays in
      // the file. Optimistically flip the flag, then take the server's copy.
      const setResolved = (resolved: boolean) =>
        setDoc((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.map((c) =>
                  c.id === commentId
                    ? {
                        ...c,
                        resolved,
                        resolvedAt: resolved ? new Date().toISOString() : undefined,
                        resolvedBy: resolved ? session?.user?.email ?? undefined : undefined,
                        resolvedByName: resolved ? session?.user?.name ?? undefined : undefined,
                      }
                    : c,
                ),
              }
            : prev,
        );
      setResolved(true);

      try {
        const res = await fetch(`/api/comments/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'resolve', commentId }),
        });
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
        if (data.comments) {
          setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
        }
      } catch (e) {
        setResolved(false);
        throw e;
      }
    },
    [path, session],
  );

  const reopenComment = useCallback(
    async (commentId: string) => {
      const res = await fetch(`/api/comments/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reopen', commentId }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as { commitId?: string; comments?: Comment[] };
      if (data.comments) {
        setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
      }
    },
    [path],
  );

  // Move the open editor onto a newer server version: used when a save came
  // back merged with someone else's change, and when the change check finds new
  // text and nothing is unsaved here.
  const adoptServerVersion = useCallback(
    (next: { body: string; lastCommitId: string; comments?: Comment[] }) => {
      const { frontmatter, body: bodyOnly } = splitFrontmatter(next.body);
      frontmatterRef.current = frontmatter;
      baseBodyRef.current = bodyOnly;
      baseCommitIdRef.current = next.lastCommitId;
      seenCommitIdRef.current = next.lastCommitId;
      const shown = editorRef.current?.replaceContent(bodyOnly) ?? bodyOnly;
      mergeBaseRef.current = { stored: bodyOnly, editor: shown };
      editorBaselineCapturedRef.current = true;
      editorBaselineRef.current = shown;
      latestEditorMdRef.current = shown;
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      clearDraft(path);
      setDoc((prev) =>
        prev
          ? {
              ...prev,
              body: next.body,
              lastCommitId: next.lastCommitId,
              comments: next.comments ?? prev.comments,
            }
          : prev,
      );
      setSaveStatus('clean');
    },
    [path],
  );

  // The editor reports its first output only if loading changed something. If
  // the stored markdown round-trips exactly it stays silent, so take the
  // baseline from it directly once it has settled on the content.
  useEffect(() => {
    if (editorInitial === null) return;
    const timer = window.setTimeout(() => {
      if (editorBaselineCapturedRef.current || !editorRef.current?.getEditor()) return;
      const markdown = editorRef.current.getMarkdown();
      editorBaselineCapturedRef.current = true;
      editorBaselineRef.current = markdown;
      mergeBaseRef.current = { ...mergeBaseRef.current, editor: markdown };
    }, 150);
    return () => window.clearTimeout(timer);
  }, [editorInitial]);

  const performAutosave = useCallback(async () => {
    if (!editorRef.current) return;
    if (saveInFlightRef.current) {
      // Coalesce: if a save is already flying, mark that another is wanted.
      // The current save's `finally` will trigger a follow-up.
      pendingSaveRef.current = true;
      return;
    }
    const body = editorRef.current.getMarkdown();
    // Compare against the editor's loaded baseline, not the raw server body,
    // so a round-trip-only diff doesn't trigger a phantom save.
    if (body === editorBaselineRef.current) {
      setSaveStatus('clean');
      return;
    }
    saveInFlightRef.current = true;
    setSaveStatus('saving');
    try {
      // Re-prepend the frontmatter the editor never saw, so the saved file
      // round-trips intact even before the API-side defensive guard kicks in.
      const payloadBody = frontmatterRef.current + body;
      const mergeBase = mergeBaseRef.current;
      const res = await fetch(`/api/edit/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: payloadBody,
          baseCommitId: baseCommitIdRef.current,
          baseBody: frontmatterRef.current + mergeBase.stored,
          // Only meaningful once the editor has reported its first output.
          ...(mergeBase.editor ? { baseEditorBody: frontmatterRef.current + mergeBase.editor } : {}),
        }),
      });
      if (res.status === 409) {
        setSaveStatus('conflict');
        return;
      }
      if (!res.ok) {
        setSaveStatus('error');
        return;
      }
      const data = (await res.json()) as {
        commitId?: string;
        merged?: boolean;
        body?: string;
        comments?: Comment[];
      };
      // Anchors were moved through this edit on the server (and threads whose
      // text was deleted are now orphaned), so take its copy of the threads.
      if (data.comments) {
        setDoc((prev) => (prev ? { ...prev, comments: data.comments! } : prev));
      }
      const current = editorRef.current.getMarkdown();

      if (data.merged && typeof data.body === 'string') {
        // The save was merged with someone else's change: the stored text is
        // no longer what this editor holds.
        if (current === body) {
          // Nothing typed since the save went out: show the merged text.
          adoptServerVersion({
            body: data.body,
            lastCommitId: data.commitId ?? baseCommitIdRef.current,
            comments: data.comments,
          });
        } else {
          // Still typing. What was just sent is now the common ancestor: the
          // stored text is that plus their change, the editor is that plus
          // the new typing. The old version token stays, so the next save is
          // merged again and brings their change in.
          editorBaselineRef.current = body;
          mergeBaseRef.current = { stored: body, editor: body };
          setSaveStatus('unsaved');
        }
        return;
      }

      // Plain save: the stored text is now exactly what was sent. Advance
      // every baseline so dirty checks and the next save start from here.
      baseBodyRef.current = body;
      editorBaselineRef.current = body;
      mergeBaseRef.current = { stored: body, editor: body };
      if (data.commitId) {
        baseCommitIdRef.current = data.commitId;
        seenCommitIdRef.current = data.commitId;
      }
      clearDraft(path);
      // If the user kept typing while the save was in flight, the editor has
      // moved on — stay dirty and schedule another pass.
      if (current !== body) {
        setSaveStatus('unsaved');
      } else {
        setSaveStatus('clean');
      }
    } catch {
      setSaveStatus('error');
    } finally {
      saveInFlightRef.current = false;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        // Defer so the current React update flushes first
        window.setTimeout(() => performAutosave(), 0);
      }
    }
  }, [path, adoptServerVersion]);

  const scheduleAutosave = useCallback(() => {
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      performAutosave();
    }, AUTOSAVE_IDLE_MS);
  }, [performAutosave]);

  const flushAutosave = useCallback(() => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    performAutosave();
  }, [performAutosave]);

  const handleEditorChange = useCallback(
    (markdown: string) => {
      latestEditorMdRef.current = markdown;

      // First emission after the editor mounts/parses initialMarkdown: capture
      // it as the editor baseline. tiptap-markdown's parse/serialize round-trip
      // isn't byte-for-byte stable, so without this we'd falsely flag the doc
      // dirty on load and autosave a no-op revision.
      if (!editorBaselineCapturedRef.current) {
        editorBaselineCapturedRef.current = true;
        editorBaselineRef.current = markdown;
        mergeBaseRef.current = { ...mergeBaseRef.current, editor: markdown };
        // Status was already set by the load effect ('clean' for normal load,
        // 'unsaved' for draft-restored). Don't override.
        return;
      }

      const dirty = markdown !== editorBaselineRef.current;
      if (!dirty) {
        if (autosaveTimerRef.current) {
          window.clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = null;
        }
        clearDraft(path);
        setSaveStatus((s) => (s === 'saving' ? s : 'clean'));
        return;
      }
      // Keep localStorage in sync so a refresh mid-typing recovers cleanly.
      writeDraft(path, {
        markdown,
        baseCommitId: baseCommitIdRef.current,
        savedAt: Date.now(),
      });
      // Don't downgrade error/conflict to 'unsaved' — those require user action.
      setSaveStatus((s) =>
        s === 'error' || s === 'conflict' || s === 'saving' ? s : 'unsaved',
      );
      scheduleAutosave();
    },
    [path, scheduleAutosave],
  );

  const resolveConflict = useCallback(async () => {
    if (
      !window.confirm(
        'Someone else has saved changes to this doc. Reload to their version? Your local draft stays in localStorage and will be offered back when the editor reopens.',
      )
    ) {
      return;
    }
    setEditorInitial(null);
    setSaveStatus('clean');
    await reload();
  }, [reload]);

  useEffect(() => {
    saveStatusRef.current = saveStatus;
  }, [saveStatus]);

  // Change check. While the page is visible, ask every few seconds whether the
  // doc has moved on. New comments and replies always come in. New text comes
  // in only when there is nothing unsaved here; otherwise it is left for the
  // next save, where the server merges the two.
  useEffect(() => {
    let stopped = false;
    async function check() {
      if (stopped || document.visibilityState !== 'visible') return;
      if (saveInFlightRef.current || !seenCommitIdRef.current) return;
      try {
        const r = await fetch(`/api/doc/${path}?since=${encodeURIComponent(seenCommitIdRef.current)}`);
        if (!r.ok || stopped) return;
        const d = (await r.json()) as Partial<DocPayload> & { changed?: boolean };
        if (d.changed === false || !d.lastCommitId || typeof d.body !== 'string') return;
        // A save may have started while this request was out; it will report
        // the latest state itself.
        if (saveInFlightRef.current) return;
        const incoming = splitFrontmatter(d.body).body;
        const textChanged = incoming !== baseBodyRef.current;
        if (!textChanged || saveStatusRef.current !== 'clean') {
          // Same text, or unsaved work here: take the discussion only. New
          // text is not marked as seen, so it is offered again next time.
          if (!textChanged) seenCommitIdRef.current = d.lastCommitId;
          setDoc((prev) => (prev && d.comments ? { ...prev, comments: d.comments } : prev));
          return;
        }
        // Nothing unsaved: show their version.
        adoptServerVersion({ body: d.body, lastCommitId: d.lastCommitId, comments: d.comments });
      } catch {
        // Offline or a hiccup: the next tick tries again.
      }
    }
    const timer = window.setInterval(check, CHANGE_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [path, adoptServerVersion]);

  // Flush autosave when the tab loses focus or visibility changes
  useEffect(() => {
    function onHidden() {
      if (document.visibilityState === 'hidden') flushAutosave();
    }
    function onBlur() {
      flushAutosave();
    }
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('blur', onBlur);
    };
  }, [flushAutosave]);

  // ⌘S / Ctrl-S forces an immediate save
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        flushAutosave();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flushAutosave]);

  const handleSelectionChange = useCallback((info: SelectionInfo) => {
    selectionRef.current = info;
    if (!info.text || info.text.trim().length < 2 || !info.coords) {
      setFloater(null);
      return;
    }
    const midX = (info.coords.left + info.coords.right) / 2;
    setFloater({
      x: midX,
      y: Math.max(info.coords.top - 8, 40),
    });
  }, []);

  // Warn before unload when there's unsaved work or a save in flight
  useEffect(() => {
    if (saveStatus !== 'unsaved' && saveStatus !== 'saving') return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [saveStatus]);

  // On unmount: cancel any pending autosave (the doc-leave will have already
  // fired flushAutosave via the blur listener, so no work is lost).
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const pendingJumpRef = useRef<CommentAnchor | null>(null);

  const jumpToAnchor = useCallback((anchor: CommentAnchor) => {
    if (editorRef.current) {
      editorRef.current.jumpTo(anchor.quote);
    } else {
      pendingJumpRef.current = anchor;
    }
    setActiveId(null);
  }, []);

  // Process any pending jump once the editor mounts
  useEffect(() => {
    const anchor = pendingJumpRef.current;
    if (!anchor || !editorInitial) return;
    let cancelled = false;
    let attempts = 0;
    function tryJump() {
      if (cancelled) return;
      attempts += 1;
      if (editorRef.current?.jumpTo(anchor!.quote)) {
        pendingJumpRef.current = null;
      } else if (attempts < 30) {
        requestAnimationFrame(tryJump);
      }
    }
    requestAnimationFrame(tryJump);
    return () => {
      cancelled = true;
    };
  }, [editorInitial]);

  // Deep-link: #comment-XYZ scrolls the sidebar card into view and activates it
  const processedHashRef = useRef<string | null>(null);
  useEffect(() => {
    if (!doc) return;
    const hash = window.location.hash;
    if (!hash || hash === processedHashRef.current) return;
    const match = hash.match(/^#comment-(.+)$/);
    if (!match) return;
    const commentId = match[1];
    let attempts = 0;
    function tryScroll() {
      attempts += 1;
      const el = document.getElementById(`comment-${commentId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setActiveId(commentId);
        processedHashRef.current = hash;
      } else if (attempts < 30) {
        requestAnimationFrame(tryScroll);
      }
    }
    requestAnimationFrame(tryScroll);
  }, [doc]);

  // Measure each comment anchor's vertical position in the editor so the
  // sidebar can place cards next to their text (Google Docs style).
  const [anchorTops, setAnchorTops] = useState<Record<string, number>>({});
  const commentsLen = doc?.comments.length ?? 0;
  useLayoutEffect(() => {
    if (!editorWrapRef.current) return;
    const wrap = editorWrapRef.current;

    function measure() {
      const wrapRect = wrap.getBoundingClientRect();
      const next: Record<string, number> = {};
      wrap.querySelectorAll('[data-comment-id]').forEach((el) => {
        const id = el.getAttribute('data-comment-id');
        if (!id) return;
        const r = (el as HTMLElement).getBoundingClientRect();
        next[id] = r.top - wrapRect.top;
      });
      setAnchorTops((prev) => {
        // Avoid pointless re-renders when nothing changed
        const keys = Object.keys(next);
        if (keys.length === Object.keys(prev).length &&
          keys.every((k) => Math.abs((prev[k] ?? -1) - next[k]) < 1)) {
          return prev;
        }
        return next;
      });
    }

    measure();

    // Re-measure when decorations actually appear/disappear in the DOM
    const mo = new MutationObserver(measure);
    mo.observe(wrap, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-comment-id', 'class'] });

    const ro = new ResizeObserver(measure);
    ro.observe(wrap);

    window.addEventListener('resize', measure);
    return () => {
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [editorInitial, commentsLen]);

  // Auto-clear the floater when the user clicks elsewhere
  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      // If the click is on the floater button itself, let its onClick run
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-comment-floater]')) return;
      // Otherwise let the editor's selectionUpdate clear it naturally
    }
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const activeComments = useMemo(
    () => (doc ? doc.comments.filter((c) => !c.resolved) : []),
    [doc],
  );
  // Most recently resolved first.
  const resolvedComments = useMemo(
    () =>
      doc
        ? doc.comments
            .filter((c) => c.resolved)
            .sort((a, b) => (b.resolvedAt ?? b.created).localeCompare(a.resolvedAt ?? a.created))
        : [],
    [doc],
  );

  if (error) return <div className="p-8 text-ink-500">Couldn't load this doc: {error}</div>;
  if (!doc || editorInitial === null) return <DocSkeleton />;

  return (
    <div className="flex flex-col">
      <DocHeader
        path={path}
        gitlabUrl={doc.gitlabUrl}
        historyUrl={doc.historyUrl}
        visualUrl={doc.visualUrl}
        saveStatus={saveStatus}
        onResolveConflict={resolveConflict}
        onRetry={flushAutosave}
      />

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-stretch lg:items-start mt-4">
        <div ref={editorWrapRef} className="flex-1 min-w-0 w-full">
          <DocEditor
            ref={editorRef}
            docPath={path}
            initialMarkdown={editorInitial}
            onChange={handleEditorChange}
            comments={activeComments}
            activeCommentId={activeId}
            onAnchorClick={setActiveId}
            onSelectionChange={handleSelectionChange}
          />
        </div>

        <CommentSidebar
          comments={activeComments}
          resolvedComments={resolvedComments}
          activeId={activeId}
          onSelect={setActiveId}
          onReply={submitReply}
          onResolve={resolveComment}
          onReopen={reopenComment}
          onEditComment={editComment}
          onEditReply={editReply}
          onDeleteComment={deleteComment}
          onDeleteReply={deleteReply}
          onToggleReaction={toggleReaction}
          currentUserEmail={session?.user?.email ?? null}
          draftAnchor={draftAnchor}
          draftTop={draftTop}
          onSubmitDraft={submitNewComment}
          onDismissDraft={() => {
            setDraftAnchor(null);
            setDraftTop(null);
          }}
          onJumpToAnchor={jumpToAnchor}
          anchorTops={anchorTops}
          positioningAllowed={isLgUp}
        />

        {floater && (
          <button
            data-comment-floater
            onClick={startDraft}
            className="fixed z-50 -translate-x-1/2 -translate-y-full inline-flex items-center gap-1.5 rounded-full bg-ink-900 text-ink-50 px-3 py-1.5 text-xs font-medium shadow-soft hover:bg-ink-800"
            style={{ left: floater.x, top: floater.y }}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Comment
          </button>
        )}
      </div>
    </div>
  );
}

function DocHeader({
  path,
  gitlabUrl,
  historyUrl,
  visualUrl,
  saveStatus,
  onResolveConflict,
  onRetry,
}: {
  path: string;
  gitlabUrl?: string;
  historyUrl?: string;
  visualUrl?: string;
  saveStatus: SaveStatus;
  onResolveConflict: () => void;
  onRetry: () => void;
}) {
  // Root → `/`, each folder → its /folder page, the doc itself stays plain text.
  const parts = path.replace(/\.md$/, '').split('/');
  const crumbs: { label: string; href: string | null }[] = [{ label: cfg.brand.name, href: '/' }];
  let acc = '';
  parts.forEach((part, i) => {
    acc = acc ? `${acc}/${part}` : part;
    const isDoc = i === parts.length - 1;
    crumbs.push({
      label: isDoc ? part : displayLabelFromName(part),
      href: isDoc ? null : `/folder/${acc}`,
    });
  });
  return (
    <header className="sticky top-12 md:top-0 z-20 flex items-center justify-between py-3 border-b border-ink-200 bg-ink-50/95 backdrop-blur -mx-4 px-4 md:-mx-10 md:px-10">
      <nav className="text-xs text-ink-500 truncate" aria-label="breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i}>
            {i > 0 && <span className="mx-1.5 text-ink-300">/</span>}
            {c.href ? (
              <Link href={c.href} className="hover:text-ink-900 hover:underline">
                {c.label}
              </Link>
            ) : (
              <span className="text-ink-700 font-medium">{c.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="flex items-center gap-1.5 shrink-0 ml-4">
        {visualUrl && (
          <Link
            href={visualUrl}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-accent/90"
            title="This doc has a designed, interactive companion page"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            Open visual page
          </Link>
        )}
        {COMPANION_VIEWS[path] && (
          <Link
            href={COMPANION_VIEWS[path].href}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-xs font-medium text-accent-ink hover:bg-accent/20"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            {COMPANION_VIEWS[path].label}
          </Link>
        )}
        <SaveStatusPill status={saveStatus} onResolveConflict={onResolveConflict} onRetry={onRetry} />
        {historyUrl && (
          <a
            href={historyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-900 px-2 py-1 rounded-md hover:bg-ink-100"
            title="View commit history"
          >
            <History className="h-3.5 w-3.5" />
            History
          </a>
        )}
        {gitlabUrl && (
          <a
            href={gitlabUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-900 px-2 py-1 rounded-md hover:bg-ink-100"
            title="View the source file"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Source
          </a>
        )}
      </div>
    </header>
  );
}

function SaveStatusPill({
  status,
  onResolveConflict,
  onRetry,
}: {
  status: SaveStatus;
  onResolveConflict: () => void;
  onRetry: () => void;
}) {
  if (status === 'conflict') {
    return (
      <button
        onClick={onResolveConflict}
        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-md border border-amber-200"
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        Conflict — reload
      </button>
    );
  }
  if (status === 'error') {
    return (
      <button
        onClick={onRetry}
        className="inline-flex items-center gap-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-md border border-red-200"
      >
        <AlertTriangle className="h-3.5 w-3.5" />
        Sync error — retry
      </button>
    );
  }
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-500 px-2 py-1">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Saving…
      </span>
    );
  }
  if (status === 'unsaved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-500 px-2 py-1">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-400" />
        Unsaved changes
      </span>
    );
  }
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs text-ink-400 px-2 py-1')}>
      <Check className="h-3.5 w-3.5" />
      Saved
    </span>
  );
}

function DocSkeleton() {
  return (
    <div className="flex-1 animate-pulse space-y-3 py-8">
      <div className="h-10 w-2/3 bg-ink-100 rounded" />
      <div className="h-4 w-full bg-ink-100 rounded mt-6" />
      <div className="h-4 w-5/6 bg-ink-100 rounded" />
      <div className="h-4 w-4/6 bg-ink-100 rounded" />
      <div className="h-4 w-full bg-ink-100 rounded mt-4" />
      <div className="h-4 w-3/6 bg-ink-100 rounded" />
    </div>
  );
}

function applyToggle(
  existing: Reaction[] | undefined,
  emoji: string,
  email: string,
  name: string,
  now: string,
): Reaction[] | undefined {
  const arr = existing ?? [];
  const mine = arr.findIndex(
    (r) => r.emoji === emoji && r.author.toLowerCase() === email.toLowerCase(),
  );
  if (mine !== -1) {
    const next = arr.slice(0, mine).concat(arr.slice(mine + 1));
    return next.length === 0 ? undefined : next;
  }
  return [...arr, { emoji, author: email, authorName: name, created: now }];
}
