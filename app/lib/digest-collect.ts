import { cfg } from '@/lib/config';
import {
  commitBefore,
  getCommitDiff,
  listCommitsAfter,
  listCommitsSince,
  readFile,
  readFileAt,
  type Commit,
} from '@/lib/git';
import { docChange, fingerprint, threadsMoved, type DigestChange, type DigestThread } from '@/lib/digest-activity';

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back to look for the previous digest before settling for one day. */
const LOOKBACK_DAYS = 10;
/** Enough for any normal day; keeps the job inside its time limit after a bulk import. */
const MAX_DOCS = 200;
const CONCURRENCY = 6;

const DIGEST_TITLE = /^daily digest: (\d{4}-\d{2}-\d{2})/;
/** Writes the app makes on its own. */
const AUTOMATIC = /^(team\.yaml: cache Slack IDs|(command-center|daily digest|snapshot scaffold|auto-tag|api-usage)[(:])/;
const INFRA_DIRS = new Set([...cfg.content.excludedDirs, cfg.content.dailyDir]);

function isDocument(path: string): boolean {
  if (!path.endsWith('.md')) return false;
  if (/(^|\/)(CLAUDE|AGENTS|README)\.md$/.test(path)) return false; // folder indexes are upkeep, not news
  const parts = path.split('/');
  return !INFRA_DIRS.has(parts[0]) && !parts.some((s) => s === 'node_modules' || s.startsWith('.'));
}

async function inBatches<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += CONCURRENCY) out.push(...(await Promise.all(items.slice(i, i + CONCURRENCY).map(run))));
  return out;
}

/**
 * Where the previous digest left off: its own commit, else the last commit
 * from more than a day ago. Counting from a commit rather than a time means
 * work committed yesterday but pushed today is still reported, and a day the
 * job did not run is not lost.
 */
async function startingPoint(now: Date): Promise<string | null> {
  const today = now.toISOString().slice(0, 10);
  const recent = await listCommitsSince(new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS).toISOString());
  const last = recent.find((c) => (c.title.match(DIGEST_TITLE)?.[1] ?? today) < today);
  return last?.id ?? (await commitBefore(new Date(now.getTime() - DAY_MS).toISOString()));
}

export async function collectActivity(now: Date): Promise<{ changes: DigestChange[]; threads: DigestThread[] }> {
  const base = await startingPoint(now);
  const commits = base ? await listCommitsAfter(base) : await listCommitsSince(new Date(0).toISOString());
  const relevant = commits.filter((c) => c.author_email !== cfg.bot.email && !AUTOMATIC.test(c.title));

  const touched = new Map<string, { commits: Commit[]; from?: string }>();
  const diffs = await inBatches(relevant, (c) => getCommitDiff(c.id));
  relevant.forEach((commit, i) => {
    for (const d of diffs[i]) {
      for (const path of new Set([d.old_path, d.new_path])) {
        if (!path || !isDocument(path)) continue;
        const entry = touched.get(path) ?? { commits: [] };
        entry.commits.push(commit);
        if (d.renamed_file && path === d.new_path) entry.from = d.old_path;
        touched.set(path, entry);
      }
    }
  });

  const docs = await inBatches([...touched].slice(0, MAX_DOCS), async ([path, entry]) => {
    const [after, same] = await Promise.all([readFile(path), base ? readFileAt(path, base) : null]);
    const before = same ?? (base && entry.from ? await readFileAt(entry.from, base) : null);
    return { path, commits: entry.commits, before, after: after?.content ?? null };
  });

  // A file that went away and came back under another name is a move, not a removal and a new document.
  const gone = new Set(docs.filter((d) => d.before !== null && d.after === null).map((d) => fingerprint(d.before!)));
  const arrived = new Set(docs.filter((d) => d.after !== null).map((d) => fingerprint(d.after!)));
  const movedFrom = new Set([...touched.values()].map((e) => e.from).filter(Boolean));

  const changes: DigestChange[] = [];
  const threads: DigestThread[] = [];
  for (const { path, commits: own, before, after } of docs) {
    threads.push(...threadsMoved(path, before, after));
    if (after === null && before !== null && (movedFrom.has(path) || arrived.has(fingerprint(before)))) continue;
    if (before === null && after !== null && gone.has(fingerprint(after))) continue;
    const change = docChange(before, after);
    if (!change) continue;
    // Someone who only commented did not change the document.
    const edits = own.filter((c) => !c.title.startsWith('comment('));
    changes.push({
      ...change,
      docPath: path,
      commitTitles: Array.from(new Set(edits.map((c) => c.title))),
      authors: Array.from(new Set(edits.map((c) => c.author_name))),
    });
  }
  return { changes, threads };
}
