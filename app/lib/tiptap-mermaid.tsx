'use client';

import { useEffect, useRef, useState } from 'react';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import CodeBlock from '@tiptap/extension-code-block';
import type { NodeViewProps } from '@tiptap/react';
import { VisualBlock, isVisualBlockType } from '@/components/visual-blocks';

let mermaidReady = false;
let mermaidInit: Promise<void> | null = null;

async function ensureMermaid() {
  if (mermaidReady) return;
  if (mermaidInit) return mermaidInit;
  mermaidInit = import('mermaid').then(({ default: m }) => {
    m.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
    mermaidReady = true;
  });
  return mermaidInit;
}

function MermaidDiagram({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;
    const container = containerRef.current;
    setError(null);

    ensureMermaid()
      .then(() => import('mermaid'))
      .then(({ default: m }) => {
        if (cancelled) return;
        const id = `mermaid-${Math.random().toString(36).slice(2, 9)}`;
        return m.render(id, code);
      })
      .then((result) => {
        if (cancelled || !result) return;
        container.innerHTML = result.svg;
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Render error');
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  return error ? (
    <pre className="text-red-500 text-xs p-2 bg-red-50 rounded">{error}</pre>
  ) : (
    <div ref={containerRef} className="my-4 overflow-x-auto flex justify-center" />
  );
}

/**
 * Visual block (see components/visual-blocks.tsx): the rendered component,
 * with the YAML source kept in the editable content DOM behind an
 * "Edit source" toggle so the data stays editable in place.
 */
function VisualBlockNodeView({ node, extension, editor }: NodeViewProps) {
  const [editing, setEditing] = useState(false);
  const language: string = node.attrs.language ?? '';
  const docPath: string = (extension.options as { docPath?: string }).docPath ?? '';
  if (!isVisualBlockType(language)) return null;
  return (
    <NodeViewWrapper className="visual-block group relative my-6">
      <div contentEditable={false} className="not-prose">
        <VisualBlock type={language} source={node.textContent} docPath={docPath} />
      </div>
      {editor.isEditable ? (
        <button
          type="button"
          contentEditable={false}
          onClick={() => setEditing((e) => !e)}
          className="absolute -top-3 right-2 rounded-full border border-ink-200 bg-white px-2 py-0.5 text-[11px] text-ink-500 opacity-0 shadow-sm transition-opacity hover:text-ink-900 group-hover:opacity-100 focus:opacity-100"
        >
          {editing ? 'Done' : `Edit ${language}`}
        </button>
      ) : null}
      <pre className={editing ? '!mt-3' : 'hidden'}>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

function CodeNodeView(props: NodeViewProps) {
  const language: string = props.node.attrs.language ?? '';
  if (isVisualBlockType(language)) return <VisualBlockNodeView {...props} />;
  if (language === 'mermaid') {
    return (
      <NodeViewWrapper>
        <MermaidDiagram code={props.node.textContent} />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper>
      <pre>
        <NodeViewContent<'code'> as="code" className={language ? `language-${language}` : undefined} />
      </pre>
    </NodeViewWrapper>
  );
}

/**
 * CodeBlock extension with rich rendering for special fences:
 * ```mermaid → diagram; ```stats / bars / cards / steps / callout / quotes / schema /
 * embed / highlights → visual blocks. `docPath` resolves relative `src` paths in blocks.
 */
export const CodeBlockMermaid = CodeBlock.extend<{ docPath: string } & Record<string, unknown>>({
  addOptions() {
    return { ...this.parent?.(), docPath: '' } as ReturnType<NonNullable<typeof this.parent>> & { docPath: string };
  },
  addNodeView() {
    return ReactNodeViewRenderer(CodeNodeView);
  },
});
