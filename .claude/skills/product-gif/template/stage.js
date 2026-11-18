// Storyboard helpers. scenes.js calls Stage.setup({...}) once, then the helpers in order.
// Every frame is a full snapshot (state, caption, cursor position), so any frame renders on its own.
(function () {
  const $ = (id) => document.getElementById(id);
  const frames = [];
  let cfg = null;
  let state = {};
  let captionText = "";
  let cur = { x: 600, y: 420 };
  const MOVE_MS = 45;
  const TYPE_MS = 55;

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function paint(f) {
    $("app").innerHTML = cfg.render(f.state);
    $("caption").textContent = f.caption;
    if (f.state.url) $("url").textContent = f.state.url;
    else $("url").textContent = cfg.url || "";
    $("cursor").style.left = f.x + "px";
    $("cursor").style.top = f.y + "px";
    const card = $("card");
    card.className = f.card ? "on" : "";
    if (f.card) {
      $("card-title").textContent = f.card.title || "";
      $("card-sub").textContent = f.card.sub || "";
      const logo = $("card-logo");
      if (cfg.logo) { logo.src = cfg.logo; logo.style.display = "block"; } else logo.style.display = "none";
    }
    const ring = $("ring");
    ring.style.display = f.ring ? "block" : "none";
    ring.style.left = f.x + "px";
    ring.style.top = f.y + "px";
  }

  function push(ms, ring) {
    frames.push({ state: clone(state), caption: captionText, x: cur.x, y: cur.y, ring: !!ring, ms });
  }

  // Centre of an element, in #window coordinates. Throws if the selector is missing from the current state.
  function locate(selector) {
    paint({ state, caption: captionText, x: cur.x, y: cur.y });
    const el = $("app").querySelector(selector);
    if (!el) throw new Error("product-gif: selector not found in this state: " + selector);
    const r = el.getBoundingClientRect();
    const w = $("window").getBoundingClientRect();
    return { x: r.left - w.left + r.width / 2, y: r.top - w.top + r.height / 2 };
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  const api = {
    setup(options) {
      cfg = options;
      state = clone(options.state || {});
      $("url").textContent = options.url || "";
    },
    caption(text) { captionText = text || ""; },
    // Full-frame title or end card, for videos. Example: card("Change orders, priced for you", "New in Framewell", 2200)
    card(title, sub, ms) {
      frames.push({ state: clone(state), caption: "", x: cur.x, y: cur.y, ring: false, ms: ms || 2200, card: { title, sub } });
    },
    hold(ms, patch) {
      if (patch) Object.assign(state, patch);
      push(ms);
    },
    move(selector, steps) {
      const to = locate(selector);
      const from = { ...cur };
      const n = steps || Math.max(8, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 40));
      for (let i = 1; i <= n; i++) {
        const t = ease(i / n);
        cur = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
        push(MOVE_MS);
      }
    },
    click(selector, patch) {
      api.move(selector);
      push(140, true);
      push(90, false);
      if (patch) Object.assign(state, patch);
      push(350);
    },
    type(selector, field, text) {
      api.click(selector, { focus: field });
      for (let i = 0; i < text.length; i += 2) {
        state[field] = text.slice(0, i + 2);
        push(TYPE_MS);
      }
      push(450);
    },
    finish() {
      window.FRAMES = frames.map((f) => f.ms);
      window.renderFrame = (i) => paint(frames[i]);
      if (frames.length) paint(frames[0]);
    },
  };

  window.Stage = api;
})();
