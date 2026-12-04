/**
 * The working window for the Command Center agent.
 *
 * Read from `commandCenter.window` in team-os.config.ts: the agent is inside the window when,
 * in ANY configured timezone, the local time is on a configured day and the local hour is within
 * [hours.start, hours.end). A team spread across two zones lists both and the window becomes
 * their union. Zones are read by IANA name, so daylight-saving changes need no code change.
 */

import { cfg } from '@/lib/config';

function partsIn(tz: string, now: Date): { hour: number; weekday: number } {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false, weekday: 'short' });
  const parts = fmt.formatToParts(now);
  const hourRaw = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const hour = Number(hourRaw) % 24;
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
  return { hour, weekday };
}

function zones(): string[] {
  const tz = cfg.commandCenter.window.timezones;
  return tz.length ? tz : ['UTC'];
}

/**
 * When the hourly run also reads Slack and asks the model: once per configured
 * `modelPassHours` hour, in any configured timezone. Every other hour refreshes
 * Jira only, which costs nothing. The cron fires once an hour, so an hour that
 * matches is one pass; two zones that share a wall-clock hour still yield one.
 */
export function modelPassDue(now: Date = new Date()): boolean {
  const hours = cfg.commandCenter.window.modelPassHours;
  return zones().some((tz) => hours.includes(partsIn(tz, now).hour));
}

export function inWorkingWindow(now: Date = new Date()): { open: boolean; reason: string } {
  const { days, hours } = cfg.commandCenter.window;
  const local = zones().map((tz) => ({ tz, ...partsIn(tz, now) }));
  const clock = local.map((l) => `${l.tz.split('/').pop()?.replace(/_/g, ' ') ?? l.tz} ${l.hour}:00`).join(', ');
  const open = local.some((l) => days.includes(l.weekday) && l.hour >= hours.start && l.hour < hours.end);
  if (open) return { open, reason: clock };
  const anyWorkday = local.some((l) => days.includes(l.weekday));
  return { open, reason: anyWorkday ? `quiet hour (${clock})` : `off day (${clock})` };
}
