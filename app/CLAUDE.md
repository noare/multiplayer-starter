# Multiplayer OS app: map for agents

A Next.js 14 app (TypeScript, Tailwind) that renders a team's shared-context repo: documents, discussion threads, a daily digest and project status pages. It holds no content of its own and has no database. `README.md` is the guide for people; read it first.

## Where things are

| Path | What |
|---|---|
| `team-os.config.ts` | The team's identity: name, logo, sidebar folders, allowed email domain. Pure data. `lib/config.ts` applies env overrides; import `cfg` from there |
| `lib/git/` | The only way content is read or written. `github.ts` and `gitlab.ts` call the provider; `local.ts` reads a folder on disk when no token is set: `CONTENT_DIR` if given, else the repo this folder sits in once `/setup` has filled it in, else `sample/` |
| `lib/comments.ts` | The discussion block at the end of each markdown file: format, parse, write, and how a thread stays on its text (`migrateAnchors`) |
| `lib/assignment.ts`, `lib/inbox.ts` | Who a thread is for: mentions, the current assignee, who hears about what (`noticesFor`), and what counts as needing attention. The inbox page, its badge, the API and Slack all use these |
| `lib/anchor-map.ts` | Pure functions under that: follow a range through an edit, three-way merge of two edits |
| `app/api/edit/` | Saving. Merges a save that arrives after someone else's; refuses only when both changed the same or adjacent lines |
| `lib/auth.ts`, `middleware.ts` | Sign-in (Google or any OIDC provider) and the gate in front of every page |
| `lib/local-mode.ts` | No-sign-in mode for localhost. Never on in a deployment |
| `lib/notify.ts` | Sends a thread's notices: Slack first (`lib/slack.ts`), then email (`lib/email.ts`), then the shared channel. Wording in `lib/notice.ts`. Swap the email service in `sendEmail` |
| `app/api/cron/` | The two scheduled jobs: daily digest and status refresh |
| `lib/digest-activity.ts`, `lib/digest-collect.ts` | What the daily digest reports. The first decides, from two versions of a document, whether the change is news and which threads moved, and writes the no-model version. The second reads the repo since the last digest |
| `lib/anthropic.ts` | Optional model client and the digest prompt |
| `lib/command-center/` | Project status: plan parser, state, the agent that derives states from Jira and Slack |
| `components/` | The pages' views. `doc-view.tsx` and `comment-sidebar.tsx` are the document and its discussion |
| `sample/` | Fictional content the app runs against after cloning. Every name in it is invented |

## Rules

- Content goes through `@/lib/git` only. Never read the content folder with `fs` directly.
- Every integration is optional. A missing token must degrade a feature, never break a page.
- Nothing in `sample/` or in code comments may name a real company, customer or person.
- A document is written only through `commitFile` with the version it was read at, or `mutateFile`. That check is what puts concurrent writes in order; a write without it can erase someone's work.
- An assignment is a field on the message that made it, never on the thread. Read it with `currentAssignment`.
- After changing anchoring, saving, mentions or assignment, run `npm test`.
- Run `npm run typecheck` and `npm run build` before calling a change done.
