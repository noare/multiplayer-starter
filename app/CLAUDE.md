# Team OS app: map for agents

A Next.js 14 app (TypeScript, Tailwind) that renders a team's shared-context repo: documents, discussion threads, a daily digest and project status pages. It holds no content of its own and has no database. `README.md` is the guide for people; read it first.

## Where things are

| Path | What |
|---|---|
| `team-os.config.ts` | The team's identity: name, logo, sidebar folders, allowed email domain. Pure data. `lib/config.ts` applies env overrides; import `cfg` from there |
| `lib/git/` | The only way content is read or written. `github.ts` and `gitlab.ts` call the provider; `local.ts` reads a folder on disk when no token is set: `CONTENT_DIR` if given, else the repo this folder sits in once `/setup` has filled it in, else `sample/` |
| `lib/comments.ts` | The discussion block at the end of each markdown file: format, parse, write |
| `lib/auth.ts`, `middleware.ts` | Sign-in (Google or any OIDC provider) and the gate in front of every page |
| `lib/local-mode.ts` | No-sign-in mode for localhost. Never on in a deployment |
| `app/api/cron/` | The two scheduled jobs: daily digest and status refresh |
| `lib/anthropic.ts` | Optional model client and the digest writer, including the no-model version |
| `lib/command-center/` | Project status: plan parser, state, the agent that derives states from Jira and Slack |
| `components/` | The pages' views. `doc-view.tsx` and `comment-sidebar.tsx` are the document and its discussion |
| `sample/` | Fictional content the app runs against after cloning. Every name in it is invented |

## Rules

- Content goes through `@/lib/git` only. Never read the content folder with `fs` directly.
- Every integration is optional. A missing token must degrade a feature, never break a page.
- Nothing in `sample/` or in code comments may name a real company, customer or person.
- Run `npm run typecheck` and `npm run build` before calling a change done.
