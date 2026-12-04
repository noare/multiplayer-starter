/**
 * Command Center cron. Fires hourly (vercel.json) and works only inside the
 * working window (`commandCenter.window` in team-os.config.ts). Every run reads
 * Jira for every project under the command-center folder. At the configured
 * model-pass hours (lib/command-center/window.ts modelPassDue) it also reads
 * Slack and asks the model for the fuzzy part. Commits <slug>/state.json as the
 * bot (`bot` in team-os.config.ts).
 *
 * Runs with no sources configured exit without writing, so a hand-built bootstrap
 * state survives until the tokens exist.
 *
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<deploy>/api/cron/command-center
 *   ?force=1 skips the window check and runs a model pass; ?model=1 runs a model
 *   pass inside the window; ?project=<slug> runs one project.
 */

import { NextResponse } from 'next/server';
import { commitFile, readFile } from '@/lib/gitlab';
import { inWorkingWindow, modelPassDue } from '@/lib/command-center/window';
import { listProjectSlugs, loadPlan } from '@/lib/command-center/plan';
import { loadState, statePath } from '@/lib/command-center/state';
import { runProject } from '@/lib/command-center/agent';
import { jiraConfigured } from '@/lib/command-center/jira';
import { slackReadConfigured } from '@/lib/command-center/slack';
import { cfg } from '@/lib/config';
import { LOCAL_MODE, isLocalRequest } from '@/lib/local-mode';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const AUTHOR_EMAIL = cfg.bot.email;
const AUTHOR_NAME = cfg.bot.name;

export async function GET(req: Request) {
  // Local mode: no secret needed, for requests addressed to this machine (the Sync now button).
  const local = LOCAL_MODE && isLocalRequest(req);
  const auth = req.headers.get('authorization') ?? '';
  if (!local && (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(req.url);
  const force = local || url.searchParams.get('force') === '1';
  const only = url.searchParams.get('project');

  const window = inWorkingWindow();
  if (!window.open && !force) return NextResponse.json({ skipped: 'outside window', reason: window.reason });

  const jira = jiraConfigured();
  const slack = slackReadConfigured();
  if (!jira && !slack) return NextResponse.json({ skipped: 'no sources configured', hint: 'set JIRA_SITE/JIRA_EMAIL/JIRA_API_TOKEN and/or SLACK_BOT_TOKEN with read scopes' });

  const model = force || url.searchParams.get('model') === '1' || modelPassDue();
  const slugs = (await listProjectSlugs()).filter((s) => !only || s === only);
  const results: Record<string, string> = {};
  for (const slug of slugs) {
    try {
      const plan = await loadPlan(slug);
      if (!plan) {
        results[slug] = 'no plan';
        continue;
      }
      const prev = await loadState(slug);
      const { state, summary } = await runProject(plan, prev, { jira, slack, model });
      const path = statePath(slug);
      const existing = await readFile(path);
      await commitFile({
        path,
        content: JSON.stringify(state, null, 2) + '\n',
        message: `command-center: ${slug} state (${summary})`,
        actorEmail: AUTHOR_EMAIL,
        actorName: AUTHOR_NAME,
        lastCommitId: existing?.lastCommitId,
        action: existing ? 'update' : 'create',
      });
      results[slug] = summary;
    } catch (err) {
      results[slug] = `error: ${(err as Error).message}`;
    }
  }
  return NextResponse.json({ ok: true, window: window.reason, modelPass: model, sources: { jira, slack }, results });
}
