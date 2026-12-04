import { Node, mergeAttributes } from '@tiptap/core';

/**
 * Collapsible sections for docs: `<details>` / `<summary>` support in the
 * TipTap doc surface.
 *
 * Markdown contract (what authors write, and what serialization emits):
 *
 *   <details>
 *   <summary>Plain-text title</summary>
 *
 *   ...any markdown blocks (tables, lists, paragraphs)...
 *
 *   </details>
 *
 * - The summary is plain text by design: markdown inside inline HTML doesn't
 *   render (`**bold**` would show literally on the git host), so the summary row is
 *   styled bold via CSS instead.
 * - Collapsed/expanded state is view-only. Markdown never carries the `open`
 *   attribute, so editing a doc can't flip sections for other readers.
 * - The editor renders a custom wrapper (not a native <details>): native
 *   summary toggling is unreliable inside contentEditable, so an explicit
 *   toggle button drives an `open` node attribute instead.
 */

type MarkdownSerializerState = {
  write: (text: string) => void;
  text: (text: string, escape?: boolean) => void;
  render: (node: unknown, parent: unknown, index: number) => void;
  ensureNewLine: () => void;
  closeBlock: (node: unknown) => void;
};

export const DetailsSummary = Node.create({
  name: 'detailsSummary',
  content: 'text*',
  marks: '',
  defining: true,
  selectable: false,

  parseHTML() {
    return [{ tag: 'summary' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['summary', mergeAttributes(HTMLAttributes), 0];
  },

  addStorage() {
    return {
      markdown: {
        // Normally serialized by the parent `details` node; this fallback only
        // fires if a summary somehow ends up outside one.
        serialize(state: MarkdownSerializerState, node: { textContent: string }) {
          state.write('<summary>');
          state.text(node.textContent, false);
          state.write('</summary>');
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});

export const Details = Node.create({
  name: 'details',
  group: 'block',
  content: 'detailsSummary block+',
  defining: true,
  isolating: true,

  addAttributes() {
    return {
      open: {
        default: false,
        parseHTML: (element: HTMLElement) => element.hasAttribute('open'),
        // view-state only — never written back to HTML/markdown
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'details' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['details', mergeAttributes(HTMLAttributes, { 'data-type': 'details' }), 0];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let currentNode = node;

      const dom = document.createElement('div');
      dom.dataset.type = 'details';
      dom.className = 'tiptap-details' + (node.attrs.open ? ' is-open' : '');

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'tiptap-details-toggle';
      toggle.contentEditable = 'false';
      toggle.setAttribute('aria-label', 'Expand or collapse section');

      const contentDOM = document.createElement('div');
      contentDOM.className = 'tiptap-details-content';

      dom.append(toggle, contentDOM);

      toggle.addEventListener('click', (event) => {
        event.preventDefault();
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (typeof pos !== 'number') return;
        editor.view.dispatch(
          editor.view.state.tr.setNodeAttribute(pos, 'open', !currentNode.attrs.open),
        );
      });

      return {
        dom,
        contentDOM,
        update(updated) {
          if (updated.type.name !== 'details') return false;
          currentNode = updated;
          dom.classList.toggle('is-open', Boolean(updated.attrs.open));
          return true;
        },
      };
    };
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: MarkdownSerializerState,
          node: {
            forEach: (
              fn: (child: { type: { name: string }; textContent: string }, offset: number, index: number) => void,
            ) => void;
          },
        ) {
          state.write('<details>\n');
          node.forEach((child, _offset, index) => {
            if (child.type.name === 'detailsSummary') {
              state.write('<summary>');
              state.text(child.textContent, false);
              state.write('</summary>\n\n');
            } else {
              state.render(child, node, index);
            }
          });
          state.ensureNewLine();
          state.write('</details>');
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});
