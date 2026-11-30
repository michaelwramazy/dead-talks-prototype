// Punch Feedback kit: Michael's voice-feedback add-on, in one file, for every project and app.
// A tab on the right edge of the screen. Tap it, talk, and the AI writes it down as separate notes
// (Fix, Change, New) for the next build. The list tracks each note: to build, in this build, built,
// then ticked by Michael ("Looks good") or sent back ("Not yet").
//
// Lifted from the pilot in Bookshelfit (2 Nov 2026). It brings its own look and lives in its own
// sealed box on the page (a shadow root), so it neither picks up nor disturbs the app's styles.
// Each app keeps its notes in its OWN database: the app hands over a "backend" (see the two at the
// bottom: one for Supabase, one for a plain web address).
//
//   import { mountPunchFeedback, supabaseBackend } from "./punch-feedback.js";
//   const punch = mountPunchFeedback({ project: "kartifyit", appName: "Kartifyit", pages: ["Home", "List"],
//     page: () => "Home", backend: supabaseBackend(supabase, { project: "kartifyit" }), theme: { accent: "#e8590c" } });
//   punch.setVisible(true);   // only for Michael
export const VERSION = "1.0.1";
export const NAME = "Punch Feedback";
const MAX_SECONDS = 300;

// ---------- the parts with no screen in them (checked by the tests) ----------
export const KIND_LABEL = { fix: "Fix", change: "Change", new: "New" };
export const nextKind = (kind) => ({ fix: "change", change: "new", new: "fix" })[kind] ?? "change";

