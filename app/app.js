"use strict";
/*
 * Car Doctor - browser app.
 *
 * Sections:
 *   1. Text cleaning (copied from model/train.py)
 *   2. Prediction (the Naive Bayes math)
 *   3. Storage (localStorage helpers)
 *   4. App UI (chat, codes, reminders, log and vehicle tabs)
 *
 * More features (vehicle problems, symptom picker, dial, dash lights,
 * roadside help) live in features.js.
 *
 * tests/check.py loads everything ABOVE the "===== STORAGE =====" line in
 * Node to make sure the browser gives the same answers as Python. Keep
 * sections 1 and 2 free of any browser-only code (no window/document).
 */

// ===========================================================================
// 1. Text cleaning
// !!! KEEP IN SYNC: STOPWORDS, SYNONYM_GROUPS, stem() and tokenize() must
// match model/train.py exactly. tests/check.py fails if they drift apart.
// ===========================================================================

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "at", "for",
  "with", "is", "it", "its", "it's", "this", "that", "my", "me", "i", "im",
  "we", "you", "your", "he", "she", "they", "them", "our", "was", "be",
  "been", "are", "am", "so", "just", "like", "kind", "sort", "really",
  "very", "some", "there", "has", "have", "had", "got", "get", "gets",
  "car", "truck", "vehicle", "pickup", "chevy", "silverado", "thing",
  "also", "then", "now", "pretty", "bit", "little", "kinda", "lot",
  "when", "from", "every", "time", "all", "up", "after", "while", "goes",
  "go", "going", "one", "does", "doesnt", "will",
  // Vague words that say nothing about the cause ("weird noise").
  "weird", "strange", "funny", "odd", "something", "wrong", "problem",
  "problems", "issue", "issues", "acting",
  // Filler that says nothing about the cause ("can you tell me what").
  "can", "cant", "could", "hear", "try", "trying", "tried", "make", "makes",
  "making", "seem", "seems", "theres", "lately", "today", "please", "help",
  "tell", "know", "think", "what", "why", "how", "do", "did", "would",
  "should", "want", "if",
]);

const SYNONYM_GROUPS = {
  shake: ["shake", "shakes", "shaking", "shaky", "vibrate", "vibrates",
    "vibrating", "vibration", "vibrations", "wobble", "wobbles",
    "wobbling", "shudder", "shudders", "shuddering", "shimmy",
    "shimmies", "jitter", "pulsate", "pulsates", "pulsing",
    "pulsating", "pulses", "pulse"],
  noise: ["noise", "noises", "noisy", "sound", "sounds"],
  squeal: ["squeal", "squeals", "squealing", "squeak", "squeaks",
    "squeaking", "squeaky", "screech", "screeches", "screeching",
    "chirp", "chirps", "chirping"],
  click: ["click", "clicks", "clicking", "clicked"],
  grind: ["grind", "grinds", "grinding"],
  hum: ["hum", "hums", "humming", "drone", "droning", "roar", "roars",
    "roaring", "growl", "growls", "growling"],
  whine: ["whine", "whines", "whining", "whir", "whirs", "whirring",
    "whirr"],
  tick: ["tick", "ticks", "ticking", "tap", "taps", "tapping", "ticky"],
  clunk: ["clunk", "clunks", "clunking", "thump", "thumps", "thumping",
    "thud", "thuds", "bang", "bangs", "banging", "clank", "clanks",
    "clanking", "clunky"],
  brake: ["brake", "brakes", "braking", "braked"],
  start: ["start", "starts", "starting", "started", "startup"],
  crank: ["crank", "cranks", "cranking", "cranked"],
  leak: ["leak", "leaks", "leaking", "leaked", "leaky", "puddle",
    "puddles", "drip", "drips", "dripping", "spot", "spots"],
  smell: ["smell", "smells", "smelling", "odor", "odors", "stink",
    "stinks"],
  stall: ["stall", "stalls", "stalling", "stalled", "die", "dies",
    "died", "dying"],
  hot: ["hot", "overheat", "overheats", "overheating", "overheated",
    "heats", "temp", "temperature"],
  highway: ["highway", "freeway", "interstate", "hwy"],
  turn: ["turn", "turns", "turning", "turned"],
  idle: ["idle", "idles", "idling", "idled"],
  misfire: ["misfire", "misfires", "misfiring", "miss", "misses",
    "missing", "skipping", "skips"],
  hesitate: ["hesitate", "hesitates", "hesitation", "hesitating", "bog",
    "bogs", "bogging", "stumble", "stumbles", "stumbling"],
  // Words for newer problems (screens, turbos, 4WD, leaks inside, rust...).
  screen: ["screen", "screens", "display", "displays", "touchscreen", "monitor"],
  radio: ["radio", "radios", "stereo", "infotainment", "headunit"],
  phone: ["phone", "phones", "bluetooth", "carplay"],
  turbo: ["turbo", "turbos", "turbocharger", "turbocharged", "boost", "boosting", "boosted", "underboost", "overboost", "spool", "spools"],
  whistle: ["whistle", "whistles", "whistling", "siren", "whoosh", "whooshing"],
  "4wd": ["4wd", "4x4", "awd", "4hi", "4lo", "ptu"],
  speedometer: ["speedometer", "speedometers", "speedo", "tachometer", "tach", "odometer"],
  coolant: ["coolant", "antifreeze"],
  fob: ["fob", "fobs", "keyfob", "remote"],
  wet: ["wet", "damp", "soaked", "soggy", "moist", "drenched"],
  rain: ["rain", "rains", "raining", "rained", "rainy", "storm", "storms"],
  rust: ["rust", "rusty", "rusted", "rusting", "rot", "rotted", "rotting"],
  regen: ["regen", "regens", "regenerating", "regeneration"],
  hybrid: ["hybrid", "hybrids", "ev", "evs", "phev", "prius"],
  sag: ["sag", "sags", "sagging", "saggy"],
  judder: ["judder", "judders", "juddering"],
};

// Flip the groups into one lookup table: variant -> canonical word.
const SYNONYMS = new Map();
for (const [canonical, variants] of Object.entries(SYNONYM_GROUPS)) {
  for (const variant of variants) SYNONYMS.set(variant, canonical);
}

// Very light stemming: chop common endings so "leaking" ~ "leak" and
// "rattling" ~ "rattle".
function stem(word) {
  if (word.endsWith("ing") && word.length > 5) word = word.slice(0, -3);
  else if (word.endsWith("ed") && word.length > 4) word = word.slice(0, -2);
  else if (word.endsWith("s") && word.length > 3 && !word.endsWith("ss")) word = word.slice(0, -1);
  // Drop a final "e" so "rattle"/"rattling" and "drive"/"driving" match.
  if (word.endsWith("e") && word.length > 4) word = word.slice(0, -1);
  return word;
}

// Sentence -> words plus word pairs ("grind", "brake", "grind_brake").
function tokenize(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const cleaned = [];
  for (const word of words) {
    if (STOPWORDS.has(word)) continue;
    cleaned.push(SYNONYMS.has(word) ? SYNONYMS.get(word) : stem(word));
  }
  const bigrams = [];
  for (let i = 0; i < cleaned.length - 1; i++) bigrams.push(cleaned[i] + "_" + cleaned[i + 1]);
  return cleaned.concat(bigrams);
}

// ===========================================================================
// 2. Prediction
// ===========================================================================

let MODEL = null; // filled from model.json

/*
 * Naive Bayes scoring, same math scikit-learn uses:
 *   score(problem) = log P(problem) + sum over words of count * log P(word | problem)
 * Then add any boosts (e.g. +3 for a matching trouble code) and turn the
 * scores into percentages with softmax.
 */
function predict(text, boosts = {}) {
  const counts = new Map();
  let recognized = 0;
  let known = 0; // single words recognized (not word pairs), for howSure
  for (const token of tokenize(text)) {
    const index = MODEL.vocab[token];
    if (index === undefined) continue;
    counts.set(index, (counts.get(index) || 0) + 1);
    recognized++;
    if (!token.includes("_")) known++;
  }

  const scores = MODEL.classes.map((label, c) => {
    let score = MODEL.class_log_prior[c];
    // Words this problem never saw share one "unseen" score (see train.py).
    const row = MODEL.feature_log_prob[c];
    const unseen = MODEL.unseen_log_prob[c];
    for (const [index, count] of counts) score += count * (row[index] ?? unseen);
    return score + (boosts[label] || 0);
  });

  // Softmax: subtract the max first so Math.exp doesn't overflow.
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const ranked = MODEL.classes
    .map((label, c) => ({ label, prob: exps[c] / total }))
    .sort((a, b) => b.prob - a.prob);
  return { ranked, recognized, known };
}

// How sure we really are. Naive Bayes scores run high, so train.py measures
// how often a top guess with each score was really right (on sentences the
// model never saw, whole and cut short) and saves that curve in model.json.
// Descriptions with 1-2, 3-4 and 5+ known words each get their own curve.
// Never shown above 97%: a guess from symptoms is never certain.
const MAX_SURE = 0.97;
function howSure(prob, known) {
  const table = MODEL.calibration[known <= 2 ? "two" : known <= 4 ? "few" : "many"];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    const [x0, y0] = table[i - 1];
    if (prob <= x1) return Math.min(MAX_SURE, y0 + ((prob - x0) / (x1 - x0)) * (y1 - y0));
  }
  return MAX_SURE;
}

