import { cfg } from '@/lib/config';
import { cached } from './cache';
import { listTree, readFile } from './gitlab';

export type DigestSummary = {
  date: string;
  path: string;
  /** Number of top-level bullets under "## What changed" in the digest body. */
  weight: number;
  /** True when the digest body explicitly says it was a quiet day. */
  isQuiet: boolean;
};

const INDEX_TTL_MS = 30 * 60 * 1000; // 30 minutes

function isQuietDigest(content: string): boolean {
  return /Quiet day\.|No material doc changes/i.test(content);
}

function countBullets(content: string): number {
  const lines = content.split('\n');
  let inWhatChanged = false;
  let count = 0;
  for (const line of lines) {
    if (/^##\s+What changed/i.test(line)) {
      inWhatChanged = true;
      continue;
    }
    if (inWhatChanged && /^##\s+/.test(line)) {
      break;
    }
    if (inWhatChanged && /^[-*]\s+/.test(line)) {
      count++;
    }
  }
  if (count === 0 && !inWhatChanged) {
    for (const line of lines) {
      if (/^[-*]\s+/.test(line)) count++;
    }
  }
  return count;
}

/**
 * Load + summarize the last `windowDays` daily digests (most recent first).
 * Result is cached at the module level for ~30 min — digests don't change
 * once the cron has written them, so this is safe.
 */
export async function getDigestIndex(windowDays = 60): Promise<DigestSummary[]> {
  return cached(`digest-index:v1:${windowDays}`, INDEX_TTL_MS, async () => {
    const tree = await listTree();
    const paths = tree
      .filter((e) => e.type === 'blob' && e.path.startsWith(`${cfg.content.dailyDir}/`) && /^\d{4}-\d{2}-\d{2}\.md$/.test(e.name))
      .map((e) => {
        const m = e.path.match(/(\d{4}-\d{2}-\d{2})/)!;
        return { path: e.path, date: m[1] };
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, windowDays);

    const results = await Promise.all(
      paths.map(async (p): Promise<DigestSummary | null> => {
        const file = await readFile(p.path);
        if (!file) return null;
        const quiet = isQuietDigest(file.content);
        const weight = quiet ? 0 : countBullets(file.content);
        return { date: p.date, path: p.path, weight, isQuiet: quiet };
      }),
    );

    return results.filter((r): r is DigestSummary => r !== null);
  });
}
