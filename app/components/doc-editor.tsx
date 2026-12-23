'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Heading from '@tiptap/extension-heading';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Markdown } from 'tiptap-markdown';
import { Details, DetailsSummary } from '@/lib/tiptap-details';
import { CodeBlockMermaid } from '@/lib/tiptap-mermaid';
import {
  CommentDecorations,
  collectPlainText,
  commentDecorationsPluginKey,
  plainOffsetAt,
  setCommentDecorationsState,
} from '@/lib/tiptap-comment-decorations';
import { diffRegions, mapRange } from '@/lib/anchor-map';
import type { Comment } from '@/lib/comments';

// Slugify heading text to a URL-safe anchor id. GitHub-style:
// lowercase, alphanumerics, hyphens for everything else, collapse + trim.
function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// Custom Heading node that bakes a slug-based id into renderHTML, so
// ProseMirror manages it natively (DOM-mutation approaches got stripped on
// subsequent transactions). De-duplication of repeated slugs is handled in a
// post-mount pass.
const HeadingWithAnchor = Heading.extend({
  renderHTML({ node, HTMLAttributes }) {
    const text = node.textContent ?? '';
    const slug = slugifyHeading(text);
    return [
      `h${node.attrs.level}`,
      slug ? { ...HTMLAttributes, id: slug } : HTMLAttributes,
      0,
    ];
  },
});

// Walk the rendered headings and append -1, -2 to any duplicate ids. Tiptap's
// renderHTML can't see sibling nodes, so we de-dupe here after the DOM is in
// the document.
function dedupeHeadingAnchors(dom: HTMLElement) {
  const headings = dom.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4, h5, h6');
  const counts = new Map<string, number>();
  headings.forEach((el) => {
    const base = el.id;
    if (!base) return;
    const n = counts.get(base) ?? 0;
    counts.set(base, n + 1);
    if (n > 0) el.id = `${base}-${n}`;
  });
}