// The first recording format this browser can make: iPhones make mp4, Chrome makes webm.
export function pickMime(supported) {
  for (const type of ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) {
    try { if (supported(type)) return type; } catch (err) { /* try the next one */ }
  }
  return "";
}
export function audioExt(mime) {
  const type = String(mime).split(";")[0].trim();
  return { "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mpeg": "mp3" }[type] ?? "m4a";
}
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function shortDate(when, today = new Date()) {
  const d = new Date(when);
  const days = Math.round((dayStart(today) - dayStart(d)) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === today.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}

// The list's four parts: built and waiting for the tick, Claude's questions, still to build (the ones
// in the current build first), and the history of ticked and crossed notes by day.
export function sections(notes, today = new Date()) {
  const by = (s) => notes.filter((n) => s.includes(n.status));
  const todo = by(["building", "open"]).sort((a, b) => (a.status === "building" ? 0 : 1) - (b.status === "building" ? 0 : 1));
  const closed = by(["done", "dropped"]).map((n) => ({ n, at: n.closed_at || n.updated_at || n.created_at }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const history = [];
  for (const { n, at } of closed) {
    const label = shortDate(at, today);
    if (history.at(-1)?.label === label) history.at(-1).notes.push(n);
    else history.push({ label, notes: [n] });
  }
  return { check: by(["built"]), asks: by(["ask"]), todo, history };
}

export function deviceLabel(userAgent, standalone) {
  const ua = String(userAgent);
  const kind = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : "Computer";
  return `${kind} · ${standalone ? "home-screen app" : "browser"}`;
}

// The fields a saved note carries, the same in every project's database.
export const FIELDS = "id,project,kind,title,detail,page,route,device,said,audio_path,status,question,choices,answer,note,build_commit,built_at,closed_at,created_at,updated_at";

// ---------- the look ----------
const CSS = `
:host { --pf-accent: #d9480f; --pf-on-accent: #fff; --pf-bg: #faf7f2; --pf-card: #fff; --pf-ink: #2a2118; --pf-muted: #7b6f63;
  --pf-line: #e3dbcf; --pf-sage: #3c7a54; --pf-wood: #9a6434; --pf-scrim: rgba(34, 24, 16, .38); --pf-shadow: rgba(0, 0, 0, .3); }
@media (prefers-color-scheme: dark) { :host(.pf-auto) { --pf-bg: #1c1815; --pf-card: #26211c; --pf-ink: #f1ebe2; --pf-muted: #a89c8e;
  --pf-line: #3a332c; --pf-sage: #79b58f; --pf-wood: #c8925a; --pf-scrim: rgba(0, 0, 0, .55); } }
:host(.pf-dark) { --pf-bg: #1c1815; --pf-card: #26211c; --pf-ink: #f1ebe2; --pf-muted: #a89c8e; --pf-line: #3a332c; --pf-sage: #79b58f;
  --pf-wood: #c8925a; --pf-scrim: rgba(0, 0, 0, .55); }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; padding: 0; margin: 0; -webkit-tap-highlight-color: transparent; }
button:disabled { opacity: .55; cursor: default; }
svg { flex: none; display: block; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 18px; border-radius: 14px;
  background: var(--pf-accent); color: var(--pf-on-accent); font-weight: 600; }
.btn.small { padding: 8px 14px; border-radius: 12px; font-size: .9rem; }
.chip { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 1px solid var(--pf-line); border-radius: 999px;
  background: var(--pf-card); font-size: .85rem; }
.quiet { padding: 8px 10px; color: var(--pf-muted); font-size: .9rem; }
input, textarea { font: inherit; font-size: 16px; color: var(--pf-ink); background: var(--pf-card); border: 1px solid var(--pf-line);
  border-radius: 12px; padding: 10px 12px; width: 100%; margin: 0; }
textarea { min-height: 64px; resize: vertical; }
.muted { color: var(--pf-muted); }
.strong { font-weight: 600; }
.card { background: var(--pf-card); border: 1px solid var(--pf-line); border-radius: 16px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.skel { background: linear-gradient(90deg, var(--pf-line), var(--pf-bg), var(--pf-line)); background-size: 200% 100%; animation: pf-shine 1.2s linear infinite; }
@keyframes pf-shine { to { background-position: -200% 0; } }

/* The tab on the right edge, at thumb height. */
.tab { position: fixed; right: 0; top: 56%; width: 32px; height: 64px; padding: 0 0 0 4px; border-radius: 14px 0 0 14px;
  background: var(--pf-accent); color: var(--pf-on-accent); display: grid; place-items: center; box-shadow: -4px 6px 14px -6px var(--pf-shadow);
  z-index: var(--pf-tab-z, 900); transition: transform .25s ease; animation: pf-peek 1.4s ease .8s 1; }
.tab.tucked { transform: translateX(22px); }
.tab::before { content: ""; position: absolute; left: 6px; top: 16px; bottom: 16px; width: 2px; border-radius: 2px; background: currentColor; opacity: .35; }
.dot { position: absolute; top: -4px; left: -4px; width: 12px; height: 12px; border-radius: 50%; background: var(--pf-sage); border: 2px solid var(--pf-bg); }
@keyframes pf-peek { 0%, 70%, 100% { transform: translateX(0); } 35% { transform: translateX(-8px); } }

/* The sheet. */
.scrim { position: fixed; inset: 0; background: var(--pf-scrim); opacity: 0; pointer-events: none; transition: opacity .25s; z-index: 2147482000; }
.scrim.on { opacity: 1; pointer-events: auto; }
.sheet { position: fixed; left: 0; right: 0; bottom: 0; max-width: 720px; margin: 0 auto; max-height: 88vh; max-height: 88dvh; overflow-y: auto;
  background: var(--pf-card); color: var(--pf-ink); border-top: 1px solid var(--pf-line); border-radius: 22px 22px 0 0; line-height: 1.4;
  padding: 10px 18px calc(22px + env(safe-area-inset-bottom)); transform: translateY(105%); transition: transform .3s cubic-bezier(.2, .8, .2, 1);
  z-index: 2147482001; font-size: 16px; }
.sheet.on { transform: none; }
.handle { width: 38px; height: 5px; border-radius: 3px; background: var(--pf-line); margin: 0 auto 12px; }
h3 { font-size: 1.15rem; margin: 4px 0 2px; }
p { margin: 0 0 6px; }
.between { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.where { display: inline-flex; align-items: center; gap: 4px; font-size: .8rem; color: var(--pf-muted); min-width: 0; }
.link { font-size: .85rem; color: var(--pf-muted); text-decoration: underline; text-underline-offset: 3px; }
.rec { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 22px 0 12px; }
.big { position: relative; width: 112px; height: 112px; border-radius: 50%; background: var(--pf-accent); color: var(--pf-on-accent);
  display: grid; place-items: center; box-shadow: 0 14px 30px -12px var(--pf-accent); }
.big.live::before, .big.live::after { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--pf-accent); animation: pf-ring 1.8s ease-out infinite; }
.big.live::after { animation-delay: .9s; }
@keyframes pf-ring { from { transform: scale(1); opacity: .7; } to { transform: scale(1.55); opacity: 0; } }
.timer { font-weight: 600; font-size: 1.9rem; line-height: 1; font-variant-numeric: tabular-nums; }
.wave { display: flex; align-items: center; gap: 3px; height: 42px; }
.wave i { width: 4px; height: 6px; border-radius: 2px; background: var(--pf-accent); opacity: .75; transition: height .09s linear; }
.hint, .center { text-align: center; margin: 0; }
.center { margin-top: 6px; }
.skel.block { height: 76px; border-radius: 14px; margin-top: 10px; }
.empty { padding: 18px 0 8px; }
.type { min-height: 120px; }
.actions { display: grid; gap: 8px; margin-top: 16px; }
.actions .chip, .actions .quiet { justify-self: center; }
.small-text { font-size: .82rem; margin: 2px 0 0; }
.draft { position: relative; border: 1px solid var(--pf-line); border-radius: 14px; padding: 12px 40px 6px 12px; margin-top: 10px; background: var(--pf-bg); }
.draft .ttl { font-weight: 600; margin: 8px 0 4px; padding: 6px 8px; border-color: transparent; background: transparent; }
.draft .det { min-height: 0; resize: none; margin: 0 0 6px; padding: 6px 8px; font-size: 16px; color: var(--pf-muted); border-color: transparent; background: transparent; }
.draft .ttl:focus, .draft .det:focus { border-color: var(--pf-line); background: var(--pf-card); color: var(--pf-ink); }
.x { position: absolute; top: 6px; right: 4px; padding: 6px; color: var(--pf-muted); }
.said { margin-top: 12px; font-size: .88rem; }
.said summary { color: var(--pf-muted); cursor: pointer; }
.quote { margin: 8px 0 0; padding: 8px 12px; border-left: 3px solid var(--pf-line); color: var(--pf-muted); font-style: italic; font-size: .88rem; white-space: pre-wrap; }

/* Labels: Fix, Change, New. */
.chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.kind { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: .7rem; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
.kind.fix { background: color-mix(in srgb, var(--pf-accent) 16%, transparent); color: var(--pf-accent); }
.kind.change { background: color-mix(in srgb, var(--pf-wood) 20%, transparent); color: var(--pf-wood); }
.kind.new { background: color-mix(in srgb, var(--pf-sage) 18%, transparent); color: var(--pf-sage); }
button.kind { padding: 4px 10px; }
.more button.kind { opacity: .55; }
.more button.kind.on { opacity: 1; outline: 2px solid currentColor; outline-offset: 1px; }
.badge { font-size: .72rem; font-weight: 700; color: var(--pf-accent); }

/* The list, a full page over the app. */
.page { position: fixed; inset: 0; overflow-y: auto; background: var(--pf-bg); color: var(--pf-ink); z-index: 2147481000; font-size: 16px; line-height: 1.4;
  padding: calc(14px + env(safe-area-inset-top)) 16px calc(40px + env(safe-area-inset-bottom)); }
.page-in { max-width: 720px; margin: 0 auto; }
.page header { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.page h1 { font-size: 1.5rem; margin: 0; flex: 1; }
.page h2 { font-size: 1.05rem; margin: 22px 0 8px; }
.sub { margin: 0 0 4px; }
.list { padding: 4px 14px; }
.item { display: flex; gap: 10px; align-items: flex-start; padding: 12px 0; border-top: 1px solid var(--pf-line); }
.item:first-child { border-top: 0; }
.circle { width: 28px; height: 28px; flex: none; margin-top: 1px; border-radius: 50%; border: 2px solid var(--pf-muted); color: transparent; display: grid; place-items: center; }
.circle.done { background: var(--pf-sage); border-color: var(--pf-sage); color: #fff; }
.circle.dropped { border-color: var(--pf-line); color: var(--pf-muted); }
.grow { flex: 1; min-width: 0; }
.opener { display: block; width: 100%; margin: 0 0 4px; text-align: left; font-weight: 600; }
.title { font-weight: 600; line-height: 1.3; }
.is-done .title { color: var(--pf-muted); font-weight: 500; }
.is-dropped .title { color: var(--pf-muted); font-weight: 500; text-decoration: line-through; }
.more { display: grid; gap: 8px; margin-top: 10px; }
audio { width: 100%; height: 40px; }
.check { padding: 14px; margin-bottom: 10px; }
.check .title { margin-bottom: 6px; }
.check .row { margin-top: 12px; }
.built { display: inline-flex; align-items: center; gap: 4px; font-size: .8rem; font-weight: 600; color: var(--pf-sage); }
.ask { display: flex; gap: 10px; align-items: flex-start; margin: 10px 0 14px; }
.who { flex: none; width: 30px; height: 30px; border-radius: 50%; background: var(--pf-accent); color: var(--pf-on-accent); display: grid; place-items: center; font-weight: 700; font-size: .8rem; }
.bubble { background: var(--pf-card); border: 1px solid var(--pf-line); border-radius: 4px 16px 16px 16px; padding: 10px 12px; margin-top: 4px; }
.answers { margin-top: 8px; }
.other { display: flex; gap: 8px; align-items: center; margin-top: 8px; }
.group { font-size: .72rem; letter-spacing: .08em; text-transform: uppercase; color: var(--pf-muted); margin: 14px 0 6px; }

.toast { position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); transform: translateX(-50%); max-width: min(92vw, 520px);
  background: var(--pf-ink); color: var(--pf-bg); padding: 12px 16px; border-radius: 14px; font-size: .92rem; z-index: 2147483000;
  display: flex; align-items: center; gap: 14px; box-shadow: 0 10px 30px -10px var(--pf-shadow); }
.toast button { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .tab, .big.live::before, .big.live::after, .skel { animation: none; } .sheet, .scrim, .wave i { transition: none; } }
`;

const ICONS = {
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
  pin: '<path d="M12 21s-6-5.6-6-10a6 6 0 0 1 12 0c0 4.400-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.500L19 7.500"/>',
  play: '<path d="M8 5.500v13l11-6.500z" fill="currentColor"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};
function icon(name, size = 18) {
  const box = document.createElement("span");
  box.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  return box.firstElementChild;
}
const real = (c) => c !== null && c !== undefined && c !== false;
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value") node.value = value;
    else if (real(value)) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(2).filter(real));
  return node;
}

// ---------- the add-on ----------
export function mountPunchFeedback(options) {
  const opts = { project: "app", appName: "this app", pages: [], page: () => "", theme: {}, ...options };
  const be = opts.backend;
  if (!be) throw new Error("Punch Feedback needs a backend (where its notes are kept).");
  const existing = document.querySelector("punch-feedback");
  if (existing) existing.remove();

  const host = document.createElement("punch-feedback");
  const mode = opts.theme.mode === "dark" ? "pf-dark" : opts.theme.mode === "light" ? "" : "pf-auto";
  if (mode) host.classList.add(mode);
  for (const [k, v] of Object.entries(opts.theme)) if (k !== "mode" && v) host.style.setProperty(`--pf-${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}`, v);
  const root = host.attachShadow({ mode: "open" });

  let session = null;   // one feedback sitting: the drafts so far and the recordings uploaded for them
  let rec = null;       // the recording in progress
  let closable = true;  // tapping outside the sheet closes it only when nothing would be lost
  let page = null;      // the list, when it is open
  let visible = false;

  const dot = el("i", { class: "dot", hidden: true });
  const tab = el("button", { type: "button", class: "tab", hidden: true, "aria-label": `${NAME}: say what to change`, onclick: () => openRecorder() }, icon("mic", 20), dot);
  const scrim = el("div", { class: "scrim", onclick: () => { if (closable) close(); } });
  const body = el("div");
  const sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": NAME }, el("div", { class: "handle" }), body);
  const toastBox = el("div", { class: "toast", role: "status", "aria-live": "polite", hidden: true });
  root.append(el("style", {}, CSS), tab, scrim, sheet, toastBox);
  document.body.append(host);

  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (sheet.classList.contains("on")) { if (closable) close(); } else if (page) closeList();
  });
  let tuck;
  addEventListener("scroll", () => {
    tab.classList.add("tucked");
    clearTimeout(tuck);
    tuck = setTimeout(() => tab.classList.remove("tucked"), 700);
  }, { passive: true, capture: true });

  // ----- small helpers -----
  let toastTimer;
  function toast(message) {
    toastBox.replaceChildren(message);
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastBox.hidden = true), 2500);
  }
  function toastUndo(message, undo, seconds = 15) {
    toastBox.replaceChildren(el("span", {}, message), el("button", { type: "button", onclick: async () => {
      clearTimeout(toastTimer);
      toastBox.hidden = true;
      try { await undo(); toast("Undone"); } catch (err) { toast("Couldn't undo: " + err.message); }
    } }, "Undo"));
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastBox.hidden = true), seconds * 1000);
  }
  // Two taps instead of a confirm() box: the first tap arms the button, the second does it.
  function confirmButton(label, onConfirm, cls = "quiet") {
    let armed = false;
    const button = el("button", { type: "button", class: cls, onclick: () => {
      if (!armed) {
        armed = true;
        button.textContent = `Really ${label.toLowerCase()}? Tap again`;
        setTimeout(() => { armed = false; button.textContent = label; }, 4000);
        return;
      }
      onConfirm();
    } }, label);
    return button;
  }
  const removeAudio = (paths) => { const list = paths.filter(Boolean); if (list.length) Promise.resolve(be.removeAudio(list)).then(() => {}, () => {}); };
  const changed = () => { refreshDot(); if (page) page.reload(); };

  // The dot on the tab: something waits for Michael, a build to check or a question from Claude.
  async function refreshDot() {
    if (!visible) return;
    try { dot.hidden = !(await be.countWaiting()); } catch (err) { /* the next change tries again */ }
  }
  function setVisible(on) {
    const was = visible;
    visible = !!on;
    tab.hidden = !visible;
    if (visible && !was) refreshDot();
    if (!visible) { if (sheet.classList.contains("on")) close(); if (page) closeList(); }
  }

  // ----- the recorder -----
  // `context.page` names what the feedback is about when it isn't the page on screen ("Not yet: …").
  function openRecorder(context = {}) {
    if (session) return;
    let where = "";
    try { where = context.page || opts.page() || ""; } catch (err) { /* no page name */ }
    session = {
      drafts: [], uploaded: [], page: page && !context.page ? NAME : where, route: (location.pathname + location.hash).slice(0, 200),
      device: deviceLabel(navigator.userAgent, matchMedia("(display-mode: standalone)").matches || navigator.standalone === true),
    };
    scrim.classList.add("on");
    sheet.classList.add("on");
    record();
  }
  function close() {
    stopRecorder();
    if (session) removeAudio(session.uploaded);  // recordings that never became saved notes
    session = null;
    closable = true;
    scrim.classList.remove("on");
    sheet.classList.remove("on");
  }
  const backOrClose = () => (session?.drafts.length ? review() : close());
  const top = () => el("div", { class: "between" },
    el("span", { class: "where" }, icon("pin", 14), session.page || "This page"),
    session.drafts.length || page ? null : el("button", { type: "button", class: "link", onclick: () => { close(); openList(); } }, NAME));

  async function record() {
    closable = false;
    const timer = el("div", { class: "timer" }, "0:00");
    const bars = Array.from({ length: 28 }, () => el("i"));
    const hint = el("p", { class: "muted hint" }, "Starting the microphone…");
    const stopButton = el("button", { type: "button", class: "big", disabled: true, "aria-label": "Stop and write it down", onclick: finish }, icon("stop", 34));
    body.replaceChildren(top(),
      el("div", { class: "rec" }, stopButton, timer, el("div", { class: "wave", "aria-hidden": "true" }, bars), hint),
      el("div", { class: "between" },
        el("button", { type: "button", class: "chip", onclick: () => { stopRecorder(); typeIt(); } }, "Type instead"),
        el("button", { type: "button", class: "quiet", onclick: () => { stopRecorder(); backOrClose(); } }, session.drafts.length ? "Back" : "Cancel")));

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) { return noMic(); }
    if (!session || !sheet.contains(stopButton)) { stream.getTracks().forEach((t) => t.stop()); return; }  // left meanwhile
    const mime = pickMime((type) => MediaRecorder.isTypeSupported(type));
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
    } catch (err) { stream.getTracks().forEach((t) => t.stop()); return noMic(); }
    const r = { recorder, stream, chunks: [], mime: recorder.mimeType || mime || "audio/mp4", started: Date.now() };
    recorder.ondataavailable = (e) => { if (e.data?.size) r.chunks.push(e.data); };
    recorder.start(1000);
    rec = r;
    stopButton.disabled = false;
    stopButton.classList.add("live");
    hint.textContent = "Say as much as you like. Tap to stop.";

    // A live sound meter, so it's plain the phone is listening. Optional: the timer runs without it.
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      r.audio = new Context();
      r.audio.resume?.();
      const analyser = r.audio.createAnalyser();
      analyser.fftSize = 512;
      r.audio.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const levels = bars.map(() => 0);
      r.meter = setInterval(() => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += ((v - 128) / 128) ** 2;
        levels.shift();
        levels.push(Math.min(1, Math.sqrt(sum / data.length) * 5));
        bars.forEach((b, i) => (b.style.height = `${6 + levels[i] * 34}px`));
      }, 90);
    } catch (err) { /* no meter */ }
    r.tick = setInterval(() => {
      const seconds = (Date.now() - r.started) / 1000;
      timer.textContent = clock(seconds);
      if (seconds >= MAX_SECONDS) finish();
    }, 250);
  }
  function stopRecorder() {
    const r = rec;
    rec = null;
    if (!r) return Promise.resolve(null);
    clearInterval(r.tick);
    clearInterval(r.meter);
    try { r.audio?.close(); } catch (err) { /* already closed */ }
    return new Promise((resolve) => {
      const done = () => { r.stream.getTracks().forEach((t) => t.stop()); resolve(new Blob(r.chunks, { type: r.mime })); };
      if (r.recorder.state === "inactive") return done();
      r.recorder.addEventListener("stop", done, { once: true });
      r.recorder.stop();
    });
  }
  async function finish() {
    const r = rec;
    if (!r) return;
    const seconds = (Date.now() - r.started) / 1000;
    const blob = await stopRecorder();
    if (!session) return;
    if (!blob || seconds < 1.5 || blob.size < 1500) {
      toast("That was too short to hear. Try again.");
      return backOrClose();
    }
    writeDown({ blob, mime: r.mime });
  }
  function noMic() {
    closable = true;
    body.replaceChildren(top(),
      el("div", { class: "empty" },
        el("p", { class: "strong" }, "The microphone is off for this app."),
        el("p", { class: "muted" }, "Allow it when the phone asks. On iPhone it's under Settings, Apps, Safari, Microphone. Or type it instead.")),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn", onclick: typeIt }, "Type instead"),
        el("button", { type: "button", class: "quiet", onclick: backOrClose }, session.drafts.length ? "Back" : "Cancel")));
  }
  function typeIt() {
    closable = false;
    const box = el("textarea", { class: "type", "aria-label": "Your feedback", placeholder: "One thing per sentence works best. Example: The search box is too small. Add a dark mode." });
    body.replaceChildren(top(), el("h3", {}, "Type it"), box,
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn", onclick: () => { const text = box.value.trim(); if (text) writeDown({ text }); else box.focus(); } }, "Write it down"),
        el("button", { type: "button", class: "quiet", onclick: backOrClose }, session.drafts.length ? "Back" : "Cancel")));
    box.focus();
  }

  // The recording is saved first, so a failed step never loses what was said.
  async function writeDown({ blob, mime, text, path }) {
    closable = false;
    body.replaceChildren(el("p", { class: "muted center" }, "Writing it down…"), ...[0, 1, 2].map(() => el("div", { class: "skel block" })));
    try {
      if (blob && !path) { path = await be.upload(blob, mime); session.uploaded.push(path); }
      const { said, notes } = await be.write(path
        ? { audio_path: path, mime, page: session.page, pages: opts.pages }
        : { text, page: session.page, pages: opts.pages });
      if (!session) return;
      if (!notes?.length && !String(said ?? "").trim()) throw new Error("Nothing was heard. Try again, a little closer to the phone.");
      const list = notes?.length ? notes : [{ kind: "change", title: String(said).slice(0, 100), detail: "", page: null }];
      // The model names a page only when it differs from the one on screen.
      const pageFor = (n) => (n.page && !session.page.startsWith(n.page) ? n.page : session.page);
      session.drafts.push(...list.map((n) => ({ ...n, page: pageFor(n), said, audio_path: path || null })));
      review();
    } catch (err) {
      if (!session) return;
      body.replaceChildren(top(),
        el("div", { class: "empty" },
          el("p", { class: "strong" }, "Couldn't write it down."),
          el("p", { class: "muted" }, err.message),
          blob ? el("p", { class: "muted" }, "Your recording is kept until you cancel.") : null),
        el("div", { class: "actions" },
          el("button", { type: "button", class: "btn", onclick: () => writeDown({ blob, mime, text, path }) }, "Try again"),
          el("button", { type: "button", class: "chip", onclick: typeIt }, "Type instead"),
          el("button", { type: "button", class: "quiet", onclick: backOrClose }, session.drafts.length ? "Back" : "Cancel")));
    }
  }
  function review() {
    const drafts = session.drafts;
    const count = drafts.length;
    closable = count === 0;  // with nothing left to lose, a tap outside closes it
    if (!count) {
      body.replaceChildren(
        el("h3", {}, "No notes left"),
        el("p", { class: "muted small-text" }, "Nothing to save. Say or type something more, or close."),
        el("div", { class: "actions" },
          el("button", { type: "button", class: "btn", onclick: record }, icon("mic", 18), "Say more"),
          el("button", { type: "button", class: "chip", onclick: typeIt }, "Type instead"),
          el("button", { type: "button", class: "quiet", onclick: close }, "Close")));
      return;
    }
    const cards = drafts.map((d, i) => {
      const kind = el("button", { type: "button", class: `kind ${d.kind}`, "aria-label": "Change the label",
        onclick: () => { d.kind = nextKind(d.kind); kind.className = `kind ${d.kind}`; kind.textContent = KIND_LABEL[d.kind]; } }, KIND_LABEL[d.kind]);
      return el("div", { class: "draft" },
        el("button", { type: "button", class: "x", "aria-label": "Remove this note", onclick: () => { drafts.splice(i, 1); review(); } }, icon("x", 16)),
        el("div", { class: "chips" }, kind, el("span", { class: "where" }, icon("pin", 13), d.page || "This page")),
        el("input", { class: "ttl", value: d.title, "aria-label": "Note", oninput: (e) => (d.title = e.target.value) }),
        el("textarea", { class: "det", rows: 2, placeholder: "Details (optional)", "aria-label": "Details", value: d.detail || "", oninput: (e) => (d.detail = e.target.value) }));
    });
    const said = [...new Set(drafts.map((d) => d.said).filter(Boolean))];
    body.replaceChildren(
      el("h3", {}, count ? `${count} note${count === 1 ? "" : "s"} from what you said` : "No notes left"),
      el("p", { class: "muted small-text" }, "Fix any words, tap a label to change it, then save."),
      ...cards,
      ...(said.length ? [el("details", { class: "said" }, el("summary", {}, "What you said"), ...said.map((s) => el("blockquote", { class: "quote" }, s)))] : []),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn", disabled: !count, onclick: save }, icon("check", 18), count === 1 ? "Save the note" : `Save ${count} notes`),
        el("button", { type: "button", class: "chip", onclick: record }, icon("mic", 16), "Say more"),
        confirmButton("Discard", close)));
  }
  async function save() {
    const s = session;
    const drafts = s.drafts.filter((d) => d.title.trim());
    if (!drafts.length) return;
    try {
      const rows = await be.insert(drafts.map((d) => ({
        project: opts.project, kind: d.kind, title: d.title.trim(), detail: d.detail?.trim() || null, page: d.page || null,
        route: s.route, device: s.device, said: d.said || null, audio_path: d.audio_path,
      })));
      const kept = new Set(drafts.map((d) => d.audio_path).filter(Boolean));
      s.uploaded = s.uploaded.filter((p) => !kept.has(p));  // close() clears away the rest
      close();
      changed();
      toastUndo(`${rows.length === 1 ? "1 note" : `${rows.length} notes`} on ${NAME}`, async () => {
        await be.remove(rows.map((r) => r.id));
        removeAudio([...kept]);
        changed();
      });
    } catch (err) { toast("Couldn't save: " + err.message); }
  }

  // ----- the list -----
  const now = () => new Date().toISOString();
  const dayMonth = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const newestFirst = (a, b) => String(b.created_at).localeCompare(String(a.created_at));

  function closeList() {
    if (!page) return;
    page.node.remove();
    page = null;
  }
  async function openList() {
    if (page) return;
    let notes = [];
    let openId = null;
    const sub = el("p", { class: "muted sub" }, "Loading…");
    const listBody = el("div");
    const node = el("div", { class: "page", role: "dialog", "aria-label": NAME },
      el("div", { class: "page-in" },
        el("header", {},
          el("button", { type: "button", class: "chip", "aria-label": `Back to ${opts.appName}`, onclick: closeList }, icon("back", 16), "Back"),
          el("h1", {}, NAME),
          el("button", { type: "button", class: "btn small", onclick: () => openRecorder() }, icon("mic", 16), "Talk")),
        sub, listBody));
    root.insertBefore(node, scrim);

    // Every change has Undo: the fields as they were go back.
    const change = async (n, fields, message, after) => {
      const before = Object.fromEntries(Object.keys(fields).map((k) => [k, n[k] ?? null]));
      try {
        Object.assign(n, await be.update(n.id, fields));
        draw(); refreshDot();
        toastUndo(message, async () => { Object.assign(n, await be.update(n.id, before)); draw(); refreshDot(); });
        after?.();
      } catch (err) { toast("Couldn't save: " + err.message); }
    };
    // A deleted note's recording waits out the Undo, and stays if another note shares it.
    const remove = async (n) => {
      try {
        await be.remove([n.id]);
        notes = notes.filter((x) => x !== n);
        openId = null; draw(); refreshDot();
        let undone = false;
        toastUndo("Deleted", async () => { undone = true; notes.push(await be.restore(n)); notes.sort(newestFirst); draw(); refreshDot(); });
        if (n.audio_path) setTimeout(() => { if (!undone && !notes.some((x) => x.audio_path === n.audio_path)) removeAudio([n.audio_path]); }, 16000);
      } catch (err) { toast("Couldn't delete: " + err.message); }
    };

    const where = (n) => (n.page ? el("span", { class: "where" }, icon("pin", 13), n.page) : null);
    const meta = (n) => el("div", { class: "chips" },
      el("span", { class: `kind ${n.kind}` }, KIND_LABEL[n.kind] ?? n.kind), where(n),
      n.status === "building" ? el("span", { class: "badge" }, "in this build") : null,
      el("span", { class: "muted small-text" }, shortDate(n.created_at)));
    const playButton = (path) => {
      const button = el("button", { type: "button", class: "chip", onclick: async () => {
        try {
          const audio = el("audio", { controls: true, src: await be.audioUrl(path) });
          button.replaceWith(audio);
          audio.play().catch(() => {});
        } catch (err) { toast("Couldn't load the recording: " + err.message); }
      } }, icon("play", 14), "Play what I said");
      return button;
    };
    const more = (n, closed) => {
      const box = el("div", { class: "more" });
      if (!closed) {
        let kind = n.kind;
        const kinds = el("div", { class: "chips" }, ...Object.keys(KIND_LABEL).map((k) => el("button", {
          type: "button", class: `kind ${k}${k === kind ? " on" : ""}`,
          onclick: (e) => { kind = k; kinds.querySelectorAll(".kind").forEach((b) => b.classList.toggle("on", b === e.currentTarget)); },
        }, KIND_LABEL[k])));
        const title = el("input", { value: n.title, "aria-label": "Note" });
        const detail = el("textarea", { rows: 2, placeholder: "Details (optional)", "aria-label": "Details", value: n.detail ?? "" });
        box.append(kinds, title, detail, el("div", { class: "row" },
          el("button", { type: "button", class: "btn small", onclick: () => {
            const t = title.value.trim();
            if (!t) return title.focus();
            change(n, { kind, title: t, detail: detail.value.trim() || null }, "Saved");
          } }, "Save"),
          el("button", { type: "button", class: "chip", onclick: () => change(n, { status: "dropped", closed_at: now() }, "Crossed off") }, icon("x", 14), "Drop it")));
      }
      box.append(...[
        n.answer ? el("p", { class: "small-text" }, el("b", {}, "You answered: "), n.answer) : null,
        n.note ? el("p", { class: "muted small-text" }, n.note) : null,
        n.build_commit ? el("p", { class: "muted small-text" }, `Built ${shortDate(n.built_at || n.updated_at)} · ${String(n.build_commit).slice(0, 7)}`) : null,
        n.said ? el("blockquote", { class: "quote" }, n.said) : null,
        n.audio_path ? playButton(n.audio_path) : null,
        el("div", { class: "row" },
          closed ? el("button", { type: "button", class: "chip", onclick: () => change(n, { status: "open", closed_at: null }, "Back on the list") }, "Put back on the list") : null,
          confirmButton("Delete", () => remove(n))),
      ].filter(real));
      return box;
    };
    const row = (n) => {
      const closed = n.status === "done" || n.status === "dropped";
      const isOpen = openId === n.id;
      return el("div", { class: `item is-${n.status}` },
        el("button", {
          type: "button", class: `circle ${n.status}`, "aria-label": closed ? "Put back on the list" : "Tick off",
          onclick: () => (closed ? change(n, { status: "open", closed_at: null }, "Back on the list") : change(n, { status: "done", closed_at: now() }, "Ticked off")),
        }, icon(n.status === "dropped" ? "x" : "check", 15)),
        el("div", { class: "grow" },
          el("button", { type: "button", class: "opener", "aria-expanded": String(isOpen), onclick: () => { openId = isOpen ? null : n.id; draw(); } },
            el("span", { class: "title" }, n.title)),
          meta(n),
          isOpen ? more(n, closed) : null));
    };
    const checkCard = (n) => el("div", { class: "card check" },
      el("div", { class: "title" }, n.title),
      el("div", { class: "chips" },
        el("span", { class: "built" }, icon("check", 13), `Built ${shortDate(n.built_at || n.updated_at)}${n.build_commit ? ` · ${String(n.build_commit).slice(0, 7)}` : ""}`), where(n)),
      n.detail ? el("p", { class: "muted small-text" }, n.detail) : null,
      el("div", { class: "row" },
        el("button", { type: "button", class: "btn small", onclick: () => change(n, { status: "done", closed_at: now() }, "Done. It's in the history") }, icon("check", 16), "Looks good"),
        el("button", { type: "button", class: "chip", onclick: () => change(n, { status: "open", note: `Not yet (checked ${dayMonth()})` }, "Back to build",
          () => openRecorder({ page: `Not yet: ${n.title}` })) }, "Not yet")));
    const askCard = (n) => {
      const other = el("input", { placeholder: "Or type your answer", "aria-label": "Your answer" });
      const send = (answer) => { if (answer) change(n, { status: "open", answer }, "Answer sent to Claude"); };
      return el("div", { class: "ask" }, el("span", { class: "who", "aria-hidden": "true" }, "C"),
        el("div", { class: "grow" },
          el("p", { class: "muted small-text" }, n.title),
          el("div", { class: "bubble" }, n.question || "A question about this note."),
          n.choices?.length ? el("div", { class: "chips answers" }, ...n.choices.map((c) => el("button", { type: "button", class: "chip", onclick: () => send(c) }, c))) : null,
          el("form", { class: "other", onsubmit: (e) => { e.preventDefault(); send(other.value.trim()); } }, other, el("button", { type: "submit", class: "btn small" }, "Send"))));
    };
    const draw = () => {
      const s = sections(notes);
      sub.textContent = [`${s.todo.length} to build`, s.check.length && `${s.check.length} to check`,
        s.asks.length && `${s.asks.length} question${s.asks.length === 1 ? "" : "s"} from Claude`].filter(Boolean).join(" · ");
      listBody.replaceChildren(...[
        s.check.length ? [el("h2", {}, "Check these"), el("p", { class: "muted small-text" }, "Claude built these. Tick them when they look right on your phone."), ...s.check.map(checkCard)] : null,
        s.asks.length ? [el("h2", {}, "Claude asks"), ...s.asks.map(askCard)] : null,
        el("h2", {}, "To build"),
        s.todo.length ? el("div", { class: "card list" }, ...s.todo.map(row))
          : el("p", { class: "muted" }, "Nothing waiting. Tap Talk, or the tab on the right edge of any screen, and say what to change."),
        s.history.length ? [el("h2", {}, "History"), ...s.history.flatMap((g) => [el("p", { class: "group" }, g.label), el("div", { class: "card list" }, ...g.notes.map(row))])] : null,
      ].flat(2).filter(real));
    };
    const reload = async () => {
      try { notes = await be.list(); draw(); } catch (err) { sub.textContent = "Couldn't load the notes: " + err.message; }
    };
    page = { node, reload };
    await reload();
  }

  return { setVisible, openRecorder, openList, closeList, refreshDot, host };
}

