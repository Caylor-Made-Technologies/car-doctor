// Backup and restore: everything you saved (vehicle, repair log, reminders, state, theme,
// confirmed answers) in one small file you keep yourself. Pure functions here, no page
// access, so tests/js/backup.test.js can run them in Node. app.js wires up the buttons.
//
// Why: saved data lives in this browser only. Clearing Safari's history, a new phone, or
// Safari's clean-up of sites you haven't opened in a while can erase it. A backup file
// in Files / Downloads (or emailed to yourself) brings it all back.
(function (root) {
  "use strict";
  const KIND = "car-doctor-backup";
  const FORMAT = 1;
  const MAX_ITEMS = 1000; // same cap the app uses when it saves lists
  const MAX_TEXT = 2000; // longest string kept from a backup field
  const MAX_FILE = 5 * 1024 * 1024; // refuse files bigger than this before reading them
  const BEFORE_RESTORE = "cardoctor.beforeRestore"; // copy of what was there, for "Undo restore"
  const UNDO_HOURS = 24; // after this, the copy is dropped so an old undo can't wipe newer entries
  const LISTS = ["cardoctor.log", "cardoctor.reminders", "cardoctor.training"];
  const KEYS = ["cardoctor.profile", ...LISTS, "cardoctor.state", "cardoctor.theme"];

  const parse = (raw) => { try { return JSON.parse(raw); } catch (e) { return undefined; } };
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME = /^\d{2}:\d{2}$/;
  const ID = /^[A-Za-z0-9-]{1,40}$/;
  const digits = (v) => (v == null ? "" : String(v).replace(/[^\d]/g, "").slice(0, 7));
  let n = 0;
  const newId = (prefix) => `${prefix}-${Date.now()}-${(n++).toString(36)}`;

  // Keeps only plain text/number/boolean fields, trimmed, so nothing odd gets saved.
  function cleanRecord(rec) {
    const out = {};
    for (const [k, v] of Object.entries(rec)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(k)) continue;
      if (typeof v === "string") out[k] = v.slice(0, MAX_TEXT);
      else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
      else if (typeof v === "boolean") out[k] = v;
    }
    return out;
  }

  /** Reads a Storage-like object and returns the backup object (ready for JSON.stringify). */
  function buildBackup(store, now = new Date()) {
    const data = {};
    for (const key of KEYS) {
      let raw = null;
      try { raw = store.getItem(key); } catch (e) { raw = null; }
      if (raw == null) continue;
      if (key === "cardoctor.theme") { data[key] = raw; continue; } // stored as a bare word
      const value = parse(raw);
      if (value !== undefined) data[key] = value;
    }
    let schema = 2;
    try { schema = Number(store.getItem("cardoctor.schema")) || 2; } catch (e) { /* keep 2 */ }
    return { kind: KIND, format: FORMAT, app: "Car Doctor by Caylor Made Technologies", schema, exportedAt: now.toISOString(), data };
  }

  /** How many things a backup (or the phone) holds, for the "this file has..." line. */
  function counts(data) {
    const len = (k) => (Array.isArray(data[k]) ? data[k].length : 0);
    return {
      vehicle: isObj(data["cardoctor.profile"]) && Object.values(data["cardoctor.profile"]).some((v) => String(v || "").trim()) ? 1 : 0,
      log: len("cardoctor.log"),
      reminders: len("cardoctor.reminders"),
      training: len("cardoctor.training"),
    };
  }

  /**
   * Checks a parsed backup file. Returns { ok: true, data, counts, exportedAt } with only
   * the fields Car Doctor understands, cleaned and capped; or { ok: false, error } in plain words.
   */
  function validateBackup(obj) {
    if (!isObj(obj) || obj.kind !== KIND) return { ok: false, error: "That file isn't a Car Doctor backup." };
    if (!Number.isInteger(obj.format) || obj.format < 1 || obj.format > FORMAT) return { ok: false, error: "That backup is from a newer version of Car Doctor. Update the app (close and reopen it with signal), then try again." };
    if (!isObj(obj.data)) return { ok: false, error: "That backup is empty or damaged." };
    const src = obj.data;
    const data = {};
    if (isObj(src["cardoctor.profile"])) {
      const p = cleanRecord(src["cardoctor.profile"]);
      for (const k of Object.keys(p)) if (typeof p[k] !== "string") delete p[k];
      if (p.mileage !== undefined) p.mileage = digits(p.mileage);
      data["cardoctor.profile"] = p;
    }
    // Each list keeps only entries the app can show, with the fields it needs (same rules as
    // migrate.js), every id unique and safe to put in a calendar file.
    const lists = {
      "cardoctor.log": ["log", (r) => (typeof r.date === "string" && DATE.test(r.date) && typeof r.note === "string"
        ? { ...r, mileage: digits(r.mileage) } : null)],
      "cardoctor.reminders": ["rem", (r) => {
        if (typeof r.title !== "string" || !r.title.trim() || typeof r.date !== "string" || !DATE.test(r.date)) return null;
        const repeat = Number(r.repeat);
        return { ...r, type: typeof r.type === "string" ? r.type : "custom", time: typeof r.time === "string" && TIME.test(r.time) ? r.time : "09:00",
          repeat: [0, 1, 3, 6, 12].includes(repeat) ? repeat : 0, mileage: digits(r.mileage) };
      }],
      "cardoctor.training": ["ex", (r) => (typeof r.label === "string" && typeof r.text === "string" && r.label ? r : null)],
    };
    for (const [key, [prefix, fix]] of Object.entries(lists)) {
      if (!Array.isArray(src[key])) continue;
      const seen = new Set();
      data[key] = src[key].filter(isObj).slice(-MAX_ITEMS).map(cleanRecord).map(fix).filter(Boolean).map((r) => {
        const id = typeof r.id === "string" && ID.test(r.id) && !seen.has(r.id) ? r.id : newId(prefix);
        seen.add(id);
        return { ...r, id };
      });
    }
    if (typeof src["cardoctor.state"] === "string" && /^[A-Z]{0,2}$/.test(src["cardoctor.state"])) data["cardoctor.state"] = src["cardoctor.state"];
    if (src["cardoctor.theme"] === "dark" || src["cardoctor.theme"] === "light") data["cardoctor.theme"] = src["cardoctor.theme"];
    if (!Object.keys(data).length) return { ok: false, error: "That backup has nothing in it to restore." };
    const at = typeof obj.exportedAt === "string" && !Number.isNaN(Date.parse(obj.exportedAt)) ? obj.exportedAt : null;
    return { ok: true, data, counts: counts(data), exportedAt: at };
  }

  // The raw saved values, exactly as stored, so an undo puts back every byte.
  function rawCopy(store) {
    const raw = {};
    for (const key of KEYS) { const v = store.getItem(key); if (v != null) raw[key] = v; }
    return raw;
  }
  function writeRaw(store, raw) {
    for (const key of KEYS) {
      if (Object.hasOwn(raw, key) && typeof raw[key] === "string") store.setItem(key, raw[key]);
      else store.removeItem(key);
    }
  }

  /**
   * Replaces saved data with a validated backup. Keeps a copy of what was there so the
   * restore can be undone for a day. If any write fails (phone storage full), puts
   * everything back the way it was and returns false.
   */
  function restoreBackup(store, data, now = Date.now()) {
    let before = null;
    try {
      before = rawCopy(store);
      store.removeItem(BEFORE_RESTORE); // an older undo copy would only take up space
      for (const key of KEYS) {
        if (!Object.hasOwn(data, key)) { store.removeItem(key); continue; }
        store.setItem(key, key === "cardoctor.theme" ? data[key] : JSON.stringify(data[key]));
      }
      store.setItem("cardoctor.schema", "2");
    } catch (e) {
      try { if (before) writeRaw(store, before); } catch (e2) { /* nothing more we can do */ }
      return false;
    }
    try { store.setItem(BEFORE_RESTORE, JSON.stringify({ at: now, raw: before })); } catch (e) { /* restored, just no undo */ }
    return true;
  }

  /** The undo copy, if there is one and it's less than a day old; drops a stale one. */
  function undoInfo(store, now = Date.now()) {
    try {
      const saved = parse(store.getItem(BEFORE_RESTORE));
      if (isObj(saved) && isObj(saved.raw) && typeof saved.at === "number" && now - saved.at < UNDO_HOURS * 3600000) return saved;
      store.removeItem(BEFORE_RESTORE);
    } catch (e) { /* storage blocked */ }
    return null;
  }

  /** Puts back what was there before the last restore. Returns true if it did. */
  function undoRestore(store, now = Date.now()) {
    const saved = undoInfo(store, now);
    if (!saved) return false; // nothing to undo: leave everything as it is
    try {
      writeRaw(store, saved.raw);
      store.removeItem(BEFORE_RESTORE);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** A file name like car-doctor-backup-2026-12-23.json (local date). */
  function fileName(now = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `car-doctor-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
  }

  const api = { KIND, FORMAT, KEYS, MAX_FILE, BEFORE_RESTORE, UNDO_HOURS, buildBackup, validateBackup, restoreBackup, undoRestore, undoInfo, counts, fileName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CarDoctorBackup = api;
})(typeof self !== "undefined" ? self : this);