function scrollToCurrentHash() {
  if (typeof window === 'undefined') return;
  const raw = window.location.hash.slice(1);
  if (!raw) return;
  const id = decodeURIComponent(raw);
  // Wait two frames so Tiptap finishes mounting + the DOM settles.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

export type DocEditorHandle = {
  getMarkdown: () => string;
  jumpTo: (quote: string) => boolean;
  /** Editor instance — exposed for selection-driven UI in the parent. */
  getEditor: () => Editor | null;
  /** Swap in newer text from the server, in place. The cursor stays on the
   *  text it was in, `onChange` does not fire, and undo cannot take the other
   *  person's change back out. Returns the editor's serialization of it. */
  replaceContent: (markdown: string) => string | null;
};

export type SelectionInfo = {
  /** Plain text currently selected (empty when collapsed). */
  text: string;
  /** ProseMirror positions. */
  from: number;
  to: number;
  /** Viewport coords of the selection's bounding rect (null when collapsed). */
  coords: { left: number; right: number; top: number; bottom: number } | null;
};

type Props = {
  /** Repo path of the doc. Visual blocks resolve relative `src` paths against it. */
  docPath?: string;
  /** Initial markdown content. Only used to initialize the editor — subsequent
   *  parent re-renders do not overwrite the editor state. */
  initialMarkdown: string;
  /** Fired on every content change so the parent can persist drafts to
   *  localStorage. Receives the current markdown serialization. */
  onChange?: (markdown: string) => void;
  /** Live list of unresolved comments. Drives inline decorations. */
  comments?: Comment[];
  /** Currently active comment id — decorated span gets `.is-active`. */
  activeCommentId?: string | null;
  /** Fired when the user clicks a decorated comment anchor in the editor. */
  onAnchorClick?: (commentId: string) => void;
  /** Fired on selection change. Used by the parent to position the floating
   *  "Comment" button. */
  onSelectionChange?: (info: SelectionInfo) => void;
};

/**
 * WYSIWYG editor for markdown docs.
 *
 * - Renders using the same `prose-doc` typography classes as the rendered
 *   article, so the editor surface is visually indistinguishable from reading.
 * - `tiptap-markdown` handles parse-on-init and serialize-on-save.
 * - Unresolved comments are overlaid via the CommentDecorations extension
 *   (visual-only — they don't leak into the markdown round-trip).
 * - Selection events are forwarded via `onSelectionChange` so the parent can
 *   render the "Comment" floater anchored to the selection.
 */
export const DocEditor = forwardRef<DocEditorHandle, Props>(function DocEditor(
  {
    docPath,
    initialMarkdown,
    onChange,
    comments,
    activeCommentId,
    onAnchorClick,
    onSelectionChange,
  },
  ref,
) {
  // Hold callbacks in refs so the editor (created once) always reads the
  // latest closure values without forcing a re-init on every parent render.
  const onChangeRef = useRef(onChange);
  const onAnchorClickRef = useRef(onAnchorClick);
  const onSelectionChangeRef = useRef(onSelectionChange);
  useEffect(() => {
    onChangeRef.current = onChange;
    onAnchorClickRef.current = onAnchorClick;
    onSelectionChangeRef.current = onSelectionChange;
  }, [onChange, onAnchorClick, onSelectionChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false, codeBlock: false }),
      CodeBlockMermaid.configure({ docPath: docPath ?? '' }),
      HeadingWithAnchor,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
        },
      }),
      Placeholder.configure({
        placeholder: 'Type to edit…',
      }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Details,
      DetailsSummary,
      // Task lists: `- [ ]` / `- [x]` round-trip through tiptap-markdown, so a
      // box ticked on the site is saved back into the file for every reader.
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown.configure({
        html: true,
        tightLists: true,
        linkify: true,
        transformPastedText: true,
      }),
      CommentDecorations.configure({
        onAnchorClick: (id: string) => onAnchorClickRef.current?.(id),
      }),
    ],
    content: initialMarkdown,
    autofocus: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'prose-doc focus:outline-none min-h-[400px] pb-32',
      },
    },
    onUpdate: ({ editor }) => {
      dedupeHeadingAnchors(editor.view.dom as HTMLElement);
      const fn = onChangeRef.current;
      if (!fn) return;
      const md =
        (editor.storage as { markdown?: { getMarkdown: () => string } }).markdown?.getMarkdown() ??
        editor.getText();
      fn(md);
    },
    onSelectionUpdate: ({ editor }) => {
      const cb = onSelectionChangeRef.current;
      if (!cb) return;
      const { from, to, empty } = editor.state.selection;
      if (empty) {
        cb({ text: '', from, to, coords: null });
        return;
      }
      const text = editor.state.doc.textBetween(from, to, ' ');
      // ProseMirror returns 1px-wide rects at the endpoints — combine them to
      // get a bounding box for the selection's visible region.
      const startCoords = editor.view.coordsAtPos(from);
      const endCoords = editor.view.coordsAtPos(to);
      cb({
        text,
        from,
        to,
        coords: {
          left: Math.min(startCoords.left, endCoords.left),
          right: Math.max(startCoords.right, endCoords.right),
          top: Math.min(startCoords.top, endCoords.top),
          bottom: Math.max(startCoords.bottom, endCoords.bottom),
        },
      });
    },
  });

  // Sync comment-decoration state and trigger a refresh whenever the comments
  // list or active id changes. The extension reads state from a module-level
  // ref so we don't need to recreate the editor.
  useEffect(() => {
    setCommentDecorationsState({
      comments: comments ?? [],
      activeId: activeCommentId ?? null,
    });
    if (editor && !editor.isDestroyed) {
      const tr = editor.state.tr.setMeta(commentDecorationsPluginKey, true);
      editor.view.dispatch(tr);
    }
  }, [comments, activeCommentId, editor]);

  // Heading anchors: ids come from HeadingWithAnchor's renderHTML; we just
  // need to de-dupe collisions (sibling headings can't see each other in
  // renderHTML) and trigger the initial hash scroll once the DOM is attached.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        dedupeHeadingAnchors(editor.view.dom as HTMLElement);
        scrollToCurrentHash();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
    };
  }, [editor]);

  // Re-scroll if the hash changes after initial mount (deep-link paste, anchor
  // click in another tab). Ids are kept current by the effect above + onUpdate.
  useEffect(() => {
    const handler = () => scrollToCurrentHash();
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      getMarkdown: () => {
        if (!editor) return initialMarkdown;
        return (editor.storage as { markdown?: { getMarkdown: () => string } }).markdown?.getMarkdown() ??
          editor.getText();
      },
      jumpTo: (quote: string) => {
        if (!editor) return false;
        return scrollEditorToQuote(editor, quote);
      },
      getEditor: () => editor,
      replaceContent: (markdown: string) => {
        if (!editor || editor.isDestroyed) return null;
        const before = collectPlainText(editor.state.doc);
        const { from, to } = editor.state.selection;
        editor
          .chain()
          .setMeta('addToHistory', false)
          .setContent(markdown, { emitUpdate: false })
          .run();
        const after = collectPlainText(editor.state.doc);
        const regions = diffRegions(before.plain, after.plain);
        const carry = (pos: number) => {
          const at = plainOffsetAt(before.map, pos);
          const next = mapRange(regions, at, at)?.start ?? at;
          if (next < after.map.length) return after.map[next];
          return editor.state.doc.content.size;
        };
        editor
          .chain()
          .setMeta('addToHistory', false)
          .setTextSelection({ from: carry(from), to: carry(to) })
          .run();
        dedupeHeadingAnchors(editor.view.dom as HTMLElement);
        return (
          (editor.storage as { markdown?: { getMarkdown: () => string } }).markdown?.getMarkdown() ??
          editor.getText()
        );
      },
    }),
    [editor, initialMarkdown],
  );

  // If the initial content changes (e.g. doc reloaded from server), reset
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      const current = (
        editor.storage as { markdown?: { getMarkdown: () => string } }
      ).markdown?.getMarkdown();
      if (current !== initialMarkdown) {
        editor.commands.setContent(initialMarkdown);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMarkdown]);

  return <EditorContent editor={editor} />;
});

/**
 * Search the editor's text for a quote, place the selection on the first match,
 * and scroll it into view. Used by "edit at this comment" jump.
 */
function scrollEditorToQuote(editor: Editor, quote: string): boolean {
  const needle = quote.trim();
  if (!needle) return false;
  const doc = editor.state.doc;
  let foundPos = -1;
  let foundEnd = -1;
  doc.descendants((node, pos) => {
    if (foundPos !== -1) return false;
    if (node.isText && node.text) {
      const idx = node.text.indexOf(needle);
      if (idx !== -1) {
        foundPos = pos + idx;
        foundEnd = foundPos + needle.length;
        return false;
      }
    }
    return true;
  });
  if (foundPos === -1) return false;
  editor.commands.focus();
  editor.commands.setTextSelection({ from: foundPos, to: foundEnd });
  // Scroll the matched range into view
  const dom = editor.view.domAtPos(foundPos).node as HTMLElement | Text;
  const el = dom instanceof Text ? dom.parentElement : dom;
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return true;
}