// ---------- where the notes are kept ----------
// 1. The app's own Supabase database: the `feedback` table and the private `feedback` storage folder
//    (see the kit's sql/feedback.sql), plus a function that turns the recording into notes.
export function supabaseBackend(supabase, { project, table = "feedback", bucket = "feedback", fn = "punch-feedback" }) {
  const must = async (promise) => {
    const { data, error } = await promise;
    if (error) throw new Error(error.message);
    return data;
  };
  const userId = async () => {
    const { data } = await supabase.auth.getUser();
    if (!data?.user) throw new Error("Sign in first.");
    return data.user.id;
  };
  return {
    list: () => must(supabase.from(table).select(FIELDS).eq("project", project).order("created_at", { ascending: false })),
    insert: (rows) => must(supabase.from(table).insert(rows).select(FIELDS)),
    update: (id, fields) => must(supabase.from(table).update(fields).eq("id", id).select(FIELDS).single()),
    remove: (ids) => must(supabase.from(table).delete().in("id", ids)),
    restore: (row) => must(supabase.from(table).insert(row).select(FIELDS).single()),
    async countWaiting() {
      const { count, error } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("project", project).in("status", ["built", "ask"]);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async upload(blob, mime) {
      const path = `${await userId()}/${crypto.randomUUID()}.${audioExt(mime)}`;
      await must(supabase.storage.from(bucket).upload(path, blob, { contentType: String(mime).split(";")[0] || "audio/mp4" }));
      return path;
    },
    removeAudio: (paths) => must(supabase.storage.from(bucket).remove(paths)),
    audioUrl: async (path) => (await must(supabase.storage.from(bucket).createSignedUrl(path, 600))).signedUrl,
    async write(body) {
      const { data, error } = await supabase.functions.invoke(fn, { body: { action: "feedback", ...body } });
      if (error) {
        let message = error.message;
        try { message = (await error.context.json()).error || message; } catch (err) { /* keep the plain message */ }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      return data;
    },
  };
}

// 2. A plain web address that keeps the notes (an app with no database of its own, or one that
//    keeps everything on Michael's own computer). `key` is sent with every call when the address needs one.
export function httpBackend(base, { project, key = "", credentials = "same-origin" } = {}) {
  const url = (path, query = {}) => `${base.replace(/\/$/, "")}${path}?${new URLSearchParams({ project, ...query })}`;
  const call = async (method, path, { query, json, blob, mime } = {}) => {
    const headers = { ...(key ? { "X-Punch-Key": key } : {}), ...(json ? { "Content-Type": "application/json" } : {}), ...(blob ? { "Content-Type": String(mime).split(";")[0] || "audio/mp4" } : {}) };
    const res = await fetch(url(path, query), { method, headers, credentials, body: json ? JSON.stringify(json) : blob });
    if (!res.ok) {
      let message = `It answered ${res.status}.`;
      try { message = (await res.json()).error || message; } catch (err) { /* keep the plain message */ }
      throw new Error(message);
    }
    return res;
  };
  const data = async (...args) => (await call(...args)).json();
  return {
    list: () => data("GET", "/notes"),
    insert: (rows) => data("POST", "/notes", { json: { rows } }),
    update: (id, fields) => data("PATCH", "/notes", { query: { id }, json: { fields } }),
    remove: (ids) => data("DELETE", "/notes", { query: { ids: ids.join(",") } }),
    restore: (row) => data("POST", "/notes", { json: { rows: [row], restore: true } }).then((rows) => rows[0]),
    countWaiting: async () => (await data("GET", "/waiting")).count ?? 0,
    upload: async (blob, mime) => (await data("POST", "/audio", { query: { ext: audioExt(mime) }, blob, mime })).path,
    removeAudio: (paths) => data("DELETE", "/audio", { query: { paths: paths.join(",") } }),
    audioUrl: async (path) => URL.createObjectURL(await (await call("GET", "/audio", { query: { path } })).blob()),
    write: (body) => data("POST", "/write", { json: body }),
  };
}