// Finds trouble codes like P0300 in a message.
function findCodes(text) {
  return [...new Set(text.toUpperCase().match(/\b[PBCU][0-9][0-9A-F]{3}\b/g) || [])];
}

// ===== STORAGE =====
// Everything below here uses the browser. localStorage can throw in private
// mode or when full, so every read and write is wrapped in try/catch.

const KEYS = {
  profile: "cardoctor.profile",
  log: "cardoctor.log",
  training: "cardoctor.training",
  theme: "cardoctor.theme",
  reminders: "cardoctor.reminders",
  pending: "cardoctor.lastGuess",
  installHint: "cardoctor.installHint",
  state: "cardoctor.state",
  session: "cardoctor.session", // the last diagnosis, so closing the app doesn't lose it
  lastBackup: "cardoctor.lastBackup",
};

// Reads saved data. If it's missing, damaged, or the wrong shape (say, from
// an older version), the fallback is used so the app never breaks.
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    if (Array.isArray(fallback)) return Array.isArray(value) ? value.filter((x) => x && typeof x === "object") : fallback;
    if (fallback && typeof fallback === "object") return value && typeof value === "object" && !Array.isArray(value) ? value : fallback;
    return value;
  } catch (err) {
    return fallback;
  }
}

const MAX_SAVED = 1000; // newest entries kept, so storage never fills up

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (key === KEYS.profile || key === KEYS.log || key === KEYS.reminders) keepDataSafe();
    return true;
  } catch (err) {
    // Usually the phone's storage is full. Say so instead of failing quietly.
    if (typeof toast === "function") toast("Couldn't save that: this phone's storage may be full. Free up some space, then try again.", { long: true });
    return false;
  }
}

// Ask the browser not to clear Car Doctor's data on its own (it can when space runs low,
// or when a site hasn't been opened for a while). Asked once, the first time something
// worth keeping is saved. The browser decides; most just say yes or no quietly.
let askedToKeep = false;
function keepDataSafe() {
  if (askedToKeep) return;
  askedToKeep = true;
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persisted().then((yes) => (yes ? true : navigator.storage.persist())).catch(() => {});
    }
  } catch (err) { /* not supported: backups still work */ }
}

function forget(key) {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    /* nothing to do */
  }
}

// ===========================================================================
// 4. App UI
// ===========================================================================

let CAUSES = {};
let CODES = {};
let GUIDES = {};
let SPECS = null;

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

// Tiny helper to build elements. Text always goes in as textContent, never
// as HTML, so nothing a user types can inject code.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

// An icon from the <svg> sprite in index.html (decorative only).
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

// ---------- Toasts and errors ----------
// A small message above the tab bar, with an optional button (like Undo). The box is in
// index.html from the start so screen readers announce it. The timer waits while the
// toast has focus or a finger/mouse on it, so Undo is never snatched away.
let toastTimer = 0;
let toastMs = 0;
function toast(message, { action = null, onAction = null, long = false } = {}) {
  const box = document.getElementById("appToast");
  if (!box) return;
  clearTimeout(toastTimer);
  box.replaceChildren(el("span", { class: "app-toast-text" }, message),
    action ? el("button", { class: "app-toast-action", type: "button", onclick: () => { hideToast(); onAction(); } }, action) : null);
  box.inert = false;
  box.classList.remove("show");
  void box.offsetWidth; // restart the slide-in
  box.classList.add("show");
  toastMs = action ? 10000 : long ? 7000 : 3500;
  toastTimer = setTimeout(hideToast, toastMs);
  if (!box.dataset.wired) {
    box.dataset.wired = "1";
    const holdOn = () => clearTimeout(toastTimer);
    const letGo = () => { clearTimeout(toastTimer); if (box.classList.contains("show")) toastTimer = setTimeout(hideToast, 4000); };
    box.addEventListener("focusin", holdOn);
    box.addEventListener("pointerenter", holdOn);
    box.addEventListener("focusout", letGo);
    box.addEventListener("pointerleave", letGo);
  }
}
function hideToast() {
  const box = document.getElementById("appToast");
  if (!box) return;
  clearTimeout(toastTimer);
  box.classList.remove("show");
  box.inert = true; // its button leaves the Tab order once it's gone
}

// Anything unexpected from our own code: say so once, with a way out, instead of a frozen screen.
let errorShown = false;
function onAppError(event) {
  const ours = (text) => typeof text === "string" && text.includes(location.origin);
  if (event.type === "unhandledrejection") {
    const reason = event.reason;
    if (!reason || !ours(reason.stack)) return; // a browser add-on or a cancelled share, not a broken screen
  } else if (event.filename && !ours(event.filename)) {
    return;
  }
  if (errorShown) return;
  errorShown = true;
  toast("Something went wrong. Tap Reload to fix it. What you saved should still be there.", { action: "Reload", onAction: () => location.reload() });
}
window.addEventListener("error", onAppError);
window.addEventListener("unhandledrejection", onAppError);

// Today's date as YYYY-MM-DD in the phone's own time zone (not UTC).
function localDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, REDUCED_MOTION.matches ? 0 : ms));

// Severity in plain words: what the driver should do.
const SEVERITY = {
  low: { cls: "safe", text: "Safe to drive" },
  medium: { cls: "soon", text: "Get checked soon" },
  high: { cls: "soon", text: "Get checked soon" },
  critical: { cls: "stop", text: "Stop driving" },
};
// How hard the fix is, in words a beginner understands.
const DIY = { Easy: "Easy DIY fix", Medium: "DIY if you're handy", Hard: "Hard: shop recommended", Shop: "Needs a shop" };

function severityBadge(severity) {
  const s = SEVERITY[severity] || SEVERITY.medium;
  return el("span", { class: "sev " + s.cls }, s.text);
}

// ---------- Plain-English glossary ----------
// Car words and measurements (rotor, 12.6V, psi...) become tappable buttons.
// Tapping one shows a simple explanation right below. Words come from
// glossary.json: "match" lists plain words, "regex" handles measurements.
let GLOSSARY = [];
let GLOSSARY_RE = null;

function buildGlossary(entries) {
  GLOSSARY = entries;
  const escape = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = [];
  const owners = []; // which glossary entry each regex group belongs to
  entries.forEach((e, i) => {
    if (e.regex) { parts.push(e.regex); owners.push(i); }
  });
  // Longest words first so "brake pads" wins over "pads".
  const words = [];
  entries.forEach((e, i) => (e.match || []).forEach((w) => words.push([w, i])));
  words.sort((a, b) => b[0].length - a[0].length);
  for (const [w, i] of words) { parts.push(`\\b${escape(w)}\\b`); owners.push(i); }
  GLOSSARY_RE = { re: new RegExp(parts.map((part) => `(${part})`).join("|"), "gi"), owners };
}

// Returns the text with known terms turned into tappable buttons. `seen`
// makes each term tappable only the first time it appears in a card.
function explain(text, seen = new Set()) {
  const frag = document.createDocumentFragment();
  if (!text) return frag;
  if (!GLOSSARY_RE) { frag.append(text); return frag; }
  let last = 0;
  for (const m of text.matchAll(GLOSSARY_RE.re)) {
    const group = m.findIndex((g, k) => k > 0 && g !== undefined);
    const entry = GLOSSARY[GLOSSARY_RE.owners[group - 1]];
    if (!entry || seen.has(entry.term)) continue;
    seen.add(entry.term);
    frag.append(text.slice(last, m.index),
      el("button", { class: "term", type: "button", "data-term": entry.term, "aria-expanded": "false" }, m[0]));
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  return frag;
}

// Opens or closes the explanation under a tapped term.
function toggleTerm(btn) {
  const host = btn.closest("li, p") || btn.parentElement;
  const open = host.querySelector(":scope > .tip");
  const sameTerm = open && open.dataset.term === btn.dataset.term;
  if (open) {
    open.remove();
    host.querySelectorAll('.term[aria-expanded="true"]').forEach((b) => b.setAttribute("aria-expanded", "false"));
  }
  if (sameTerm) return;
  const entry = GLOSSARY.find((g) => g.term === btn.dataset.term);
  if (!entry) return;
  host.append(el("span", { class: "tip", role: "note", "data-term": entry.term },
    el("strong", {}, entry.term + ": "), entry.text));
  btn.setAttribute("aria-expanded", "true");
}

// ---------- Theme ----------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById("themeToggle");
  const next = theme === "dark" ? "light" : "dark";
  btn.setAttribute("aria-label", `Switch to ${next} mode`);
  btn.replaceChildren(icon(theme === "dark" ? "sun" : "moon"));
  document.querySelector('meta[name="theme-color"]').setAttribute("content", theme === "dark" ? "#0b0f14" : "#f2f5fa");
}

// ---------- Tabs ----------
const TAB_ORDER = ["chat", "codes", "reminders", "log", "vehicle"];
let currentTab = "chat";

function showTab(name, { focus = false } = {}) {
  const from = TAB_ORDER.indexOf(currentTab);
  const to = TAB_ORDER.indexOf(name);
  for (const btn of document.querySelectorAll(".tabbar button")) {
    const active = btn.dataset.tab === name;
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    const panel = document.getElementById("tab-" + btn.dataset.tab);
    panel.hidden = !active;
    panel.classList.remove("enter-left", "enter-right");
    if (active && from !== to) {
      void panel.offsetWidth; // restart the slide animation
      panel.classList.add(to > from ? "enter-right" : "enter-left");
    }
  }
  currentTab = name;
  document.body.dataset.tab = name; // the Vehicle tab hides the vehicle card (it's right there)
  if (typeof moveTabIndicator === "function") moveTabIndicator();
  document.getElementById("composer").hidden = name !== "chat";
  const main = document.getElementById("main");
  main.scrollTop = 0;
  if (name === "chat") scrollChat();
  if (focus) document.getElementById("tabbtn-" + name).focus();
}

