---
name: product-gif
description: Make a short looping GIF of one flow in the product, or a longer 1080p product video with title cards and several flows, for an email, a deck, a landing page, social or a help article. The UI is rebuilt in HTML from the real frontend code and brand tokens, the clicks and typing are scripted, and frames are captured in headless Chrome. Not a screen recording, so it needs no demo account and no real data. Use for "make a GIF of X", "animate this flow", "make a product video", "feature video for the launch", "show the feature in the email".
---

# Product GIF

A 15 to 30 second loop showing one flow: the clicks, the typing, the result, inside a browser window frame with a caption per step.

Worked example: `example/scenes.js` (a made-up request form). Build it once to see the pipeline work:

```sh
mkdir -p .gif-work/example && cp .claude/skills/product-gif/template/* .claude/skills/product-gif/example/scenes.js .gif-work/example/
node .claude/skills/product-gif/scripts/build.mjs .gif-work/example --mp4
```

## 0. First GIF, no setup (fast start)

Use this when `product/brand.md` still has `{{placeholders}}`, or the user says "quick", "first one", "just show me". The aim is a real GIF of their product in about ten minutes. Do not start `/setup`; do not ask anything you can read.

1. **Preflight.** Run `node .claude/skills/product-gif/scripts/check.mjs`. If something is missing, give the one install command it prints and wait.
2. **Find the app.** List the parent folder (`ls ..`) for sibling repos and pick the one that holds a web frontend (a `package.json` with a UI framework); symlinked folders count. If there are several candidates or none, ask for the path: one question. Add it to `permissions.additionalDirectories` in `.claude/settings.json` (create the file if needed) as a relative path (`../<repo>`) so later sessions can read it.
3. **Read just enough** (under a minute, not a tour): the theme or token file (Tailwind config, CSS variables, a theme module), the app shell or layout, the nav, the logo, and the route list. Then stop. For the chosen flow, search its components for strings and class names instead of reading them top to bottom. Fill `product/brand.md` only after the render has started.
4. **Offer three flows.** From the routes and components, propose three short flows a customer would recognise, each as one line. If the user already named a flow, skip this. One question: which one?
5. **Storyboard in the same message as the build.** Three or four captions, invented data. State it in three lines and start building; do not wait for approval on the first one. Skip the `product/features.md` check from section 1 and say in the hand-over that nobody has confirmed the flow is live. Keep a quick flow on one or two screens.
6. **Build, render, check once** (sections 3 to 5 below). To check, tile four frames into one image and look at it once; re-render only if something is actually broken, not to polish. Then open the GIF for the user (`open <path>` on macOS).
7. **Hand over in four lines:** where the file is, what is exact, what is approximated, and what would make the next one better (the real web font, a correction to any status you guessed, their answer on pace and length). Write their reaction into `product/brand.md` under "Our GIFs and videos".

Afterwards, mention once that `/setup` exists for the rest. Nothing else.

## 1. Agree the storyboard before building
Write three to five numbered steps. Each step is one on-screen caption, worded the way the email or page that carries the GIF words it. Then fix:
- **The flow.** Every step must be live. Check `product/features.md`; the code can hold UI that has not shipped.
- **The data.** Invented names, addresses and amounts. Nothing from a real customer. The test: nobody watching should think "that is my account".
- **The payoff.** The last frame is the result the viewer cares about. Hold it longest.

Show the storyboard to the person asking and wait for a yes.

## 2. Get the real UI
Read `product/brand.md` for tokens, logo and where the frontend code lives. For each screen in the storyboard, read the real components and note exact values: colors, spacing, radii, font sizes, icon names, and every UI string verbatim. If the code is not on this machine, ask for screenshots of each screen and match them.

## 3. Build
Copy `template/*` into a new folder under `.gif-work/` (not committed) and write `scenes.js` there. It has two parts:

- `render(state)` returns the HTML of the app for one state object. Put the app's CSS in a `<style>` block inside it or in `app.css` next to it. Every frame is rendered from scratch from its state, so never rely on what the previous frame left behind.
- The storyboard, written with the helpers from `stage.js`:

| Helper | What it does |
|---|---|
| `caption(text)` | Sets the step caption |
| `hold(ms, { url: "..." })` | Any patch may set `url` to change the address bar when the flow moves to another page |
| `hold(ms, patch)` | Applies `patch` to the state and shows it for `ms` |
| `move(selector)` | Glides the cursor to the element |
| `click(selector, patch)` | Click ring on the element, then applies `patch` |
| `type(selector, field, text)` | Clicks into the element and types `text` into `state[field]` |

Pacing: hold 700 to 1300 ms on each change the viewer has to read, 2 to 2.5 s on the payoff. Aim for 12 to 30 seconds, roughly 90 to 250 frames.

Fonts: if `product/brand.md` names a web font, load it in the `<style>` block of `render()` with `@font-face` or an `@import`, and say in the hand-over if a fallback was used instead. The app area is 1200 by 740; the caption sits below the window and never covers the UI.

## 4. Render

```sh
node .claude/skills/product-gif/scripts/build.mjs <scratch-folder> --mp4 --width 1040
```

Writes `out.gif` (and `out.mp4`) into the scratch folder. Needs Node 22+, Google Chrome and ffmpeg. Set `CHROME_PATH` if Chrome is somewhere unusual.

## 5. Check before handing over
Open three or four frames from `<scratch-folder>/frames/` and look at them:
- The cursor is not stuck in the top-left corner (that means a selector was not found in that frame).
- No button or badge text wraps.
- Colors match the product.
- Nothing from a real customer is visible.

Then say plainly what is exact and what is approximated, and where the files are. If it goes to customers, a person reviews it first.

## Product video

Use when the ask is a "product video", "feature video", "launch video" or anything longer than a loop. Same pipeline, different shape: 30 to 75 seconds, 1920x1080, a title card, two to four short flows, an end card.

1. **Write the script first, as the captions.** One line per beat, in the words of `company/voice.md` if it exists. Read it aloud: at a normal pace the captions are the voice-over script. Show the script to the user and get a yes before building; a video is too long to redo on a guess.
2. **Structure:**
   - `Stage.card("<the promise in six words>", "<product or feature name>", 2200)` to open.
   - Each flow as in a GIF, with captions. Between flows, a short `Stage.card("<next thing>", "", 1400)`.
   - `Stage.card("<what to do next>", "<url>", 2600)` to close.
   - Set `logo: "logo.svg"` in `Stage.setup({...})` and copy the logo next to `scenes.js` to show it on cards. Card colors come from `--card-bg` and `--card-fg`; set them to the brand colors in a `<style>` block.
3. **Pace it slower than a GIF.** Hold 1.5 to 2.5 s on every state a viewer must read; nobody can pause a video in a feed.
4. **Render:**

```sh
node .claude/skills/product-gif/scripts/build.mjs <folder> --video
```

   Writes `out-video.mp4` (1920x1080, 30 fps, silent). Run without `--video` if a GIF of the same storyboard is also wanted.
5. **Hand over** the MP4 plus the script as a text file, so a voice-over or music can be added in any editor (CapCut, Descript, iMovie). Say plainly: the picture is done, the sound is not. If ffmpeg and a recorded voice track are available, offer to lay the audio under the video.
6. In quick mode (section 0) for a video: one flow, a title card and an end card, script stated in the same message as the build.
