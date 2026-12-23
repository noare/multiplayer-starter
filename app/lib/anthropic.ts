/**
 * The model client and the daily digest writer.
 *
 * A model is optional everywhere. With no ANTHROPIC_API_KEY the digest is
 * written as a plain list (`plainDigest` in lib/digest-activity.ts) and the status agent runs on
 * its deterministic rules only. With a key, the digest gets a written
 * narrative and the status agent also reads Slack.
 */
import Anthropic from '@anthropic-ai/sdk';
import { cfg } from '@/lib/config';
import { plainDigest, ranked, type DigestChange, type DigestThread } from '@/lib/digest-activity';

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

const DIGEST_SYSTEM = `You write daily digests of activity on a markdown-based team knowledge base called ${cfg.brand.name}. The audience is the team at ${cfg.brand.companyName} that builds ${cfg.brand.productName}: a small product and engineering group that reads this digest first thing in the morning.

You receive what happened since the last digest — documents that changed, with the lines removed and added, and comment threads that moved — and produce a tight, narrative digest in markdown.

Tone: direct, executive, no fluff. No filler like "today we saw" or "the team was busy." Lead with what changed and why it matters, not the volume of activity.

Output structure (only include sections that have content):

## What changed
- For each doc with material changes, one bullet describing the substantive change in plain language, followed by a markdown link to the doc.
- **Sort bullets by significance, most significant first.** Do not preserve input order. The first bullet should be the most consequential change of the day.
- Significance ranking (high → low):
  1. New docs / new decisions / scope or strategy shifts / new open questions that block work
  2. Substantive edits to existing docs: changed positions, resolved or reopened design questions, new content sections, cross-doc implications
- **Leave out housekeeping entirely.** No bullet, no count, no mention: formatting, table alignment, typo fixes, wording tweaks, reordered sections, updated indexes, test edits, admin upkeep. The input is already filtered, but judge each change yourself: if a reader would not act or think differently because of it, drop it.
- It does not matter whether a person edited in the app or an agent edited the file. Report what changed, not how.
- Format the link as: [doc title](/doc/<path>). Use the doc's heading or path tail as the title.
- Group multiple commits to the same doc into a single bullet.

## Discussions
- Include threads with substance: a disagreement, a decision, an answer that changes something, or a task handed to someone. Skip small talk and drive-by remarks.
- Each thread: one bullet summarizing the disagreement or decision (not a transcript). Cite the participants by first name. Link to the thread with [#open](/doc/<path>#comment-<id>).
- When a thread was resolved, lead with what was settled. That is often the most useful line of the day. When one was reopened, say what reopened it.
- If a thread is assigned, name who has it.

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

function buildDigestUserContent(input: DigestInput): string {
  const { changes, threads } = ranked(input);
  const lines: string[] = [`Date: ${input.isoDate}`, '', '## Changes'];
  if (changes.length === 0) lines.push('No significant document changes.');
  for (const c of changes.slice(0, 40)) {
    lines.push('', `### ${c.docPath} (${c.kind})`);
    const titles = c.commitTitles.filter(Boolean);
    if (titles.length) lines.push(`Commits: ${titles.join(' | ')}`);
    lines.push(`Authors: ${c.authors.join(', ')}`);
    if (c.highlights.length) lines.push(`Notable: ${c.highlights.join('; ')}`);
    lines.push('```diff', truncate(c.diff, 3000), '```');
  }
  if (changes.length > 40) lines.push('', `${changes.length - 40} more documents changed.`);

  lines.push('', '## Threads');
  if (threads.length === 0) lines.push('No discussions moved.');
  for (const t of threads.slice(0, 30)) {
    lines.push('', `### ${t.docPath}#comment-${t.id} (${t.state}, ${t.messageCount} messages, ${t.newMessages} new)`);
    lines.push(`Anchored to: "${truncate(t.quote, 200)}"`);
    if (t.assignee) lines.push(`Assigned to: ${t.assignee}`);
    if (t.resolvedBy) lines.push(`Closed by: ${t.resolvedBy}`);
    lines.push('Transcript:', truncate(t.transcript, 4000));
  }
  return lines.join('\n');
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}
