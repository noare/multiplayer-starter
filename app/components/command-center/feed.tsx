import type { Change } from '@/lib/command-center/types';
import { Chip, fmtWhen } from './ui';

type Row = Change & { project?: string; projectName?: string };

const TONE: Record<Change['source'], 'jira' | 'slack' | 'email' | 'repo' | 'manual'> = { jira: 'jira', slack: 'slack', email: 'email', repo: 'repo', manual: 'manual' };

export function ChangeFeed({ changes, showProject, limit = 10 }: { changes: Row[]; showProject?: boolean; limit?: number }) {
  const shown = changes.slice(0, limit);
  if (shown.length === 0) return <div className="px-4 py-3 text-sm text-ink-500">No changes recorded in this window.</div>;
  return (
    <div className="divide-y divide-ink-100">
      {shown.map((c, i) => (
        <div key={i} className="grid grid-cols-[64px_1fr] gap-3 px-4 py-2 text-[13px] md:grid-cols-[64px_110px_1fr]">
          <span className="font-mono text-[10.5px] text-ink-400 pt-0.5">{fmtWhen(c.when)}</span>
          <span className="hidden md:block">
            <span className="inline-block rounded bg-ink-100 px-1.5 py-px text-[10.5px] font-medium text-ink-600">{showProject ? c.projectName : c.ref ?? c.source}</span>
          </span>
          <span className="text-ink-800">
            {c.from && c.to && (
              <span className="mr-1.5 inline-flex items-center gap-1 text-[11px]">
                <span className="rounded-full bg-ink-100 px-1.5 py-px text-ink-600">{c.from}</span>
                <span className="text-ink-400">→</span>
                <span className="rounded-full bg-ink-100 px-1.5 py-px text-ink-700">{c.to}</span>
              </span>
            )}
            {showProject && c.ref && <span className="mr-1 font-mono text-[10.5px] text-ink-400">{c.ref}</span>}
            {c.url ? (
              <a href={c.url} target="_blank" rel="noreferrer" className="hover:underline">
                {c.text}
              </a>
            ) : (
              c.text
            )}{' '}
            <Chip tone={TONE[c.source]}>{c.source}</Chip>
          </span>
        </div>
      ))}
      {changes.length > limit && <div className="px-4 py-2 text-xs text-ink-500">{changes.length - limit} more in the full feed</div>}
    </div>
  );
}