// ---------- Chat ----------
const STARTERS = ["Grinding noise", "Check engine light", "Won't start"];

// Follow-up chips. "keys" are tokens that mean the user already said it.
const DETAILS = [
  { text: "When braking", keys: ["brake"] },
  { text: "When turning", keys: ["turn"] },
  { text: "At highway speed", keys: ["highway", "mph"] },
  { text: "At idle", keys: ["idle"] },
  { text: "When starting", keys: ["start", "crank"] },
  { text: "Over bumps", keys: ["bump"] },
  { text: "When accelerating", keys: ["accelerat", "accelerate", "acceleration", "gas"] },
  { text: "Only when cold", keys: ["cold"] },
];

const session = { messages: [], shown: [], resultNode: null, done: false, busy: false, asked: new Set(), followups: 0, excluded: new Set(), last: null };

function sessionText() {
  return session.messages.join(" ");
}

// Scrolls to the newest message, or to the top of `node` (used for result
// cards so the diagnosis title is what you see first).
function offsetWithin(node, ancestor) {
  let y = 0;
  for (let n = node; n && n !== ancestor; n = n.offsetParent) y += n.offsetTop;
  return y;
}

function scrollChat(node) {
  const main = document.getElementById("main");
  requestAnimationFrame(() => {
    // offsetTop ignores the pop-in animation's transform, so the card's top
    // line never ends up hidden under the header.
    const top = node ? offsetWithin(node, main) - 12 : main.scrollHeight;
    main.scrollTo({ top, behavior: REDUCED_MOTION.matches ? "auto" : "smooth" });
  });
}

// Works with no signal: say so when the phone goes offline, so nobody thinks it broke.
function watchConnection() {
  const note = document.getElementById("offlineNote");
  const update = () => { note.hidden = navigator.onLine; };
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  update();
}

// One-time tip: add the app to the home screen so it opens like an app, even offline.
function installHint() {
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (standalone || load(KEYS.installHint, false) === true) return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const steps = ios
    ? "In Safari, tap the Share button (square with an arrow), then \u201cAdd to Home Screen\u201d."
    : "In Chrome, tap the \u22ee menu, then \u201cAdd to Home screen\u201d or \u201cInstall app\u201d.";
  const node = addMsg("bot", el("p", {}, el("strong", {}, "Tip: keep Car Doctor on your home screen. "),
    "It opens like an app and works with no signal, like a mechanic in your glovebox."),
  el("p", { class: "fineprint" }, steps),
  chipRow(["Got it"], () => { save(KEYS.installHint, true); node.remove(); }));
}

function addMsg(who, ...children) {
  const node = el("div", { class: "msg " + who }, ...children);
  document.getElementById("chat").append(node);
  scrollChat(who === "result" ? node : null);
  return node;
}

function chipRow(labels, onPick) {
  return el("div", { class: "chips" },
    ...labels.map((label) => el("button", { class: "chip", type: "button", onclick: () => onPick(label) }, label)));
}

function vehicleName() {
  const p = load(KEYS.profile, {});
  return [p.year, p.make, p.model].filter(Boolean).join(" ");
}

function resetSession() {
  document.getElementById("chat").replaceChildren();
  session.messages = [];
  session.shown = [];
  session.resultNode = null;
  session.done = false;
  session.asked = new Set();
  session.followups = 0; // taps after the first description; capped so it never feels like a quiz
  session.excluded = new Set(); // causes the user said it's not
  session.skipQuestions = false;
  session.last = null;
  session.askedMore = false;
  stopSound();
}

function welcome() {
  resetSession();
  // "Welcome back! Last time I guessed ... Did I get it right?" and/or "Pick up where you left off?"
  const checkIn = checkInBubble();
  const saved = savedSession();
  if (checkIn) {
    addMsg("bot", checkIn);
    // Same guess: offer to see the full answer again right inside the check-in.
    if (saved && saved.label === load(KEYS.pending, {}).label) {
      checkIn.append(el("button", { class: "linklike", type: "button", onclick: () => resumeSession(saved) }, "See that answer again"));
    }
  }
  if (saved && !(checkIn && saved.label === load(KEYS.pending, {}).label)) {
    addMsg("bot", resumeBubble(saved));
  }
  const name = vehicleName();
  const hello = addMsg("bot",
    el("p", { class: "lead" }, name ? `What's going on with your ${name}?` : "What's going on with your vehicle?"),
    el("p", {}, "Tap what you notice, or type it in your own words. No car know-how needed, and it works with no signal."),
    pickerTiles(),
    el("p", { class: "fineprint" }, "Or type it, like \"it grinds when I stop\". Quick picks:"),
    chipRow(STARTERS, sendMessage),
    el("p", { class: "fineprint" }, "Guidance only, not a professional diagnosis. If it feels unsafe, don't drive it."));
  const due = dueReminders();
  if (due.length) {
    const r = due[0];
    addMsg("bot", el("p", {}, el("strong", {}, "Heads up: "), `${r.title} is ${reminderStatus(r).text.toLowerCase()}.`),
      chipRow(["Open reminders"], () => showTab("reminders")));
  }
  installHint();
  // Start at the very top so the greeting isn't cut off under the header.
  requestAnimationFrame(() => { document.getElementById("main").scrollTop = 0; });
}

// "New problem": start fresh and stop offering to pick the old one back up.
function startOver() {
  forget(KEYS.session);
  welcome();
}

// ---------- Pick up where you left off ----------
// The last diagnosis is kept (words only) so closing the app, a call, or a reload
// doesn't lose it. Kept for a week, until "That was it" or "New problem".
const RESUME_DAYS = 7;
function keepSession() {
  save(KEYS.session, {
    messages: session.messages.slice(-12),
    shown: session.shown.slice(-12),
    excluded: [...session.excluded].slice(-12),
    label: session.last,
    at: Date.now(),
  });
}
function savedSession() {
  const s = load(KEYS.session, null);
  const strings = (a) => Array.isArray(a) && a.every((x) => typeof x === "string" && x.length <= 600);
  if (!s || !strings(s.messages) || !s.messages.length || !strings(s.shown) || !strings(s.excluded || [])) return null;
  if (!(Date.now() - s.at < RESUME_DAYS * 86400000) || !Object.hasOwn(CAUSES, s.label)) return null;
  return s;
}
function resumeBubble(s) {
  const box = el("div", { class: "resume" });
  box.append(
    el("p", { class: "lead" }, "Pick up where you left off?"),
    el("p", {}, "Last time: ", el("strong", {}, CAUSES[s.label].name), ` (${prettyAgo(s.at)}).`),
    el("div", { class: "btn-row" },
      el("button", { class: "btn primary", type: "button", onclick: () => resumeSession(s) }, "Show it again"),
      el("button", { class: "btn", type: "button", onclick: () => {
        forget(KEYS.session);
        box.closest(".msg")?.remove();
        document.getElementById("main").focus({ preventScroll: true }); // keep focus in the chat, no keyboard pop-up
      } }, "Dismiss")));
  return box;
}
function prettyAgo(at) {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
function resumeSession(s) {
  if (!MODEL || session.busy) return;
  resetSession();
  session.messages = s.messages.slice();
  session.shown = s.shown.slice();
  session.excluded = new Set((s.excluded || []).filter((k) => Object.hasOwn(CAUSES, k)));
  session.skipQuestions = true; // they already answered; go straight to the result
  session.askedMore = true;
  for (const said of session.shown) addMsg("user", said);
  showResults(predict(sessionText(), computeBoosts()));
}

// Shows the "thinking" dots, then removes them.
async function thinking(ms) {
  const dots = addMsg("bot", el("span", { class: "sr-only" }, "Thinking…"));
  dots.classList.add("typing");
  dots.append(el("span", { "aria-hidden": "true" }), el("span", { "aria-hidden": "true" }), el("span", { "aria-hidden": "true" }));
  await wait(ms);
  dots.remove();
}

// Extra weight on top of the model's own scores:
//   +3 for a cause tied to a trouble code you typed,
//   a little for problems your vehicle is known for,
//   a little for problems you've confirmed before with similar words.
function computeBoosts() {
  const boosts = vehicleBoosts();
  for (const label of session.excluded) boosts[label] = -50; // ruled out with "Not that"
  for (const code of findCodes(sessionText())) {
    const info = CODES[code];
    if (info && info.related) boosts[info.related] = (boosts[info.related] || 0) + 3;
  }
  for (const [label, extra] of Object.entries(personalMatch(sessionText()).boosts)) {
    boosts[label] = (boosts[label] || 0) + extra;
  }
  return boosts;
}

// `shown` is what appears in the chat bubble when it differs from the words
// sent to the model (e.g. a picked option or a quick-question answer).
async function sendMessage(text, shown) {
  text = text.trim();
  if (!text || !MODEL || session.busy) return;
  session.busy = true;
  for (const old of document.querySelectorAll("#chat .resume")) old.closest(".msg")?.remove(); // a new problem replaces the old offer
  addMsg("user", shown || text);
  session.messages.push(text);
  session.shown.push(shown || text);

  document.body.classList.add("thinking"); // circuits light up while it "thinks"
  await thinking(650);
  document.body.classList.remove("thinking");

  // Explain any codes in this message.
  const newCodes = findCodes(text);
  if (newCodes.length) {
    addMsg("bot", ...newCodes.map((code) => {
      const info = CODES[code];
      return el("p", { class: "code-chip" }, el("strong", {}, code), info ? info.title : decodeCode(code));
    }));
  }

  // Check the new message on its own: earlier messages shouldn't hide that
  // the model understood nothing in this one.
  const understood = predict(text).recognized > 0 || newCodes.some((code) => CODES[code]);
  if (!understood) {
    session.messages.pop(); // don't keep text the model can't use
    session.shown.pop();
    const node = addMsg("bot", el("p", {}, "I didn't catch any symptoms there. What do you notice? Tap one, or describe what you hear, feel or smell."),
      pickerTiles(),
      el("p", { class: "fineprint" }, "For example: \"squeal when I start it on cold mornings\"."));
    scrollChat(node);
    session.busy = false;
    return;
  }
  // Too little to go on ("a weird noise")? A good mechanic asks before
  // guessing, so ask once with tappable choices instead of showing a guess.
  if (!session.askedMore && specificWords(sessionText()) === 0 && !findCodes(sessionText()).some((code) => CODES[code])) {
    session.askedMore = true;
    askForMore(tokenize(sessionText()));
    session.busy = false;
    return;
  }
  showResults(predict(sessionText(), computeBoosts()));
  session.busy = false;
}

// Words that say what kind of problem, but not which one ("noise", "shake").
const BROAD_WORDS = new Set(["noise", "smell", "light", "shake", "leak", "make", "drive", "run", "come", "happen", "doing", "loud",
  "sometime", "start", "car", "vehicle", "engine", "ther", "seem", "keep", "new", "old", "today", "lately"]);
function specificWords(text) {
  return new Set(tokenize(text).filter((t) => !t.includes("_") && MODEL.vocab[t] !== undefined && !BROAD_WORDS.has(t))).size;
}

// A quick-question answer. "No / not sure" answers add no words; we just
// re-score so the next question (if any) can show.
async function answerQuestion(label, words) {
  if (words) { sendMessage(words, label); return; }
  if (session.busy) return;
  session.busy = true;
  addMsg("user", label);
  await thinking(400);
  showResults(predict(sessionText(), computeBoosts()));
  session.busy = false;
}

// Shown as a whole percent. `known` = recognized words (see howSure).
const percent = (prob, known) => Math.max(1, Math.round(howSure(prob, known) * 100));

function gauge(prob, known) {
  const pct = percent(prob, known);
  const fill = el("span", { class: "gauge-fill" });
  // Animate from 0 to the value (CSSOM style is allowed by the CSP).
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = Math.max(2, pct) + "%"; }));
  return el("div", { class: "gauge" },
    el("div", { class: "gauge-track", role: "img", "aria-label": `${pct}% match` }, fill),
    el("span", { class: "gauge-num", "aria-hidden": "true" }, pct + "%"));
}

