'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ChevronRight, Inbox, MessageSquare, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { formatDistanceToNow } from 'date-fns';
import { headline, needsAttention, statusOf, type InboxItem } from '@/lib/inbox';
import { renderWithMentions } from './comment-sidebar';

export function InboxView() {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHandled, setShowHandled] = useState(false);

  useEffect(() => {
    let cancel = false;
    fetch('/api/inbox')
      .then(async (r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return (await r.json()) as { items: InboxItem[] };
      })
      .then((d) => !cancel && setItems(d.items))
      .catch((e: Error) => !cancel && setError(e.message));
    return () => {
      cancel = true;
    };
  }, []);

  const { assigned, waiting, replies, closed, handled } = useMemo(() => {
    const all = items ?? [];
    return {
      assigned: all.filter((it) => !it.closed && it.assignment),
      waiting: all.filter((it) => needsAttention(it) && !it.assignment && it.mentions.length > 0),
      replies: all.filter((it) => needsAttention(it) && !it.assignment && it.mentions.length === 0),
      closed: all
        .filter((it) => it.closed)
        .sort((a, b) => b.closed!.at.localeCompare(a.closed!.at)),
      handled: all.filter((it) => !it.closed && !needsAttention(it)),
    };
  }, [items]);
  const nothingOpen = assigned.length === 0 && waiting.length === 0 && replies.length === 0;

  return (
    <div className="max-w-3xl py-6">
      <header className="flex items-center gap-2 mb-2">
        <Inbox className="h-5 w-5 text-accent-ink" />
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Inbox</h1>
      </header>
      <p className="text-sm text-ink-600 mb-8">
        Threads assigned to you stay here until they are marked done. Threads that
        mention you, or that you wrote in, move to <em>Handled</em> once you reply
        or react, and come back if anyone adds to them.
      </p>

      {error && <p className="text-sm text-ink-500">Couldn't load your inbox: {error}</p>}
      {!items && !error && <InboxSkeleton />}

      {items && (
        <>
          {nothingOpen && handled.length === 0 && closed.length === 0 && (
            <div className="rounded-xl border border-dashed border-ink-200 p-8 text-center text-ink-500 text-sm">
              <MessageSquare className="h-5 w-5 mx-auto mb-2 opacity-50" />
              Nothing here. You'll see threads that are assigned to you or mention you, and replies to
              what you wrote.
            </div>
          )}

          {assigned.length > 0 && (
            <section className="mb-10">
              <SectionHeader label="Assigned to you" count={assigned.length} accent />
              <ul className="space-y-3">
                {assigned.map((it) => (
                  <InboxItemCard key={`${it.docPath}-${it.commentId}`} item={it} />
                ))}
              </ul>
            </section>
          )}

          {waiting.length > 0 && (
            <section className="mb-10">
              <SectionHeader label="Mentions you" count={waiting.length} accent />
              <ul className="space-y-3">
                {waiting.map((it) => (
                  <InboxItemCard key={`${it.docPath}-${it.commentId}`} item={it} />
                ))}
              </ul>
            </section>
          )}

          {replies.length > 0 && (
            <section className="mb-10">
              <SectionHeader label="Replies in your threads" count={replies.length} accent />
              <ul className="space-y-3">
                {replies.map((it) => (
                  <InboxItemCard key={`${it.docPath}-${it.commentId}`} item={it} />
                ))}
              </ul>
            </section>
          )}

          {nothingOpen && handled.length > 0 && (
            <div className="rounded-xl border border-dashed border-ink-200 p-6 text-center text-ink-500 text-sm mb-10">
              <Sparkles className="h-5 w-5 mx-auto mb-2 opacity-60 text-accent-ink" />
              You're all caught up. {handled.length} handled thread
              {handled.length === 1 ? '' : 's'} below.
            </div>
          )}

          {closed.length > 0 && (
            <section className="mb-10">
              <SectionHeader label="Recently closed" count={closed.length} />
              <ul className="space-y-3">
                {closed.map((it) => (
                  <InboxItemCard key={`${it.docPath}-${it.commentId}`} item={it} dimmed />
                ))}
              </ul>
            </section>
          )}

          {handled.length > 0 && (
            <section>
              <button
                onClick={() => setShowHandled((s) => !s)}
                className="w-full flex items-center gap-2 mb-3 text-left group"
              >
                {showHandled ? (
                  <ChevronDown className="h-4 w-4 text-ink-400 group-hover:text-ink-700" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-ink-400 group-hover:text-ink-700" />
                )}
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                  Handled
                </span>
                <span className="text-xs text-ink-400">{handled.length}</span>
              </button>
              {showHandled && (
                <ul className="space-y-3">
                  {handled.map((it) => (
                    <InboxItemCard key={`${it.docPath}-${it.commentId}`} item={it} dimmed />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function SectionHeader({
  label,
  count,
  accent,
}: {
  label: string;
  count: number;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span
        className={clsx(
          'text-xs font-semibold uppercase tracking-wider',
          accent ? 'text-accent-ink' : 'text-ink-500',
        )}
      >
        {label}
      </span>
      <span className="text-xs text-ink-400">{count}</span>
    </div>
  );
}

function InboxItemCard({ item, dimmed }: { item: InboxItem; dimmed?: boolean }) {
  const status = statusOf(item);
  const shown = headline(item);
  // A closed thread is about who closed it, not about its last message.
  const who = item.closed?.by ?? shown?.authorName ?? shown?.author ?? item.threadAuthorName ?? item.threadAuthor;
  const when = item.closed?.at ?? shown?.created ?? item.latestActivityAt;

  return (
    <li
      className={clsx(
        'rounded-lg border bg-white p-4 shadow-soft transition-colors',
        dimmed
          ? 'border-ink-200 opacity-70 hover:opacity-100'
          : 'border-ink-200 hover:border-ink-300',
      )}
    >
      <div className="flex items-start gap-3">
        <Avatar name={who} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <span className="text-sm font-semibold text-ink-900">
              {who}
            </span>
            <span className="text-[11px] text-ink-400">
              {timeAgo(when)}
            </span>
            {shown?.isReply && (
              <span className="text-[10px] uppercase tracking-wider font-medium text-ink-500 bg-ink-100 px-1.5 py-0.5 rounded">
                reply
              </span>
            )}
            {status === 'resurfaced' && !item.closed && (
              <span className="text-[10px] uppercase tracking-wider font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                new activity
              </span>
            )}
            {item.mentions.length > 1 && (
              <span className="text-[10px] text-ink-500">
                · {item.mentions.length}× tagged
              </span>
            )}
          </div>
          <p className="text-sm text-ink-800 whitespace-pre-wrap mb-3">
            {shown ? renderWithMentions(shown.body) : 'Closed this thread'}
          </p>
          <div className="text-xs text-ink-500 flex items-center gap-2 mb-2">
            <span className="truncate">on</span>
            <Link
              href={`/doc/${item.docPath}`}
              className="font-medium text-accent-ink underline-offset-2 hover:underline truncate"
            >
              {prettyPath(item.docPath)}
            </Link>
          </div>
          <blockquote className="text-[11px] italic text-ink-500 border-l-2 border-thread-unresolved pl-2 line-clamp-2 mb-3">
            {item.quote}
          </blockquote>
          <div className="flex items-center justify-between">
            <Link
              href={`/doc/${item.docPath}#comment-${item.commentId}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:underline"
            >
              Open thread <ArrowRight className="h-3 w-3" />
            </Link>
            {status === 'handled' && !item.assignment && !item.closed && item.myLatestEngagementAt && (
              <span className="text-[10px] text-ink-400 italic">
                You replied {timeAgo(item.myLatestEngagementAt)}
              </span>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function InboxSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-lg border border-ink-200 bg-white p-4">
          <div className="flex gap-3">
            <div className="h-8 w-8 rounded-full bg-ink-100" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-1/3 bg-ink-100 rounded" />
              <div className="h-4 w-full bg-ink-100 rounded" />
              <div className="h-4 w-4/6 bg-ink-100 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/[\s.@]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <div className="h-8 w-8 shrink-0 rounded-full bg-accent/20 text-accent-ink text-xs font-semibold flex items-center justify-center">
      {initials}
    </div>
  );
}

function prettyPath(path: string): string {
  return path.replace(/\.md$/, '').split('/').join(' / ');
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return iso;
  }
}
