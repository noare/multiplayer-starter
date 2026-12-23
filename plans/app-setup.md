# Set up the app, behind your company's sign-in

A prompt for your coding agent. Open this repo in Claude Code, Codex or Grok and say **"set up the app"**, or paste the block below. You see it running on your own files in the first five minutes. The rest takes about an hour, plus any wait for whoever administers your Google Workspace or single sign-on.

The app is the second layer of this starter, recommended for any team of more than one: a site where the team reads these files, comments on them, hands each other tasks, hears about it in Slack or by email, gets a daily digest and sees where each project stands. Its code is in `app/` in this repo. Look around a running one first: https://www.noareikhav.com/multiplayer-demo (passcode `multiplayerai`).

**Do this after the first steps of `/setup`, not before.** The app shows what is in this repo, so it is worth having once there is something to show. `/setup` offers it once your documents are in; you can also run it any time later.

---

```
Set up the Multiplayer OS app for this repo, behind our company sign-in. Work through
the steps in order. Stop and ask me whenever a step needs a decision, an account
I have to create, or a secret. Never ask me to paste a secret into this chat:
tell me the exact name of the setting and where to enter it myself.

Start each step with one line: where we are, what I will have at the end of it,
and how long it takes. Do everything you can yourself and give me one thing to
do at a time. When something works, let me see it before we move on.

The app's code is in app/ in this repo. Read app/README.md first and follow it
where it is more specific than this prompt.

1. Check we are ready. Read plans/setup-plan.md. If hosting this repo on GitHub
   or GitLab is not done, stop and say so: the app needs it. Check that origin
   is a private repo our company owns, not the public starter it was copied
   from. Everything below is deployed from our copy and reads our copy.

2. Run it here first. In app/, run npm install and npm run dev. Check the line
   it prints saying which folder it is reading: it must be this repo, not the
   sample. Put my name and email in app/.env.local (LOCAL_USER_NAME,
   LOCAL_USER_EMAIL) and tell me the address to open. Have me comment on a
   sentence in one of our own documents, then show me that comment in the file.
   Wait for me to say it looks right.

3. Make it ours. In app/team-os.config.ts set the site name, the owner,
   our email domain, navSections to the folders that exist in this repo, and
   pinnedPages to three or four documents the team opens most.
   Ask me for a logo file and our brand colours, or read them from
   product/brand.md if it is filled in.

4. Prepare this repo. Fill team.yaml from team/people/ (name, role and the
   email each person signs in with; ask me for any email you do not have).
   For each project I want a status page for, create projects/<name>/plan.md
   from the example in app/sample/projects/ and fill it in with me.

5. Choose the sign-in. Ask me one question: do we sign in with Google
   Workspace, or with a company single sign-on (Okta, Microsoft Entra ID,
   Auth0 or another OpenID Connect provider)? Then walk me through creating
   the application in that system's admin console, one screen at a time:
   - Google: Google Cloud console, APIs & Services, Credentials, an OAuth
     client of type Web application, with the redirect address
     <site address>/api/auth/callback/google.
   - Single sign-on: a web application using OpenID Connect, with the
     redirect address <site address>/api/auth/callback/sso.
   If I am not an administrator there, write the request I should send to the
   person who is, with the exact values they need, and record it in
   team/systems.md.

6. Deploy. Ask where we host web apps. If we have no preference, use Vercel.
   On Vercel, check the plan before anything else: the free plan does not
   deploy a private repo owned by a GitHub organization or GitLab group, so
   most teams need Pro. If the repo is on a personal account and the plan is
   free, first change the second schedule in app/vercel.json to once a day,
   or the deploy fails.
   Import this repo at the host with the root directory set to app, and
   give me the list of settings to enter there myself, each with what it is
   and where its value comes from: this repo's name and an access token for it, the
   site address and session secret, the allowed email domain, the sign-in
   client's id and secret, and the schedule secret.
   The access token must be limited to this one repo, with read and write
   on contents only.

7. Prove the gate. Before anyone else gets the address, check three things
   with me and tell me the result of each:
   - opened in a private window, the site shows the sign-in page and nothing else;
   - an account on our domain gets in;
   - an account outside our domain is refused.
   If any of the three fails, stop. Do not share the address.

8. Notifications. Ask one question: should people hear about mentions, tasks
   and replies in Slack, by email, both, or only in the app's inbox? For what
   I choose, walk me through "Turn on notifications" in app/README.md, one
   screen at a time. There is nothing to code. For Slack, print the contents of
   app/slack-app-manifest.yaml for me to paste. I enter the settings myself, in
   app/.env.local and at the host. Then run
   npm run notify:test -- <my email> in app/, ask me whether the message
   arrived, and fix what it reports. Redeploy, so the site has the settings.

9. Other optional connections. Ask whether we want any of these now, and skip
   the ones I decline: Jira (status pages read ticket states), a model key (a
   written digest, and status that reads Slack).

10. Record it. Add the app to team/systems.md (address, where it is hosted,
   who administers the sign-in, which connections are on) and add a line to
   company/decisions.md. Then write the message I send the team: where it is,
   how to sign in, and one document with a question waiting for each of them.
   Help me leave those questions as comments, so everyone's first visit starts
   with something in their inbox.
```

---

## What the agent will need from people

| What | Who usually has it |
|---|---|
| Permission to create an OAuth client or a single sign-on application | Whoever administers Google Workspace or your identity provider |
| A fine-grained access token for this repo | Whoever owns the repo on GitHub or GitLab |
| An account at the host. On Vercel, a Pro plan if the repo belongs to an organization or group | Engineering, or whoever pays for hosting |
| For Slack notifications: permission to install an app in the workspace | Whoever administers Slack |
| For email notifications: a Resend account and a verified sending domain | Whoever manages your domain's DNS |

## What stays true after

- The files in this repo are still the source. The app reads and writes them; it keeps nothing of its own.
- Every edit and comment made on the site arrives here as a commit under that person's name, so agents working in the repo see it the next time they start.
- Discussion threads are stored at the end of each document. Agents read them before building on a document (see the rule in `CLAUDE.md`).