function lookupCause(label) {
  return Object.hasOwn(CAUSES, label) ? CAUSES[label] : { name: String(label), severity: "medium", diy: "Shop", summary: "", checks: [] };
}

// "What's going on" and "Can I drive it?" in everyday words.
function plainBlock(cause, seen) {
  return el("div", { class: "plain" },
    el("h3", { class: "q" }, "What's going on"),
    el("p", {}, explain(cause.plain || cause.summary, seen)),
    cause.drive ? el("h3", { class: "q" }, "Can I drive it?") : null,
    cause.drive ? el("p", {}, explain(cause.drive, seen)) : null);
}

// "Common on your 2005 Chevy Silverado: ..." when the vehicle is known for it.
function knownOnVehicle(label) {
  const p = load(KEYS.profile, {});
  const hits = vehicleIssues(p).filter((i) => i.c === label);
  if (!hits.length) return null;
  return el("div", { class: "known" },
    el("p", { class: "eyebrow" }, `Common on your ${[p.year, canonicalMake(p.make), p.model].join(" ")}`),
    ...hits.map((h) => el("p", {}, el("strong", {}, h.t + ": "), h.w)));
}

function showResults(result) {
  // Older result cards stay in the chat but lose their buttons.
  if (session.resultNode) {
    const old = session.resultNode.querySelector(".actions");
    if (old) old.remove();
  }

  const top = result.ranked.filter((g, i) => i === 0 || g.prob >= 0.05).slice(0, 3);
  const best = top[0];
  const sure = howSure(best.prob, result.known);

  // Don't jump to conclusions: when unsure and a question can tell the
  // guesses apart, ask it first instead of showing a guess we may take back.
  const question = pickQuestion(top, specificWords(sessionText()));
  if (question && sure < 0.85 && !session.skipQuestions) {
    const node = addMsg("bot",
      el("p", {}, session.asked.size ? "Thanks. One more so I get it right:" : "Before I guess, a quick question so I don't jump to conclusions:"),
      questionBlock(question),
      el("button", { class: "linklike skip-q", type: "button", onclick: () => {
        session.skipQuestions = true;
        node.remove();
        showResults(predict(sessionText(), computeBoosts()));
      } }, "Skip the questions and show my best guess"));
    scrollChat(node);
    return;
  }

  const cause = lookupCause(best.label);
  const guide = Object.hasOwn(GUIDES, best.label) ? GUIDES[best.label] : {};
  const card = el("article", { class: "result-card", "aria-label": "Diagnosis: " + cause.name });

  if (cause.severity === "critical") {
    card.append(el("div", { class: "stop-banner", role: "alert" }, "⚠️ Don't drive until it's checked."));
  } else {
    // Safety first: never hide a dangerous possibility behind a milder guess.
    const danger = result.ranked.slice(1).find((g) => g.prob >= 0.05 && lookupCause(g.label).severity === "critical");
    if (danger) {
      const d = lookupCause(danger.label);
      const advice = (d.drive || "Have it checked before driving far.").replace(/^(No|Yes)[.,]\s*/, "");
      card.append(el("div", { class: "stop-banner caution", role: "alert" }, `⚠️ Can't rule out ${d.name.toLowerCase()}, which can be serious. ${advice}`));
    }
  }

  // Plain English first; the technical checks are tucked away for DIYers.
  const seen = new Set();
  card.append(el("div", { class: "result-main" },
    el("p", { class: "eyebrow" }, sure >= 0.6 ? "Most likely" : "Not sure yet · best guess"),
    el("h2", { class: "result-title" }, cause.name),
    sure < 0.6 ? el("p", { class: "unsure-note" }, "These are close, so I can't be sure from what I know. Do the check below first and look at the other possibilities. If it's still unclear, have a mechanic look before buying parts.") : null,
    el("div", { class: "badges" }, severityBadge(cause.severity), el("span", { class: "pill" }, DIY[cause.diy] || cause.diy)),
    // The first thing anyone wants to know: can I keep driving?
    cause.drive ? el("div", { class: "drive-now sev-" + cause.severity },
      el("h3", { class: "q" }, "Can I drive it?"), el("p", {}, explain(cause.drive, seen))) : null,
    // Where to look: the engine bay with this part lit (3D on capable phones, a drawing otherwise).
    window.CarDoctorBay ? window.CarDoctorBay.createBay(best.label, dial(best.prob, result.known)) : dial(best.prob, result.known),
    el("h3", { class: "q" }, "What's going on"),
    el("p", {}, explain(cause.plain || cause.summary, seen)),
    cause.todo ? el("div", { class: "next-step" }, el("h3", { class: "eyebrow" }, "What to do"), el("p", {}, explain(cause.todo, seen))) : null,
    guide.confirm ? el("div", { class: "check-first" },
      el("h3", { class: "eyebrow" }, "🔍 Check this first, before buying parts"), el("p", {}, explain(guide.confirm, seen))) : null,
    guideBlock(best.label, seen),
    techBlock(load(KEYS.profile, {}), best.label),
    CAUSE_SOUND[best.label] ? el("div", { class: "sound-row" }, soundButton(CAUSE_SOUND[best.label]),
      el("span", { class: "fineprint" }, "Hear roughly what it sounds like")) : null,
    seenBefore(best.label),
    knownOnVehicle(best.label),
    cause.signs ? el("details", { class: "more-checks signs" },
      el("summary", {}, "Other signs of this"),
      el("ul", { class: "checks" }, ...cause.signs.map((x) => el("li", {}, explain(x, seen))))) : null,
    el("details", { class: "more-checks" },
      el("summary", {}, `For DIYers: ${cause.checks.length} things to check`),
      el("p", { class: "summary" }, explain(cause.summary, seen)),
      el("ol", { class: "checks" }, ...cause.checks.map((c) => el("li", {}, explain(c, seen))))),
    el("div", { class: "share-row" },
      el("button", { class: "btn share-btn", type: "button", onclick: () => openMechanicSheet(best, top, result) },
        icon("share"), "Note for the mechanic"),
      el("span", { class: "fineprint" }, "What you noticed, any codes and these guesses, to text or show at the shop.")),
    needsPro(cause) ? el("div", { class: "pro-row" },
      el("button", { class: "btn", type: "button", onclick: () => openShopSheet(best.label) }, "📍 Find a mechanic near me"),
      cause.severity === "critical" ? el("button", { class: "btn", type: "button", onclick: openHelpSheet }, "🚨 Roadside help") : null) : null,
    el("p", { class: "fineprint" }, "Tap any underlined word for a simple explanation.")));

  // Other possibilities, collapsed.
  for (const g of top.slice(1)) {
    const c = lookupCause(g.label);
    const altSeen = new Set();
    card.append(el("details", sure < 0.6 ? { class: "alt", open: "" } : { class: "alt" },
      el("summary", {},
        el("span", { class: "alt-head" }, el("span", {}, c.name), icon("chevron")),
        gauge(g.prob, result.known)),
      el("div", { class: "alt-body" },
        el("div", { class: "badges" }, severityBadge(c.severity), el("span", { class: "pill" }, DIY[c.diy] || c.diy)),
        plainBlock(c, altSeen),
        c.todo ? el("p", {}, el("strong", {}, "What to do: "), explain(c.todo, altSeen)) : null,
        Object.hasOwn(GUIDES, g.label) ? el("p", {}, el("strong", {}, "🔍 Check: "), explain(GUIDES[g.label].confirm, altSeen)) : null,
        el("ol", { class: "checks" }, ...c.checks.map((x) => el("li", {}, explain(x, altSeen)))),
        guideBlock(g.label, altSeen))));
  }

  // Still a question left (the stick-shift one is asked even when sure, or
  // the user skipped)? Offer it under the card. Out of questions but thin?
  // Offer "when does it happen?" chips. Both count toward MAX_FOLLOWUPS.
  const usefulWords = new Set(tokenize(sessionText()).filter((t) => !t.includes("_") && MODEL.vocab[t] !== undefined));
  if (question) {
    card.append(questionBlock(question));
  } else if ((sure < 0.6 || usefulWords.size < 2) && session.followups < MAX_FOLLOWUPS) {
    const said = new Set(tokenize(sessionText()));
    const missing = DETAILS.filter((d) => !d.keys.some((k) => said.has(k))).map((d) => d.text);
    card.append(el("div", { class: "followup" },
      el("p", {}, "Not sure yet. When does it happen?"),
      missing.length ? chipRow(missing, (text) => { session.followups++; sendMessage(text); }) : null));
  }

  card.append(el("div", { class: "actions" },
    el("button", { class: "btn primary", type: "button", onclick: () => confirmCause(best.label, card) }, "✔ That was it"),
    el("button", { class: "btn", type: "button", onclick: () => ruleOut(best.label, card) }, "✖ Not that"),
    el("button", { class: "btn wide", type: "button", onclick: startOver }, "New problem"),
    el("button", { class: "linklike wide", type: "button", onclick: () => pickOther(card) }, "I already know what it was")));

  addMsg("result", card);
  session.resultNode = card;
  session.last = best.label;
  keepSession();
  rememberGuess(best.label); // so we can check in next time
  flashCircuits();
}

