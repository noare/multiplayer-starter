# Multiplayer OS app

A site for a team's shared context. It is the second layer of this starter, and the recommended way for a team to work on it together: the repo gives your team plain files that people and agents both work from, and this app gives everyone a place to read them, discuss them and see where things stand, without touching git.

It lives in this `app/` folder and reads the rest of the repo. The rest of the starter also works without it.

By Noa Reikhav. MIT licensed. Take it, bend it, make it yours.

## What it does

| | |
|---|---|
| **Documents** | Every markdown file in your team's repo, in a sidebar, readable and editable in the browser. Each save is a commit with the editor's name on it. Search across all of it. |
| **Discussion that stays** | Highlight a sentence and comment on it, the way you would in Google Docs. @-mention a teammate and it lands in their inbox, or assign them the thread and it stays there until it is done. Everyone in a thread hears about replies, in the app and, if you switch it on, in Slack or by email. Resolving a thread closes it without deleting it: the thread stays in the file, so the next person, or the next agent, gets the reasoning as well as the result. |
| **A daily digest** | Every morning the home page says what mattered yesterday: new documents, real changes to existing ones, and discussions that moved or were settled. It does not matter whether a person edited on the site or an agent edited the file. Formatting and small tweaks are left out. Nobody writes it. |
| **Project status that writes itself** | One page per project. People write and rank the plan. The state of each item is worked out from your tracker and your team's chat, with the evidence linked. If the page is wrong, you fix the source, never the page. |
| **Two more ways to show a document** | A document can have a visual page (an HTML file next to it, served as it is), and the customer data map has its own filterable view. |

