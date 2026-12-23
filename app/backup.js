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
  const LISTS = ["cardoctor.log", "cardoctor.reminders", "cardoctor.training"];
  const KEYS = ["cardoctor.profile", ...LISTS, "cardoctor.state", "cardoctor.theme"];

  const parse = (raw) => { try { return JSON.parse(raw); } catch (e) { return undefined; } };
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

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
    if (typeof obj.format !== "number" || obj.format > FORMAT) return { ok: false, error: "That backup is from a newer version of Car Doctor. Update the app (close and reopen it with signal), then try again." };
    if (!isObj(obj.data)) return { ok: false, error: "That backup is empty or damaged." };
    const src = obj.data;
    const data = {};
    if (isObj(src["cardoctor.profile"])) data["cardoctor.profile"] = cleanRecord(src["cardoctor.profile"]);
    for (const key of LISTS) {
      if (!Array.isArray(src[key])) continue;
      data[key] = src[key].filter(isObj).slice(-MAX_ITEMS).map(cleanRecord);
    }
    if (typeof src["cardoctor.state"] === "string" && /^[A-Z]{0,2}$/.test(src["cardoctor.state"])) data["cardoctor.state"] = src["cardoctor.state"];
    if (src["cardoctor.theme"] === "dark" || src["cardoctor.theme"] === "light") data["cardoctor.theme"] = src["cardoctor.theme"];
    if (!Object.keys(data).length) return { ok: false, error: "That backup has nothing in it to restore." };
    const at = typeof obj.exportedAt === "string" && !Number.isNaN(Date.parse(obj.exportedAt)) ? obj.exportedAt : null;
    return { ok: true, data, counts: counts(data), exportedAt: at };
  }

  /**
   * Replaces saved data with a validated backup. First keeps a copy of what was there so
   * the restore can be undone. Returns true if every write worked.
   */
  function restoreBackup(store, data) {
    try {
      const before = buildBackup(store);
      store.setItem(BEFORE_RESTORE, JSON.stringify(before));
      for (const key of KEYS) {
        if (!Object.hasOwn(data, key)) { store.removeItem(key); continue; }
        store.setItem(key, key === "cardoctor.theme" ? data[key] : JSON.stringify(data[key]));
      }
      store.setItem("cardoctor.schema", "2");
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Puts back what was there before the last restore. Returns true if it did. */
  function undoRestore(store) {
    try {
      const raw = store.getItem(BEFORE_RESTORE);
      if (raw == null) return false; // nothing to undo: leave everything as it is
      const saved = parse(raw);
      const check = validateBackup(saved);
      for (const key of KEYS) store.removeItem(key);
      if (check.ok) {
        for (const [key, value] of Object.entries(check.data)) {
          store.setItem(key, key === "cardoctor.theme" ? value : JSON.stringify(value));
        }
      }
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

  const api = { KIND, FORMAT, KEYS, MAX_FILE, BEFORE_RESTORE, buildBackup, validateBackup, restoreBackup, undoRestore, counts, fileName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CarDoctorBackup = api;
})(typeof self !== "undefined" ? self : this);