// ---------- Note for the mechanic ----------
function mechanicText(best, top, result) {
  const cause = lookupCause(best.label);
  const guide = Object.hasOwn(GUIDES, best.label) ? GUIDES[best.label] : {};
  return window.CarDoctorShare.mechanicNote({
    vehicle: load(KEYS.profile, {}),
    said: session.shown,
    codes: findCodes(sessionText()).map((code) => ({ code, title: CODES[code] ? CODES[code].title : decodeCode(code) })),
    best: { name: cause.name, sure: percent(best.prob, result.known), drive: cause.drive, check: guide.confirm },
    others: top.slice(1).map((g) => ({ name: lookupCause(g.label).name, sure: percent(g.prob, result.known) })),
    date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  });
}

function openMechanicSheet(best, top, result) {
  const sheet = document.getElementById("mechanicSheet");
  const text = mechanicText(best, top, result);
  const status = el("p", { class: "hint", role: "status" });
  const canShare = typeof navigator.share === "function";
  sheet.querySelector(".sheet-body").replaceChildren(
    el("h2", { class: "sheet-title", id: "mechanicTitle" }, "Note for the mechanic"),
    el("p", {}, "Text or email this to the shop, or show them this screen. It's only sent if you choose to share it."),
    el("pre", { class: "note-preview", tabindex: "0", role: "region", "aria-label": "Your note" }, text),
    el("div", { class: "btn-row" },
      canShare ? el("button", { class: "btn primary", type: "button", onclick: async () => {
        try { await navigator.share({ title: "Car Doctor notes", text }); status.textContent = ""; } catch (err) {
          if (err && err.name !== "AbortError") status.textContent = "Couldn't open sharing. Tap Copy instead.";
        }
      } }, icon("share"), "Share") : null,
      el("button", { class: canShare ? "btn" : "btn primary", type: "button", onclick: async () => {
        status.textContent = (await copyText(text)) ? "Copied. Paste it into a text or email to your mechanic." : "Couldn't copy on this browser. Press and hold the note to select it.";
      } }, "Copy")),
    status);
  openSheet(sheet);
}

function addTraining(label, text = sessionText()) {
  const list = load(KEYS.training, []);
  list.push({ label, text, date: localDate() });
  save(KEYS.training, list.slice(-MAX_SAVED));
  renderTraining();
}

function confirmCause(label, card) {
  celebrate(card);
  clearGuess();
  forget(KEYS.session);
  addTraining(label);
  session.done = true;
  const profile = load(KEYS.profile, {});
  addLogEntry({ date: localDate(), mileage: profile.mileage || "", note: `${lookupCause(label).name}: ${sessionText()}` });
  card.querySelector(".actions").remove();
  addMsg("bot", el("p", {}, "Yay! 🎉 Saved to your repair log, and I'll remember it for next time."),
    chipRow(["New problem", "Open my log"], (pick) => (pick === "New problem" ? startOver() : showTab("log"))));
}

// "Not that": rule it out and think again, instead of repeating the guess.
async function ruleOut(label, card) {
  if (session.busy) return;
  session.busy = true;
  session.excluded.add(label);
  card.querySelector(".actions")?.remove();
  addMsg("user", "Not that");
  await thinking(500);
  const many = session.excluded.size >= 3;
  addMsg("bot", el("p", {}, many
    ? `OK, that's ${session.excluded.size} ruled out. Here's my next best guess, but this one really needs hands-on eyes; a mechanic can test it properly.`
    : `OK, ruling out ${lookupCause(label).name.toLowerCase()}. Let me think again.`),
    many ? el("button", { class: "btn", type: "button", onclick: () => openShopSheet(label) }, "📍 Find a mechanic near me") : null);
  showResults(predict(sessionText(), computeBoosts()));
  session.busy = false;
}

function pickOther(card) {
  const actions = card.querySelector(".actions");
  const select = el("select", { class: "input wide", "aria-label": "What was it?" },
    el("option", { value: "" }, "What was it?"),
    ...Object.entries(CAUSES)
      .sort((a, b) => a[1].name.localeCompare(b[1].name))
      .map(([key, c]) => el("option", { value: key }, c.name)));
  const saveBtn = el("button", { class: "btn primary", type: "button", onclick: () => {
    if (!select.value) { select.focus(); return; }
    addTraining(select.value);
    clearGuess();
    forget(KEYS.session);
    session.done = true;
    actions.remove();
    addMsg("bot", el("p", {}, `Got it: ${CAUSES[select.value].name}. Saved as a training example.`),
      chipRow(["New problem"], startOver));
  } }, "Save");
  actions.replaceChildren(select, saveBtn, el("button", { class: "btn", type: "button", onclick: startOver }, "New problem"));
  select.focus();
}

// ---------- Codes tab ----------
const SYSTEMS = { P: "Powertrain (engine and transmission)", B: "Body (airbags, locks, seats)", C: "Chassis (brakes, ABS, steering, suspension)", U: "Network (computer communication)" };
const P_SUBSYSTEMS = {
  0: "Fuel and air metering, emissions",
  1: "Fuel and air metering",
  2: "Fuel and air metering (injector circuits)",
  3: "Ignition system or misfire",
  4: "Auxiliary emission controls (EGR, EVAP, catalyst)",
  5: "Vehicle speed, idle control and inputs",
  6: "Computer and output circuits",
  7: "Transmission",
  8: "Transmission",
  9: "Transmission",
  A: "Hybrid propulsion",
  B: "Hybrid propulsion",
  C: "Hybrid propulsion",
};
const POPULAR_CODES = ["P0300", "P0171", "P0420", "P0128", "P0442", "P0700"];

// For codes not in codes.json: explain what the code's letters and digits mean.
function decodeCode(code) {
  const parts = [SYSTEMS[code[0]]];
  // Second character: P0/P2 and B0/C0/U0/B3/C3/U3 are generic (SAE), 1 is
  // the manufacturer's own, P3 is shared, B2/C2/U2 are manufacturer.
  const kind = code[1];
  const generic = code[0] === "P" ? ["0", "2"] : ["0", "3"];
  if (generic.includes(kind)) parts.push("generic code (same meaning on all makes)");
  else if (code[0] === "P" && kind === "3") parts.push("mixed generic/manufacturer code");
  else parts.push("manufacturer-specific code (look up for your make)");
  if (code[0] === "P" && P_SUBSYSTEMS[code[2]]) parts.push(P_SUBSYSTEMS[code[2]]);
  return "Not in my list. " + parts.join(" · ");
}

// "p 0300" -> "P0300": uppercase, letters and digits only, 5 max.
function formatCode(raw) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}