Two of these are blueprints from [noareikhav.com/blueprints](https://www.noareikhav.com/blueprints) that need an app to exist: *Discussion as context* and *Status that writes itself*.

**See it running:** [noareikhav.com/multiplayer-demo](https://www.noareikhav.com/multiplayer-demo), a larger fictional company on the same code. The passcode:

```text
multiplayerai
```

## Run it in five minutes

You need Node 20 or newer.

From the root of the repo:

```bash
cd app
npm install
npm run dev
```

Open http://localhost:3000. There is nothing to configure and no sign-in on your own machine.

What you see depends on where the repo is. Before `/setup` has run, the app opens the sample content in `app/sample/` (a fictional four-person company), as that company's head of product. Once `/setup` has filled in the repo, it opens your own files. The terminal says which one it is reading.

### Things to try

You are Dana, head of product at the sample company.

1. **Open your Inbox.** Priya has given you a task. Open it, answer her, and mark it as done.
2. **Give someone else one.** In any document, highlight a sentence, comment, @-mention a teammate and assign it to them.
3. **Rewrite the sentence you commented on.** Save, and the comment is still on it.
4. **Read an argument that was settled.** Open **Product → Decisions → Reminders By Text**, then the **Resolved** tab.
5. **See what an agent sees.** Open the file itself, `app/sample/product/decisions/reminders-by-text.md`, and scroll to the end. The threads are there, in the file.
6. **Write today's digest.** Open http://localhost:3000/api/cron/daily-digest, then the home page. What you just did is in it. (In a brand-new copy of the repo, the first digest also lists every document as new.)
7. **Open Project status**, then the project.

You cannot break anything: it is all files in `app/sample/`. To start over, run `git restore app/sample` from the root of the repo before anything has been saved to git. To see the sample again after `/setup`, run `CONTENT_DIR=sample npm run dev`.

Running locally, a save writes the file and does not commit it; the repo's own save step picks it up like any other change. Deployed, every save is a commit.

## Put it on your team's content

The app holds no content of its own. It reads and writes the repo it sits in. The quickest way is to open the repo in your agent and say "set up the app": the prompt in `plans/app-setup.md` does everything on this page with you. By hand:

**1. Add three things at the root of the repo.** The examples are in `app/sample/`:

| File | What it is |
|---|---|
| `team.yaml` | The roster: one entry per person, with the email they sign in with. It feeds the @-mention picker. The starter ships an empty one. |
| `projects/<name>/plan.md` | One per project you want a status page for. `app/sample/projects/corner-street-rollout/plan.md` shows the format. |
| `daily/` | Nothing to add. The digest writes here. |

**2. Describe your team in `app/team-os.config.ts`.** Name, owner, the email domain allowed in, and `navSections`, which is the list of folders in the sidebar. It ships with the starter's folders.

**3. Say who you are locally**, so your comments carry your name. In `app/.env.local`:

```bash
LOCAL_USER_NAME=Your Name
LOCAL_USER_EMAIL=you@yourcompany.com
```

To point the app somewhere else (the sample again, or another checkout), set `CONTENT_DIR` in the same file.

## Deploy it

These steps use Vercel, which is where I run it. It is a standard Next.js app and runs anywhere Next.js does.

1. **Import your team's repo in Vercel and set Root Directory to `app`.** That means your own private copy of the starter, the one `/setup` hosted on GitHub or GitLab for you. You deploy from your copy and it reads your copy; the public starter is only where the code came from. A private repo owned by a GitHub organization or GitLab group needs a paid Vercel plan (Pro); the free plan refuses it. Vercel builds only when something under `app/` changes, so saving a document does not trigger a deploy.
2. **Give the site access to the repo's files.** On GitHub, create a fine-grained personal access token limited to this one repo, with *Contents: read and write*. In Vercel's environment variables set `GITHUB_REPO` (`owner/name`, this same repo), `GITHUB_TOKEN` and `GIT_BRANCH`. GitLab works too; the names are in `.env.example`.
3. **Put it behind a sign-in.** Set `NEXTAUTH_URL` to the site's address, `NEXTAUTH_SECRET` to a long random string (`openssl rand -base64 32`), and `ALLOWED_EMAIL_DOMAIN` to your company's domain. Then one of:
   - **Google.** In Google Cloud, under *APIs & Services → Credentials*, create an OAuth client of type *Web application*. Add `<your site>/api/auth/callback/google` as an authorized redirect URI. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
   - **Your company's single sign-on** (Okta, Microsoft Entra ID, Auth0, anything that speaks OpenID Connect). Register a web application with the redirect URI `<your site>/api/auth/callback/sso`. Set `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` and `OIDC_NAME`.

   Either way, only people with an email on your domain get in. The app never runs open on a deployment: with no sign-in configured, the sign-in page says so and lets nobody through.
4. **Set `CRON_SECRET`** to another long random string. `vercel.json` schedules the digest daily and the status refresh hourly. That works as it is on a paid plan. On the free plan a schedule can run only once a day and the deploy fails otherwise, so before deploying there, change the second schedule to one time a day inside your working hours (times are UTC). On another host, call the two addresses from any scheduler you have:

   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" https://<your site>/api/cron/daily-digest
   curl -H "Authorization: Bearer $CRON_SECRET" https://<your site>/api/cron/command-center
   ```

## What is optional

Everything in this table can be left out. The app says less, and nothing breaks.

| Connection | With it | Without it |
|---|---|---|
| **Slack** (`SLACK_BOT_TOKEN`) | A mention, an assignment, or a reply in a thread you're in sends a direct message, and so does closing or reopening it. Status pages read the channels a plan lists. | They show in the inbox only. |
| **Email** (`RESEND_API_KEY`, `EMAIL_FROM`) | The same notifications by email, for anyone Slack does not reach, or for everyone if you do not use Slack. | Slack or the inbox only. |
| **Jira** (`JIRA_SITE`, `JIRA_EMAIL`, `JIRA_API_TOKEN`) | Status pages take each item's state from its ticket. | Item states are the ones people set from the menu on the project page. |
| **A model key** (`ANTHROPIC_API_KEY`) | The digest is written as a short narrative, most important change first. Status pages also read what was said in Slack about each item. | The digest is a plain list of what changed and which threads opened or closed. |

A plain word on status. It writes itself when the app can see where the work happens: today that means Jira for tickets and Slack for conversation, with a model key to read the conversation. Without them, the project page still shows the ranked plan, what is late and what is stuck, from states your team sets by hand. If your team uses another tracker, `lib/command-center/jira.ts` is where to start.

### Turn on notifications

Nothing to code. Set up Slack, email or both, then send yourself a test. Slack takes about five minutes if you can install apps in your workspace. Email takes longer only if your domain still has to be verified.

**Slack**

1. Open [api.slack.com/apps](https://api.slack.com/apps), choose *Create New App*, then *From a manifest*. Pick your workspace and paste all of [`slack-app-manifest.yaml`](slack-app-manifest.yaml). It sets the name and permissions.
2. Install the app to your workspace. Some workspaces need an administrator to approve it.
3. Copy the *Bot User OAuth Token* (it starts with `xoxb-`) from *OAuth & Permissions* and set it as `SLACK_BOT_TOKEN`.

People are matched by email. If someone's Slack address differs from the one in `team.yaml`, add their Slack member ID there as `slack:`.

**Email**

1. Create an account at [resend.com](https://resend.com) and verify a domain you send from.
2. Set `RESEND_API_KEY`, and `EMAIL_FROM` to an address on that domain, for example `Multiplayer OS <multiplayer-os@yourcompany.com>`.

Only people in `team.yaml` or on your `ALLOWED_EMAIL_DOMAIN` are emailed, because the message quotes the document.

**Test it, then switch it on for everyone**

1. Put the settings in `app/.env.local`. The names are in `.env.example`. That file is never committed.
2. In `app/`, run `npm run notify:test -- you@yourcompany.com`. It sends you one real message through each connection, and says what to fix if one fails.
3. When it arrives, put the same settings in your host's environment settings and redeploy.

## Make it look like yours

| What | Where |
|---|---|
| Site name, tagline | `brand` in `team-os.config.ts` (every path in this table is inside `app/`) |
| Logo | Put a file in `public/` and set `brand.logo` to its path, for example `/logo.svg` |
| Browser tab icon | `app/icon.svg` |
| Colours | `tailwind.config.ts`. `ink` is the scale of neutrals from paper to text. `accent` is the one accent colour. Change those two and the whole site follows. The underline on the home page title is drawn in `app/globals.css` (`.penline`), with the accent colour written into it. |
| Fonts | `fontFamily` in `tailwind.config.ts`: `sans` is body text, `serif` is headings, `mono` is labels. The fonts are served from `public/fonts`. To change them, edit the list at the top of `scripts/vendor-fonts.mjs` and run `npm run fonts`. |
| Sidebar folders, home page links | `content.navSections` and `content.pinnedPages` in `team-os.config.ts` |
| Pages you do not want | `modules` in `team-os.config.ts` |

## How the discussion is stored

Threads live in one block at the end of each markdown file, inside an HTML comment, so they do not show when the file is rendered anywhere else:

```
<!-- TEAM_OS_COMMENTS
- id: c_pref02
  anchor: { quote: "a contact preference the front desk can set", ... }
  authorName: Priya Nair
  body: "Should the preference be per patient or per appointment? ..."
  thread: [ ... replies ... ]
  resolved: true
  resolvedByName: Dana Whitfield
-->
```

Nothing is kept anywhere else. There is no database. Agents read this block before they build on a document; the rule is in the repo's root `CLAUDE.md`.

### Mentions and assignments

- **Mention** someone with `@` and the thread appears in their inbox. It moves to "Handled" when they reply or react, and comes back if someone adds to it.
- **Assign** a thread to make it one person's task. Mention them, tick "Assign to", and post. In a thread that is already open you can also pick anyone who has written in it, or yourself. It stays at the top of their inbox, even after they reply, until someone marks it done or reassigns it.
- Whoever was assigned last has it. Deleting the message that assigned it hands it back to the person before.
- **Follow** happens by itself. Once you have written in a thread, been mentioned in it or been given it, you hear about every new message, and when it is closed or reopened. Replies to what you wrote show in your inbox until you answer or react; threads someone else closed are listed there for a week.
- With Slack or email connected, each of these sends you one message, never both. You are never notified about your own actions.

In the file, an assignment is `assignee` and `assigneeName` on the message that made it.

### When the text under a comment changes

A thread follows its text. Words typed inside the commented phrase join it, and a rewrite of the phrase keeps the thread on the new words. If the text is deleted, the thread stays, with its original quote, in the "Orphaned" group. It comes back to its place only if that text returns.

This works for edits made in the app. An edit made directly to the file (by an agent or in a code editor) is not followed, so keep the quoted words when you edit that way.

### When two people edit the same document

- An open page checks for changes every 15 seconds. New comments appear by themselves. New text appears if you have nothing unsaved.
- If someone saved while you were typing, your save is merged with theirs.
- If you both changed the same lines, or lines next to each other, nothing is overwritten. The page says there is a conflict and keeps your draft.

This is not live typing: you do not see other people's cursors or letters as they type.

## Working on the code

It is a Next.js 14 app in TypeScript. `app/CLAUDE.md` is the map for a coding agent; `app/AGENTS.md` points Codex at it. Claude Code, Codex and Grok Build all work from those two files.

```bash
npm run dev         # local, no sign-in
npm test            # comments, tasks, digest and notification rules
npm run typecheck
npm run build
```
