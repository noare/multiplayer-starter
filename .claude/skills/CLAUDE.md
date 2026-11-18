# Skills and agents index

Skills are docs. Open `<name>/SKILL.md`, edit it, save. When you add or remove a skill or an agent, update this page.

## Skills

| Skill | Run it when | Reads | Writes |
|---|---|---|---|
| `setup` | First, by everyone: each teammate is interviewed, then answers are merged. Again until the plan is done, and whenever someone joins | Each person's answers, `team/people/`, `plans/setup-plan.md` | `team/people/<name>.md` per person, then the merged plan, root `CLAUDE.md`, `company/`, `team/systems.md`, `product/brand.md`, connections |
| `context-import` | During setup, and whenever a new doc source appears | Uploaded files in `_inbox/`, connected systems | `plans/source-inventory.md`, the imported content, `team/deliverables.md`, `team/how-we-work.md` |
| `client-reply` | Any customer-facing message | `company/voice.md`, `product/features.md`, the customer's folder, `comms/examples/` | A draft. Nothing is sent |
| `call-capture` | After every customer call | Transcript or notes | `customers/<name>/calls/`, the customer's `overview.md` |
| `product-gif` | An email, deck or help article needs to show a flow moving | `product/brand.md`, `product/features.md`, the app's frontend code | A GIF and an MP4 |

## Agents (`.claude/agents/`)

| Agent | Model | Job |
|---|---|---|
| `context-architect` | strong | Designs the repo structure and the migration manifest. Plans only |
| `content-importer` | cheap | Imports one manifest batch: pull, convert to markdown, file, index |