function codesEmptyState() {
  return el("div", { class: "empty" },
    icon("code"),
    el("strong", {}, "Look up a check engine code"),
    el("p", {}, explain("When the check engine light comes on, the vehicle saves a trouble code. Most auto parts stores will read it for free with an OBD-II scanner. Type it above. Common ones:")),
    chipRow(POPULAR_CODES, (code) => {
      const input = document.getElementById("codeInput");
      input.value = code;
      lookupCode(code);
    }));
}

function lookupCode(raw) {
  const out = document.getElementById("codeResult");
  const code = formatCode(raw);
  if (!code) {
    out.replaceChildren(codesEmptyState());
    return;
  }
  if (!/^[PBCU][0-9][0-9A-F]{3}$/.test(code)) {
    out.replaceChildren(el("p", { class: "hint" }, code.length < 5
      ? `Keep typing… (${code.length}/5)`
      : "That doesn't look like a code. Codes start with P, B, C or U, then 4 characters (e.g. P0300)."));
    return;
  }
  const info = CODES[code];
  const card = el("article", { class: "card code-card", "aria-label": "Code " + code },
    el("p", { class: "code-big" }, code));
  if (info) {
    const cause = lookupCause(info.related);
    const seen = new Set();
    card.append(
      el("h2", { class: "code-title" }, info.title),
      el("div", { class: "badges" }, severityBadge(cause.severity), el("span", { class: "pill" }, "Fix: " + (DIY[cause.diy] || cause.diy))),
      el("h3", {}, "In plain English"),
      el("p", {}, explain(`The computer noticed a problem related to: ${cause.name.toLowerCase()}. ${cause.plain || ""}`, seen)),
      cause.drive ? el("p", {}, el("strong", {}, "Can I drive it? "), explain(cause.drive, seen)) : null,
      el("h3", {}, "Likely causes"),
      el("ol", { class: "checks" }, ...info.causes.map((c) => el("li", {}, explain(c, seen)))),
      el("p", { class: "fineprint" }, "Tap any underlined word for a simple explanation."));
  } else {
    card.append(el("h2", { class: "code-title" }, "Unknown code"), el("p", {}, decodeCode(code)),
      el("p", { class: "hint" }, "Search the code with your make and model, or ask a parts store to look it up."));
  }
  card.append(el("div", { class: "btn-row" },
    el("button", { class: "btn primary", type: "button", onclick: () => {
      showTab("chat");
      if (session.done) welcome(); // last problem was already answered
      sendMessage("code " + code);
    } }, "Diagnose with this code")));
  out.replaceChildren(card);
}

// ---------- Vehicle ----------
function renderProfile() {
  const p = load(KEYS.profile, {});
  const form = document.getElementById("profileForm");
  for (const name of ["year", "make", "model", "engine", "mileage"]) form.elements[name].value = p[name] || "";
  const title = [p.year, p.make, p.model].filter(Boolean).join(" ");
  const sub = [p.engine, p.mileage ? Number(p.mileage).toLocaleString() + " mi" : ""].filter(Boolean).join(" · ");
  const card = document.getElementById("vehicleCard");
  const empty = !title && !sub;
  card.classList.toggle("is-empty", empty);
  document.getElementById("vehicleTitle").textContent = empty ? "Add your vehicle" : title || "My vehicle";
  document.getElementById("vehicleSub").textContent = empty ? "For answers that fit your truck or car" : sub || "Tap to add engine and mileage";
  card.removeAttribute("aria-label"); // the visible text is the name (WCAG 2.5.3 label in name)
  if (VEHICLES) renderMyIssues();
}

// ---------- Log ----------
function addLogEntry(entry) {
  const log = load(KEYS.log, []);
  log.push({ id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), ...entry });
  save(KEYS.log, log.slice(-MAX_SAVED));
  renderLog();
}

function prettyDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function renderLog() {
  // Newest first: by date, then by when it was added.
  const log = load(KEYS.log, []).slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  const list = document.getElementById("logList");
  if (!log.length) {
    list.replaceChildren(el("li", { class: "empty" },
      icon("log"),
      el("strong", {}, "No repairs logged yet"),
      el("p", {}, "Add oil changes and fixes above, or tap \"That was it\" after a diagnosis to log it automatically.")));
    backupNudge();
    return;
  }
  list.replaceChildren(...log.map((entry) => el("li", { class: "log-item" },
    el("div", { class: "log-body" },
      el("div", { class: "log-meta" }, prettyDate(entry.date) + (entry.mileage ? " · " + Number(entry.mileage).toLocaleString() + " mi" : "")),
      el("p", { class: "log-note" }, entry.note)),
    el("button", { class: "icon-btn bare", type: "button", "aria-label": "Delete entry from " + prettyDate(entry.date), onclick: () => {
      if (!save(KEYS.log, load(KEYS.log, []).filter((e) => e.id !== entry.id))) return;
      renderLog();
      // The button is gone: keep focus on the list (no keyboard pop-up hiding the Undo).
      document.getElementById("logList").focus({ preventScroll: true });
      toast("Entry deleted.", { action: "Undo", onAction: () => {
        const now = load(KEYS.log, []);
        if (!now.some((e) => e.id === entry.id)) save(KEYS.log, [...now, entry].slice(-MAX_SAVED)); // only the deleted one comes back
        renderLog();
        document.getElementById("logList").focus({ preventScroll: true });
      } });
    } }, icon("trash")))));
  backupNudge();
}

// After a few log entries, a gentle reminder that the log only lives on this phone.
function backupNudge() {
  const spot = document.getElementById("backupNudge");
  const last = load(KEYS.lastBackup, 0);
  spot.replaceChildren();
  if (load(KEYS.log, []).length < 3 || Date.now() - last < 60 * 86400000) return;
  spot.append(el("div", { class: "backup-nudge" },
    el("p", {}, el("strong", {}, "Keep your log safe. "), last ? "It's been a while since your last backup." : "It only lives on this phone. A backup file keeps it if you clear your browser or get a new phone."),
    el("button", { class: "btn", type: "button", onclick: () => {
      showTab("vehicle");
      document.getElementById("backupTitle").scrollIntoView({ block: "start" });
      document.getElementById("saveBackup").focus({ preventScroll: true });
    } }, "Back up now")));
}

// ---------- Reminders ----------
// Common upkeep jobs, with a beginner-friendly reason and a usual interval.
const MAINTENANCE = {
  oil: { title: "Oil change", months: 6, why: "Oil keeps the engine's metal parts from grinding together. Most vehicles need it every 3,000 to 7,500 miles or about every 6 months (your owner's manual or oil sticker says exactly)." },
  tires: { title: "Tire rotation", months: 6, why: "Moving the tires to different corners makes them wear evenly so they last longer. Usually every 5,000 to 7,500 miles; many shops do it with an oil change." },
  pressure: { title: "Check tire pressure", months: 1, why: "Low tires wear out fast and waste gas. The right number is on a sticker inside the driver's door. Gas stations have free air." },
  brakes: { title: "Brake check", months: 12, why: "A quick look at how much brake pad is left. Cheap to check, expensive if you wait until it grinds." },
  battery: { title: "Battery test", months: 12, why: "Batteries usually last 3 to 5 years and tend to die on the first cold morning. Parts stores test them free." },
  airfilter: { title: "Engine air filter", months: 12, why: "A clean filter helps the engine breathe and saves gas. Usually every 12,000 to 15,000 miles; often a 5-minute, no-tools job." },
  wipers: { title: "Wiper blades", months: 12, why: "Streaky or chattering wipers make rain driving dangerous. Cheap and easy to replace at a parts store." },
  coolant: { title: "Check coolant level", months: 6, why: "Coolant keeps the engine from overheating. Check the see-through tank only when the engine is cold." },
  inspection: { title: "Inspection & registration", months: 12, why: "Most states require it yearly. Your registration sticker shows the month it's due." },
  custom: { title: "", months: 0, why: "Name it yourself below." },
};

