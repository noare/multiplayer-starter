// Example: a made-up "Acme Desk" request flow. Copy this file, keep the shape, replace render() and the storyboard.

const esc = (s) => String(s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function render(s) {
  const field = (id, label, value, placeholder) => `
    <label class="f">
      <span>${label}</span>
      <div id="${id}" class="input ${s.focus === id ? "focus" : ""}">
        ${value ? `<span class="${s.focus === id ? "caret" : ""}">${esc(value)}</span>` : `<span class="ph ${s.focus === id ? "caret" : ""}">${placeholder}</span>`}
      </div>
    </label>`;

  const rows = [
    ...(s.sent ? [{ title: s.title, who: "Alex", status: s.approved ? "Approved" : "In review" }] : []),
    { title: "Replace lobby signage", who: "Sam", status: "Approved" },
    { title: "Extra parking permits", who: "Jordan", status: "In review" },
  ];

  return `
  <style>
    .app { display: flex; height: 100%; color: #1c2430; font-size: 14px; position: relative; }
    .side { width: 200px; background: #f7f8fa; border-right: 1px solid #e4e7ec; padding: 18px 14px; }
    .brand { font-weight: 700; font-size: 16px; margin-bottom: 22px; color: #2f5bea; }
    .nav { padding: 8px 10px; border-radius: 8px; color: #556070; margin-bottom: 2px; }
    .nav.on { background: #e9eefc; color: #2f5bea; font-weight: 600; }
    .main { flex: 1; padding: 26px 34px; }
    .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    h1 { font-size: 22px; margin: 0; }
    .btn { background: #2f5bea; color: #fff; border-radius: 8px; padding: 9px 14px; font-weight: 600; display: inline-block; }
    .btn.ghost { background: #fff; color: #556070; border: 1px solid #d5d9e0; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 12px; color: #7a8494; font-weight: 600; padding: 8px 10px; border-bottom: 1px solid #e4e7ec; }
    td { padding: 13px 10px; border-bottom: 1px solid #eef0f3; }
    tr.new td { background: #f5f8ff; }
    .pill { padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #fff4d6; color: #8a6100; }
    .pill.ok { background: #dff6e7; color: #17663a; }
    .scrim { position: absolute; inset: 0; background: rgba(20, 30, 50, .28); }
    .dialog { position: absolute; left: 50%; top: 90px; transform: translateX(-50%); width: 460px; background: #fff; border-radius: 12px; padding: 22px; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
    .dialog h2 { margin: 0 0 14px; font-size: 18px; }
    .f { display: block; margin-bottom: 14px; } .f > span { display: block; font-size: 12px; color: #7a8494; margin-bottom: 5px; font-weight: 600; }
    .input { border: 1px solid #d5d9e0; border-radius: 8px; padding: 10px 12px; min-height: 40px; }
    .input.focus { border-color: #2f5bea; box-shadow: 0 0 0 3px rgba(47, 91, 234, .15); }
    .ph { color: #a4acb9; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    .toast { position: absolute; right: 24px; top: 20px; background: #17663a; color: #fff; padding: 10px 14px; border-radius: 8px; font-weight: 600; }
  </style>
  <div class="app">
    <div class="side">
      <div class="brand">Acme Desk</div>
      <div class="nav on">Requests</div><div class="nav">People</div><div class="nav">Settings</div>
    </div>
    <div class="main">
      <div class="head"><h1>Requests</h1><span id="new" class="btn">New request</span></div>
      <table>
        <tr><th>Request</th><th>From</th><th>Status</th></tr>
        ${rows.map((r, i) => `<tr class="${s.sent && i === 0 ? "new" : ""}"><td>${esc(r.title)}</td><td>${r.who}</td><td><span class="pill ${r.status === "Approved" ? "ok" : ""}">${r.status}</span></td></tr>`).join("")}
      </table>
      ${s.toast ? `<div class="toast">${esc(s.toast)}</div>` : ""}
      ${s.dialog ? `
        <div class="scrim"></div>
        <div class="dialog">
          <h2>New request</h2>
          ${field("title", "What do you need?", s.title, "For example: a second meeting room")}
          ${field("why", "Why", s.why, "One line is enough")}
          <div class="actions"><span class="btn ghost">Cancel</span><span id="send" class="btn">Send request</span></div>
        </div>` : ""}
    </div>
  </div>`;
}

// ---- storyboard ----
Stage.setup({ url: "app.acmedesk.example/requests", state: { dialog: false, title: "", why: "", focus: null, sent: false, approved: false, toast: "" }, render });

Stage.caption("1. Start a request");
Stage.hold(900);
Stage.click("#new", { dialog: true });
Stage.hold(500);

Stage.caption("2. Say what you need");
Stage.type("#title", "title", "Bike storage for the 3rd floor");
Stage.type("#why", "why", "Six people cycle in every day");

Stage.caption("3. Send it");
Stage.click("#send", { dialog: false, focus: null, sent: true, toast: "Request sent" });
Stage.hold(1300);

Stage.caption("4. Approved the same day");
Stage.hold(600, { toast: "" });
Stage.hold(2400, { approved: true });
