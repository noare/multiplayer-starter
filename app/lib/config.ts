/**
 * lib/config.ts — the app's view of team-os.config.ts with env overrides applied.
 *
 * Import `cfg` everywhere instead of the raw config file. Secrets stay in env;
 * identity stays in the config file; the few values that are both (a site URL,
 * a tracker host, a model name) can be overridden by env so a deploy can differ
 * from the committed default without a commit.
 *
 * Pure and client-safe: no node imports. On the client `process.env.X` is
 * undefined for non-NEXT_PUBLIC names, so the committed value wins there.
 */
import base, { type TeamOsConfig } from '@/team-os.config';

function env(name: string): string | undefined {
  const v = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  return v && v.trim() ? v.trim() : undefined;
}

function withEnv(c: TeamOsConfig): TeamOsConfig {
  return {
    ...c,
    brand: {
      ...c.brand,
      siteUrl: (c.brand.siteUrl ?? env('NEXTAUTH_URL') ?? 'http://localhost:3000').replace(/\/$/, ''),
    },
    team: {
      ...c.team,
      allowedDomain: (env('ALLOWED_EMAIL_DOMAIN') ?? env('GOOGLE_ALLOWED_DOMAIN') ?? c.team.allowedDomain).toLowerCase(),
    },
    git: {
      ...c.git,
      provider: (env('GIT_PROVIDER') as TeamOsConfig['git']['provider'] | undefined) ?? c.git.provider,
      branch: env('GIT_BRANCH') ?? c.git.branch,
    },
    tracker: {
      ...c.tracker,
      site: (env('JIRA_SITE') ?? c.tracker.site).replace(/\/$/, ''),
    },
    slack: {
      ...c.slack,
      workspaceDomain: env('SLACK_WORKSPACE_DOMAIN') ?? c.slack.workspaceDomain,
    },
    models: {
      light: env('TEAM_OS_MODEL_LIGHT') ?? c.models.light,
      standard: env('TEAM_OS_MODEL_STANDARD') ?? c.models.standard,
    },
  };
}

/** The effective config. Read it, never mutate it. */
export const cfg: TeamOsConfig = withEnv(base);

// ---------------------------------------------------------------------------
// Small derived helpers used across the app
// ---------------------------------------------------------------------------

/** Matches one ticket key of the configured tracker, e.g. /^ENG-\d+$/i. */
export function ticketKeyRegex(flags = 'i'): RegExp {
  return new RegExp(`^${cfg.tracker.keyPrefix}-\\d+$`, flags);
}

/** Matches a ticket key anywhere in free text, e.g. /\bENG-\d+\b/gi. */
export function ticketKeyInText(flags = 'gi'): RegExp {
  return new RegExp(`\\b${cfg.tracker.keyPrefix}-\\d+\\b`, flags);
}

/** Browse URL for a ticket key. */
export function ticketUrl(key: string): string {
  return `${cfg.tracker.site}/browse/${key.toUpperCase()}`;
}

/** Absolute URL for a site path. */
export function siteUrl(path = ''): string {
  return `${cfg.brand.siteUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

/** localStorage key with the configured prefix. */
export function storageKey(name: string): string {
  return `${cfg.brand.storagePrefix}:${name}`;
}

/** First configured timezone, used wherever one display timezone is needed. */
export function primaryTimezone(): string {
  return cfg.commandCenter.window.timezones[0] ?? 'UTC';
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The agent's working window in words, from `commandCenter.window`: "07:00 to 20:00 New York time, Monday to Friday". */
export function workingWindowLabel(): string {
  const { timezones, days, hours } = cfg.commandCenter.window;
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const places = (timezones.length ? timezones : ['UTC']).map((tz) => tz.split('/').pop()!.replace(/_/g, ' '));
  const sorted = [...days].sort((a, b) => a - b);
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  const dayText =
    sorted.length === 0 ? '' : sorted.length > 1 && contiguous ? `${DAY_NAMES[sorted[0]]} to ${DAY_NAMES[sorted[sorted.length - 1]]}` : sorted.map((d) => DAY_NAMES[d]).join(', ');
  return `${hh(hours.start)} to ${hh(hours.end)} ${places.join(' and ')} time${dayText ? `, ${dayText}` : ''}`;
}

/** True when an email belongs to the team. */
export function isInternalEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const domain = email.split('@')[1]?.toLowerCase();
  return !!domain && cfg.team.internalDomains.map((d) => d.toLowerCase()).includes(domain);
}