function addMonths(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const next = new Date(y, m - 1 + n, d);
  if (next.getDate() !== d) next.setDate(0); // e.g. Jan 31 + 1 month = Feb 28
  const pad = (x) => String(x).padStart(2, "0");
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

function reminderDate(r) {
  return new Date(`${r.date}T${r.time || "09:00"}`); // local time
}

// Overdue / due soon / upcoming, by date or by mileage.
function reminderStatus(r) {
  // Count calendar days (today = 0), not 24-hour blocks.
  const [y, m, d] = r.date.split("-").map(Number);
  const today = new Date();
  const days = Math.round((new Date(y, m - 1, d) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
  const miles = Number(load(KEYS.profile, {}).mileage || 0);
  if ((r.mileage && miles && miles >= Number(r.mileage)) || reminderDate(r) < new Date()) {
    return { cls: "stop", text: "Overdue", rank: 0 };
  }
  if (days <= 0) return { cls: "soon", text: "Due today", rank: 1 };
  if (days <= 14) return { cls: "soon", text: days === 1 ? "Due tomorrow" : `Due in ${days} days`, rank: 1 };
  return { cls: "safe", text: `In ${days} days`, rank: 2 };
}

function dueReminders() {
  return load(KEYS.reminders, []).filter((r) => reminderStatus(r).rank < 2)
    .sort((a, b) => reminderDate(a) - reminderDate(b));
}

function repeatText(n) {
  return n ? (n === 1 ? "Repeats monthly" : n === 12 ? "Repeats yearly" : `Repeats every ${n} months`) : "One time";
}

// --- Calendar (.ics) ---
// The phone's own Calendar app does the alerting: the day before and at the
// chosen time, even when Car Doctor is closed.
function icsEscape(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function icsFold(line) {
  const out = [];
  while (line.length > 60) { out.push(line.slice(0, 60)); line = " " + line.slice(60); }
  out.push(line);
  return out.join("\r\n");
}

function stamp(date) {
  const pad = (x) => String(x).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
}

function reminderTitle(r) {
  const vehicle = vehicleName();
  return vehicle ? `${r.title} - ${vehicle}` : r.title;
}

function reminderDetails(r) {
  const why = MAINTENANCE[r.type] && MAINTENANCE[r.type].why;
  return [r.mileage ? `Due at ${Number(r.mileage).toLocaleString()} miles.` : "", why || "", "From Car Doctor."].filter(Boolean).join(" ");
}

function buildIcs(r) {
  const start = reminderDate(r);
  const end = new Date(start.getTime() + 30 * 60000);
  const utc = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Caylor Made Technologies//Car Doctor//EN",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${r.id}@car-doctor`, `DTSTAMP:${utc}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, // no time zone = phone's local time
    `SUMMARY:${icsEscape(reminderTitle(r))}`,
    `DESCRIPTION:${icsEscape(reminderDetails(r))}`,
  ];
  if (r.repeat > 0) lines.push(`RRULE:FREQ=MONTHLY;INTERVAL=${r.repeat}`);
  for (const trigger of ["-P1D", "PT0M"]) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(reminderTitle(r))}`, `TRIGGER:${trigger}`, "END:VALARM");
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

function addToCalendar(r) {
  const ics = buildIcs(r);
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    // sw.js answers event.ics with a real calendar file, which iPhone and
    // Android both open in the Calendar app ("Add" / "Add All").
    window.open("event.ics?d=" + encodeURIComponent(ics), "_blank", "noopener");
  } else {
    // First visit (no service worker yet): download the file instead.
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = el("a", { href: url, download: (r.title || "reminder").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".ics" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  const list = load(KEYS.reminders, []);
  const saved = list.find((x) => x.id === r.id);
  if (saved) { saved.inCalendar = true; save(KEYS.reminders, list); }
  renderReminders();
}

function googleCalendarUrl(r) {
  const start = reminderDate(r);
  const end = new Date(start.getTime() + 30 * 60000);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: reminderTitle(r),
    dates: `${stamp(start)}/${stamp(end)}`,
    details: reminderDetails(r),
  });
  if (r.repeat > 0) params.set("recur", `RRULE:FREQ=MONTHLY;INTERVAL=${r.repeat}`);
  return "https://calendar.google.com/calendar/render?" + params.toString();
}

function completeReminder(r) {
  const profile = load(KEYS.profile, {});
  addLogEntry({ date: localDate(), mileage: profile.mileage || "", note: `${r.title} (done from reminder)` });
  let list = load(KEYS.reminders, []);
  const status = document.getElementById("reminderSaved");
  if (r.repeat > 0) {
    const saved = list.find((x) => x.id === r.id);
    saved.date = addMonths(localDate(), r.repeat);
    saved.mileage = "";
    status.textContent = `Logged ✓ Next ${r.title.toLowerCase()}: ${prettyDate(saved.date)}.` +
      (saved.inCalendar ? " Your calendar event repeats, so the old one may need moving." : "");
  } else {
    list = list.filter((x) => x.id !== r.id);
    status.textContent = "Logged ✓ and removed from reminders.";
  }
  save(KEYS.reminders, list);
  renderReminders();
}

function renderReminders() {
  const list = load(KEYS.reminders, []).slice().sort((a, b) => reminderDate(a) - reminderDate(b));
  const box = document.getElementById("dueList");
  const due = dueReminders().length;
  const badge = document.getElementById("dueBadge");
  badge.hidden = !due;
  badge.textContent = due;
  document.getElementById("tabbtn-reminders").setAttribute("aria-label", due ? `Reminders, ${due} due` : "Reminders");

  if (!list.length) {
    box.replaceChildren(el("div", { class: "empty" },
      icon("bell"),
      el("strong", {}, "No reminders yet"),
      el("p", {}, "Start with an oil change: it's already picked below. Choose a date, save, then tap Add to Calendar.")));
    return;
  }
  box.replaceChildren(...list.map((r) => {
    const st = reminderStatus(r);
    const when = reminderDate(r).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    return el("article", { class: "card reminder", "aria-label": `${r.title}, ${st.text}` },
      el("div", { class: "reminder-head" },
        el("h3", { class: "reminder-title" }, r.title),
        el("span", { class: "sev " + st.cls }, st.text)),
      el("p", { class: "reminder-when" }, icon("calendar"), when),
      el("p", { class: "hint" }, [repeatText(r.repeat), r.mileage ? `or at ${Number(r.mileage).toLocaleString()} mi` : "", r.inCalendar ? "In your calendar ✓" : ""].filter(Boolean).join(" · ")),
      el("div", { class: "reminder-actions" },
        el("button", { class: "btn primary", type: "button", onclick: () => addToCalendar(r) }, icon("calendar"), r.inCalendar ? "Add again" : "Add to Calendar"),
        el("button", { class: "btn", type: "button", onclick: () => completeReminder(r) }, icon("check"), "Done"),
        el("a", { class: "btn", href: googleCalendarUrl(r), target: "_blank", rel: "noopener noreferrer" }, "Google Calendar"),
        el("button", { class: "icon-btn bare", type: "button", "aria-label": "Delete " + r.title + " reminder", onclick: () => {
          if (!confirm(`Delete the "${r.title}" reminder? (Anything already in your calendar stays there.)`)) return;
          save(KEYS.reminders, load(KEYS.reminders, []).filter((x) => x.id !== r.id));
          renderReminders();
        } }, icon("trash"))));
  }));
}

// Fills in the form defaults for the chosen job.
function setReminderType(type) {
  const job = MAINTENANCE[type];
  const form = document.getElementById("reminderForm");
  document.getElementById("reminderWhy").replaceChildren(explain(job.why));
  document.getElementById("customTitleWrap").hidden = type !== "custom";
  form.elements.repeat.value = String(job.months);
  form.elements.date.value = addMonths(localDate(), job.months || 1);
}

// ---------- Teach the model ----------
function trainingCsv() {
  return load(KEYS.training, [])
    .map((t) => `${t.label},${t.text.replace(/[,\r\n"]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase()}`)
    .join("\n");
}

function renderTraining() {
  document.getElementById("trainCount").textContent = load(KEYS.training, []).length;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    // Older browsers: copy through a hidden textarea.
    const area = el("textarea", { class: "sr-only", readonly: "" });
    area.value = text;
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }
}

// ---------- Backup and restore ----------
function renderBackup() {
  const B = window.CarDoctorBackup;
  const info = document.getElementById("backupInfo");
  const undo = document.getElementById("undoRestore");
  if (!B || !info) return;
  const c = B.counts(B.buildBackup(localStorage).data);
  const last = load(KEYS.lastBackup, 0);
  const parts = [c.vehicle ? "your vehicle" : "", plural(c.log, "log entry", "log entries"), plural(c.reminders, "reminder", "reminders")].filter(Boolean);
  info.textContent = (parts.length ? `On this phone: ${parts.join(", ")}. ` : "Nothing saved yet. ") +
    (last ? `Last backup: ${new Date(last).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}.` : "No backup yet.");
  undo.hidden = !B.undoInfo(localStorage); // also drops an undo copy older than a day
}
function plural(n, one, many) {
  return n ? `${n} ${n === 1 ? one : many}` : "";
}

function refreshAfterRestore() {
  let theme = "dark";
  try { theme = localStorage.getItem(KEYS.theme) === "light" ? "light" : "dark"; } catch (err) { /* private mode */ }
  applyTheme(theme);
  renderProfile();
  renderLog();
  renderTraining();
  renderReminders();
  if (typeof renderRoadside === "function") renderRoadside();
  if (typeof VEHICLES !== "undefined" && VEHICLES) { renderMyIssues(); renderMyTech(); } // only once the vehicle list has loaded
  document.getElementById("logForm").elements.mileage.value = load(KEYS.profile, {}).mileage || "";
  renderBackup();
}

function setupBackup() {
  const B = window.CarDoctorBackup;
  const status = document.getElementById("backupStatus");
  const fileInput = document.getElementById("restoreFile");
  if (!B) return;

  document.getElementById("saveBackup").addEventListener("click", async () => {
    const text = JSON.stringify(B.buildBackup(localStorage), null, 1);
    const name = B.fileName();
    const blob = new Blob([text], { type: "application/json" });
    let file = null;
    try { file = new File([blob], name, { type: "application/json" }); } catch (err) { file = null; }
    // Phones: the share sheet has "Save to Files" (iPhone) or Drive/Downloads (Android).
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "Car Doctor backup" });
        save(KEYS.lastBackup, Date.now());
        status.textContent = "Backup saved. Keep it somewhere safe, like Files, iCloud Drive or Google Drive.";
        renderBackup();
        renderLog();
        return;
      } catch (err) {
        if (err && err.name === "AbortError") { status.textContent = "Backup not saved."; return; }
        // Sharing failed for another reason: fall back to a download.
      }
    }
    const url = URL.createObjectURL(blob);
    const link = el("a", { href: url, download: name, class: "sr-only" }, "Download");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    save(KEYS.lastBackup, Date.now());
    status.textContent = `Backup downloaded as ${name}. Keep it somewhere safe.`;
    renderBackup();
    renderLog();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = ""; // so picking the same file again still works
    if (!file) return;
    if (file.size > B.MAX_FILE) { status.textContent = "That file is too big to be a Car Doctor backup."; return; }
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch (err) { status.textContent = "That file isn't a Car Doctor backup."; return; }
    const check = B.validateBackup(parsed);
    if (!check.ok) { status.textContent = check.error; return; }
    const c = check.counts;
    const has = [c.vehicle ? "a vehicle" : "", plural(c.log, "log entry", "log entries"), plural(c.reminders, "reminder", "reminders")].filter(Boolean).join(", ") || "settings";
    const when = check.exportedAt ? ` from ${new Date(check.exportedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` : "";
    if (!confirm(`Replace what's on this phone with this backup${when}? It has ${has}. You can undo right after.`)) { status.textContent = "Nothing changed."; return; }
    if (!B.restoreBackup(localStorage, check.data)) {
      refreshAfterRestore();
      status.textContent = "Couldn't restore: this phone's storage may be full. Nothing was changed.";
      return;
    }
    refreshAfterRestore();
    status.textContent = "";
    toast("Backup restored.", { action: "Undo", onAction: undoRestore });
  });

  document.getElementById("undoRestore").addEventListener("click", () => {
    if (confirm("Put back what was on this phone before the last restore? Anything added since then will be replaced.")) undoRestore();
  });
  renderBackup();
}

