/**
 * The model client and the daily digest writer.
 *
 * A model is optional everywhere. With no ANTHROPIC_API_KEY the digest is
 * written as a plain list (`plainDigest` below) and the status agent runs on
 * its deterministic rules only. With a key, the digest gets a written
 * narrative and the status agent also reads Slack.
 */
import Anthropic from '@anthropic-ai/sdk';
import { cfg } from '@/lib/config';

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY ?? '',
});

export function hasAnthropic(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/**
 * One text completion with a cached system prompt. Returns null when no key
 * is configured so callers degrade instead of failing.
 */
export async function complete(args: {
  system: string;
  user: string;
  model?: string;
  maxTokens?: number;
}): Promise<string | null> {
  if (!hasAnthropic()) return null;
  const model = args.model ?? cfg.models.standard;
  const message = await anthropic.messages.create({
    model,
    max_tokens: args.maxTokens ?? 4000,
    system: [{ type: 'text', text: args.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: args.user }],
  });
  const block = message.content[0];
  return block?.type === 'text' ? block.text : '';
}

// ── Daily digest ─────────────────────────────────────────────────────────────

export type DigestInput = {
  isoDate: string;
  changes: DigestChange[];
  threads: DigestThread[];
};

export type DigestChange = {
  docPath: string;
  /** True when the doc was created in the window. */
  isNew?: boolean;
  commitTitles: string[];
  authors: string[];
  /** Aggregated unified diff across all commits in the window for this doc. */
  diff: string;
};

export type DigestThread = {
  docPath: string;
  /** Quoted text the thread is anchored to. */
  quote: string;
  /** Number of messages including the root + replies. */
  messageCount: number;
  /** Author of the root comment. */
  rootAuthor: string;
  /** Whether the thread was resolved during the window. */
  resolved: boolean;
  /** Who resolved it, when it was. */
  resolvedBy?: string;
  /** Id of the root comment, for the link. */
  id?: string;
  /** Everyone who wrote in the thread, root author first. */
  participants?: string[];
  /** Compact "Author: body" lines, root first then replies in order. */
  transcript: string;
};

const DIGEST_SYSTEM = `You write daily digests of activity on a markdown-based team knowledge base called ${cfg.brand.name}. The audience is the team at ${cfg.brand.companyName} that builds ${cfg.brand.productName}: a small product and engineering group that reads this digest first thing in the morning.

You receive a window of activity (last 24h) — file changes (with diffs) and significant comment threads — and produce a tight, narrative digest in markdown.

Tone: direct, executive, no fluff. No filler like "today we saw" or "the team was busy." Lead with what changed and why it matters, not the volume of activity.

Output structure (only include sections that have content):

## What changed
- For each doc with material changes, one bullet describing the substantive change in plain language, followed by a markdown link to the doc.
- **Sort bullets by significance, most significant first.** Do not preserve input order. The first bullet should be the most consequential change of the day.
- Significance ranking (high → low):
  1. New docs / new decisions / scope or strategy shifts / new open questions that block work
  2. Substantive edits to existing docs: changed positions, resolved or reopened design questions, new content sections, cross-doc implications
  3. Comments-only doc activity where the thread itself is the news (covered more fully in Discussions, but still worth a bullet if the doc changed meaningfully)
  4. Minor content tweaks (clarifications, small additions that don't change direction)
  5. Pure formatting / markdown escapes / table alignment / header collapsing / typo fixes — these are housekeeping, NOT material changes
- **Housekeeping rule:** If a doc's only changes are formatting, markdown escapes, table alignment, header collapsing, or test edits, do NOT give it its own bullet. Instead, at the very end of "What changed", add a single bullet: "Housekeeping: formatting/markdown cleanup on <N> docs (<short doc list>)." Link the docs inline.
- Format the link as: [doc title](/doc/<path>). Use the doc's heading or path tail as the title.
- Group multiple commits to the same doc into a single bullet.

## Discussions
- Only include threads with real back-and-forth — at least 2 messages with substantive content. Skip drive-by comments with no reply.
- Each thread: one bullet summarizing the disagreement or decision (not a transcript). Cite the participants by first name. Link to the thread with [#open](/doc/<path>#comment-<id>).
- If a thread was resolved in this window, note the outcome.

Be ruthless about what's "significant." If the day was quiet, say so in one line — don't pad.

Do not include a top-level heading; the consumer will add the date heading.`;

export async function generateDigest(input: DigestInput): Promise<string> {
  // A missing key, a failed call or an empty answer all end the same way: the plain list.
  let text: string | null = null;
  try {
    text = await complete({
      model: cfg.models.light,
      system: DIGEST_SYSTEM,
      user: buildDigestUserContent(input),
      maxTokens: 4000,
    });
  } catch (err) {
    console.error('[digest] the model call failed; writing the plain digest instead:', err);
  }
  return text?.trim() || plainDigest(input);
}

/**
 * The digest with no model: what changed and which discussions moved, as a
 * plain list built from the commits and the comment blocks. Same headings as
 * the written version, so the home page reads either.
 */
export function plainDigest(input: DigestInput): string {
  // "customers/bayview-dental/overview.md" reads better as "Bayview dental: overview".
  const words = (x: string) => x.replace(/\.md$/, '').replace(/[-_]+/g, ' ');
  const title = (p: string) => {
    const parts = p.split('/');
    const leaf = words(parts[parts.length - 1] ?? p);
    const generic = /^(overview|plan|index|notes|readme)$/i.test(leaf) && parts.length > 1;
    const text = generic ? `${words(parts[parts.length - 2])}: ${leaf}` : leaf;
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  // A commit note shared by several documents (a bulk save) says nothing about any one of them.
  const noteCount = new Map<string, number>();
  for (const c of input.changes) for (const t of c.commitTitles) noteCount.set(t, (noteCount.get(t) ?? 0) + 1);
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const lines: string[] = [];
  if (input.changes.length) {
    lines.push('## What changed');
    const sorted = [...input.changes].sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) || b.commitTitles.length - a.commitTitles.length);
    for (const c of sorted) {
      const what = c.isNew ? 'New document' : c.commitTitles.length === 1 ? 'Edited' : `Edited ${c.commitTitles.length} times`;
      const notes = c.commitTitles.filter((t) => !/^(edit|comment)\(/.test(t) && (noteCount.get(t) ?? 0) <= 2).slice(0, 2).map((t) => truncate(t, 90));
      lines.push(`- [${title(c.docPath)}](/doc/${c.docPath}): ${what} by ${list(c.authors)}${notes.length ? `. ${notes.join('; ')}` : ''}`);
    }
    lines.push('');
  }
  if (input.threads.length) {
    lines.push('## Discussions');
    for (const t of input.threads) {
      const who = list((t.participants?.length ? t.participants : [t.rootAuthor]).map((n) => n.split(' ')[0]));
      const link = `[${title(t.docPath)}](/doc/${t.docPath}${t.id ? `#comment-${t.id}` : ''})`;
      const about = `"${truncate(t.quote.replace(/\s+/g, ' ').trim(), 80)}"`;
      lines.push(
        t.resolved
          ? `- Resolved${t.resolvedBy ? ` by ${t.resolvedBy.split(' ')[0]}` : ''} in ${link}: ${about} (${t.messageCount} message${t.messageCount === 1 ? '' : 's'}, ${who})`
          : `- Open in ${link}: ${about} (${t.messageCount} message${t.messageCount === 1 ? '' : 's'}, ${who})`,
      );
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

function buildDigestUserContent(input: DigestInput): string {
  const lines: string[] = [];
  lines.push(`Date: ${input.isoDate}`);
  lines.push('');

  if (input.changes.length === 0) {
    lines.push('No file changes in the window.');
  } else {
    lines.push('## Changes');
    for (const c of input.changes) {
      lines.push('');
      lines.push(`### ${c.docPath}`);
      lines.push(`Commits: ${c.commitTitles.join(' | ')}`);
      lines.push(`Authors: ${c.authors.join(', ')}`);
      lines.push('');
      lines.push('Diff:');
      lines.push('```diff');
      lines.push(truncate(c.diff, 3000));
      lines.push('```');
    }
  }

  lines.push('');
  lines.push('## Threads');
  if (input.threads.length === 0) {
    lines.push('No comment threads with significant back-and-forth.');
  } else {
    for (const t of input.threads) {
      lines.push('');
      lines.push(`### ${t.docPath} — ${t.messageCount} msgs${t.resolved ? ' (resolved)' : ''}`);
      lines.push(`Anchored to: "${truncate(t.quote, 200)}"`);
      lines.push('Transcript:');
      lines.push(t.transcript);
    }
  }

  return lines.join('\n');
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}
