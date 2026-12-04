import { cfg } from '@/lib/config';
import jsYaml from 'js-yaml';
import { parseDocument, isMap, isSeq } from 'yaml';
import { mutateFile, readFile } from './gitlab';

export type TeamMember = {
  email: string;
  name: string;
  role?: string;
  slack?: string;
};

let cache: { members: TeamMember[]; fetchedAt: number } | null = null;
const TTL_MS = 60_000;

const TEAM_YAML_PATH = cfg.content.rosterFile;

/**
 * Read team.yaml from the repo and cache for 60s.
 * On error, return an empty roster — picker degrades to free-text @.
 */
export async function loadTeam(): Promise<TeamMember[]> {
  if (cache && Date.now() - cache.fetchedAt < TTL_MS) {
    return cache.members;
  }
  try {
    const file = await readFile(TEAM_YAML_PATH);
    if (!file) {
      cache = { members: [], fetchedAt: Date.now() };
      return [];
    }
    const parsed = jsYaml.load(file.content);
    const members = Array.isArray(parsed) ? (parsed as TeamMember[]) : [];
    const cleaned = members
      .filter((m) => m && typeof m.email === 'string' && typeof m.name === 'string')
      .map((m) => ({
        email: m.email.trim().toLowerCase(),
        name: m.name.trim(),
        role: m.role?.trim() || undefined,
        slack: m.slack?.trim() || undefined,
      }));
    cache = { members: cleaned, fetchedAt: Date.now() };
    return cleaned;
  } catch (err) {
    console.error('Failed to load team.yaml:', err);
    return [];
  }
}

export function findMember(team: TeamMember[], email: string): TeamMember | undefined {
  const target = email.trim().toLowerCase();
  return team.find((m) => m.email === target);
}

/**
 * Persist resolved Slack IDs back into team.yaml so we don't have to look them
 * up again. Uses the comment-preserving Document API from `yaml` instead of
 * dumping with js-yaml (which loses the file's header comments).
 *
 * Updates are merged into the file as a single commit. Members not present in
 * the roster are ignored (we don't auto-add). Best-effort — failures are
 * logged but don't propagate.
 */
export async function cacheSlackIds(
  updates: Array<{ email: string; slackId: string }>,
): Promise<void> {
  if (!updates.length) return;
  const byEmail = new Map(updates.map((u) => [u.email.toLowerCase(), u.slackId]));

  try {
    await mutateFile({
      path: TEAM_YAML_PATH,
      actorEmail: cfg.bot.email,
      actorName: cfg.bot.name,
      message: `team.yaml: cache Slack IDs (${updates.map((u) => u.email).join(', ')})`,
      transform: (current) => {
        const doc = parseDocument(current);
        const root = doc.contents;
        if (!isSeq(root)) return current;

        let changed = false;
        for (const node of root.items) {
          if (!isMap(node)) continue;
          const emailRaw = node.get('email') as unknown;
          const email = typeof emailRaw === 'string' ? emailRaw.toLowerCase() : '';
          if (!email) continue;
          const slackUpdate = byEmail.get(email);
          if (!slackUpdate) continue;
          const existingRaw = node.get('slack') as unknown;
          if (typeof existingRaw === 'string' && existingRaw.trim()) continue;
          (node as unknown as { set: (k: string, v: string) => void }).set('slack', slackUpdate);
          changed = true;
        }
        if (!changed) return current;
        // Invalidate the in-memory cache so the next loadTeam picks up changes
        cache = null;
        return doc.toString();
      },
    });
  } catch (err) {
    console.error('Failed to cache Slack IDs to team.yaml:', err);
  }
}