function undoRestore() {
  const B = window.CarDoctorBackup;
  const status = document.getElementById("backupStatus");
  if (!B.undoRestore(localStorage)) { status.textContent = "Nothing to undo."; renderBackup(); return; }
  refreshAfterRestore();
  status.textContent = "Restore undone. Your earlier data is back.";
}

// ---------- Start up ----------
function wireUp() {
  const tabs = [...document.querySelectorAll(".tabbar button")];
  for (const btn of tabs) {
    btn.addEventListener("click", () => showTab(btn.dataset.tab));
    // Arrow keys move between tabs (standard tab pattern for keyboards).
    btn.addEventListener("keydown", (e) => {
      const i = TAB_ORDER.indexOf(btn.dataset.tab);
      const n = TAB_ORDER.length;
      if (e.key === "ArrowRight") showTab(TAB_ORDER[(i + 1) % n], { focus: true });
      if (e.key === "ArrowLeft") showTab(TAB_ORDER[(i + n - 1) % n], { focus: true });
      if (e.key === "Home") { e.preventDefault(); showTab(TAB_ORDER[0], { focus: true }); }
      if (e.key === "End") { e.preventDefault(); showTab(TAB_ORDER[n - 1], { focus: true }); }
    });
  }

  // Tap an underlined word for its plain-English meaning.
  document.addEventListener("click", (e) => {
    const term = e.target.closest(".term");
    if (term) toggleTerm(term);
  });

  const reminderForm = document.getElementById("reminderForm");
  const typeSelect = document.getElementById("reminderType");
  typeSelect.replaceChildren(...Object.entries(MAINTENANCE).map(([key, job]) =>
    el("option", { value: key }, job.title || "Something else…")));
  typeSelect.addEventListener("change", () => setReminderType(typeSelect.value));
  reminderForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = reminderForm.elements;
    const type = f.type.value;
    const title = type === "custom" ? f.title.value.trim() : MAINTENANCE[type].title;
    if (!title) { f.title.focus(); return; }
    const list = load(KEYS.reminders, []);
    list.push({
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 7),
      type, title,
      date: f.date.value || localDate(),
      time: f.time.value || "09:00",
      repeat: Number(f.repeat.value) || 0,
      mileage: f.mileage.value.replace(/\D/g, ""),
    });
    save(KEYS.reminders, list);
    renderReminders();
    f.title.value = "";
    f.mileage.value = "";
    document.getElementById("reminderSaved").textContent = "Saved ✓ Now tap \"Add to Calendar\" on it so your phone reminds you.";
    document.getElementById("main").scrollTo({ top: 0, behavior: REDUCED_MOTION.matches ? "auto" : "smooth" });
  });

  document.getElementById("themeToggle").addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEYS.theme, theme); } catch (err) { /* private mode */ }
    applyTheme(theme);
  });

  document.getElementById("vehicleCard").addEventListener("click", () => {
    showTab("vehicle");
    document.querySelector("#profileForm [name=year]").focus({ preventScroll: true });
  });

  const input = document.getElementById("msgInput");
  const sendButton = document.getElementById("sendBtn");
  input.addEventListener("input", () => sendButton.classList.toggle("ready", Boolean(input.value.trim())));
  document.getElementById("composer").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!surprise(input.value)) sendMessage(input.value);
    input.value = "";
    sendButton.classList.remove("ready");
  });

  const codeInput = document.getElementById("codeInput");
  codeInput.addEventListener("input", () => {
    const formatted = formatCode(codeInput.value);
    if (codeInput.value !== formatted) codeInput.value = formatted;
    lookupCode(formatted);
  });
  document.getElementById("codeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    lookupCode(codeInput.value);
    codeInput.blur(); // hide the keyboard so the answer is visible
  });

  document.getElementById("profileForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (surprise(`${f.year.value} ${f.make.value} ${f.model.value}`)) {
      renderProfile(); // a surprise, not a vehicle: put the saved one back
      return;
    }
    save(KEYS.profile, {
      year: f.year.value.trim(),
      make: f.make.value.trim(),
      model: f.model.value.trim(),
      engine: f.engine.value.trim(),
      mileage: f.mileage.value.replace(/\D/g, ""),
    });
    renderProfile();
    document.getElementById("logForm").elements.mileage.value = load(KEYS.profile, {}).mileage || "";
    const note = document.getElementById("profileSaved");
    note.textContent = "Saved ✓";
    yearSurprise(f.year.value.trim());
    setTimeout(() => { note.textContent = ""; }, 2500);
  });

  const logForm = document.getElementById("logForm");
  logForm.elements.date.value = localDate();
  logForm.elements.mileage.value = load(KEYS.profile, {}).mileage || "";
  logForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = logForm.elements;
    const note = f.note.value.trim();
    if (!note) return;
    addLogEntry({ date: f.date.value || localDate(), mileage: f.mileage.value.replace(/\D/g, ""), note });
    f.note.value = "";
  });

  const status = document.getElementById("copyStatus");
  document.getElementById("copyTraining").addEventListener("click", async () => {
    const csv = trainingCsv();
    if (!csv) { status.textContent = "Nothing to copy yet. Confirm a diagnosis in Chat first."; return; }
    status.textContent = (await copyText(csv)) ? "Copied! Paste at the end of data/symptoms.csv." : "Couldn't copy on this browser.";
  });
  document.getElementById("clearTraining").addEventListener("click", () => {
    if (!confirm("Delete all saved training examples?")) return;
    save(KEYS.training, []);
    renderTraining();
    status.textContent = "Cleared.";
  });

  document.getElementById("deleteAll").addEventListener("click", () => {
    if (!confirm("Delete your vehicle, repair log, reminders and saved answers from this phone? This can't be undone. (A backup file you saved stays where you saved it.)")) return;
    for (const key of Object.values(KEYS)) forget(key);
    forget("cardoctor.backup.v1"); // the copy kept when saved data was upgraded
    forget(window.CarDoctorBackup ? window.CarDoctorBackup.BEFORE_RESTORE : "cardoctor.beforeRestore");
    renderBackup();
    if (window.CarDoctorBay) window.CarDoctorBay.disposeBay();
    applyTheme("dark");
    renderProfile();
    renderLog();
    renderTraining();
    renderReminders();
    renderRoadside();
    startOver();
    status.textContent = "";
    alert("All Car Doctor data on this phone was deleted.");
  });
}

async function init() {
  applyTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  buildCircuits();
  wireUp();
  setupMotion();
  setupSurprises();
  watchConnection();
  renderProfile();
  renderLog();
  renderTraining();
  setupBackup();
  // Pause every animation while the app is in the background (saves battery).
  const hidden = () => document.documentElement.classList.toggle("is-hidden", document.hidden);
  document.addEventListener("visibilitychange", hidden);
  hidden();
  showTab("chat");

  const sendBtn = document.getElementById("sendBtn");
  sendBtn.disabled = true;
  try {
    const getJson = (f) => fetch(f).then((r) => {
      if (!r.ok) throw new Error(f + " " + r.status);
      return r.json();
    });
    // Repair guides and service specs are extras: if one can't load, diagnosis still works.
    const extra = (f, fallback) => getJson(f).catch(() => fallback);
    const [model, causes, codes, glossary, vehicles, guides, specs] = await Promise.all([
      getJson("model.json"), getJson("causes.json"), getJson("codes.json"), getJson("glossary.json"), getJson("vehicles.json"),
      extra("guides.json", {}), extra("specs.json", null)]);
    MODEL = model;
    CAUSES = causes;
    CODES = codes;
    GUIDES = guides;
    SPECS = specs;
    buildGlossary(glossary);
    initFeatures(vehicles);
    setReminderType("oil");
    renderReminders();
    sendBtn.disabled = false;
    welcome();
    lookupCode(document.getElementById("codeInput").value);
  } catch (err) {
    document.getElementById("chat").replaceChildren();
    addMsg("bot", el("p", {}, "Couldn't load the diagnosis model. Check your connection and reload once; after that it works offline."),
      el("button", { class: "btn primary", type: "button", onclick: () => location.reload() }, "Reload"));
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

document.addEventListener("DOMContentLoaded", init);
