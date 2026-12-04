'use client';

import { cfg } from '@/lib/config';
import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import { Calendar, Sparkles } from 'lucide-react';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { DigestHeatmap } from './digest-heatmap';

type DigestEntry = {
  path: string;
  date: string | null;
  body: string;
  isQuiet?: boolean;
};

type DigestPayload = {
  digest: DigestEntry | null;
  lastActive?: DigestEntry | null;
  recent?: string[];
};

export function DailyDigest() {
  const [data, setData] = useState<DigestPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    fetch('/api/digest/latest')
      .then(async (r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return (await r.json()) as DigestPayload;
      })
      .then((d) => !cancel && setData(d))
      .catch((e: Error) => !cancel && setError(e.message));
    return () => {
      cancel = true;
    };
  }, []);

  if (error) {
    return null;
  }
  if (!data) {
    return <DigestSkeleton />;
  }
  if (!data.digest) {
    return (
      <section>
        <DigestHeader date={null} />
        <div className="rounded-xl border border-dashed border-ink-200 p-5 text-sm text-ink-500">
          No digests yet. The first one will land tomorrow morning.
        </div>
      </section>
    );
  }

  const body = stripDigestHeading(data.digest.body);
  const isQuiet = data.digest.isQuiet;

  return (
    <section>
      <DigestHeader date={data.digest.date} />
      <div className="rounded-xl border border-ink-200 bg-white p-6 shadow-soft">
        {isQuiet ? (
          <QuietPanel />
        ) : (
          <DigestBody body={body} />
        )}

        {isQuiet && data.lastActive && (
          <div className="mt-6 pt-6 border-t border-ink-200">
            <div className="flex items-baseline justify-between mb-3 flex-wrap gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                Last meaningful day
              </h3>
              {data.lastActive.date && (
                <span className="text-xs text-ink-400">
                  {prettyDate(data.lastActive.date)} ·{' '}
                  {ago(data.lastActive.date)}
                </span>
              )}
            </div>
            <DigestBody body={stripDigestHeading(data.lastActive.body)} />
          </div>
        )}
      </div>

      <div className="mt-4">
        <DigestHeatmap />
      </div>
    </section>
  );
}

function QuietPanel() {
  return (
    <p className="text-sm text-ink-600 italic">
      Quiet day. No material doc changes or new discussions in the last 24
      hours.
    </p>
  );
}

function DigestBody({ body }: { body: string }) {
  return (
    <article className="prose-doc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={{
          a: ({ node, ...props }) => (
            <a
              {...props}
              className="text-accent-ink underline-offset-2 hover:underline"
            />
          ),
        }}
      >
        {body}
      </ReactMarkdown>
    </article>
  );
}

function DigestHeader({ date }: { date: string | null }) {
  let label: string | null = null;
  if (date) {
    label = `${prettyDate(date)} · ${ago(date)}`;
  }
  return (
    <header className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-accent-ink" />
        <h2 className="font-serif text-xl font-semibold tracking-tight text-ink-900">
          Yesterday on {cfg.brand.name}
        </h2>
      </div>
      {label && (
        <span className="flex items-center gap-1 text-xs text-ink-500">
          <Calendar className="h-3 w-3" />
          {label}
        </span>
      )}
    </header>
  );
}

function DigestSkeleton() {
  return (
    <section>
      <div className="h-5 w-44 bg-ink-100 rounded mb-3 animate-pulse" />
      <div className="rounded-xl border border-ink-200 bg-white p-6 shadow-soft space-y-3">
        <div className="h-3 w-40 bg-ink-100 rounded animate-pulse" />
        <div className="h-3 w-full bg-ink-100 rounded animate-pulse" />
        <div className="h-3 w-5/6 bg-ink-100 rounded animate-pulse" />
        <div className="h-3 w-4/6 bg-ink-100 rounded animate-pulse" />
      </div>
    </section>
  );
}

function stripDigestHeading(body: string): string {
  // The cron always writes the file with a "# Daily digest — YYYY-MM-DD"
  // heading; we render our own header so strip it from the rendered body.
  return body.replace(/^#\s+Daily digest.*?\n+/, '');
}

function prettyDate(date: string): string {
  try {
    const d = parseISO(date);
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return date;
  }
}

function ago(date: string): string {
  try {
    return formatDistanceToNow(parseISO(date), { addSuffix: true });
  } catch {
    return date;
  }
}
