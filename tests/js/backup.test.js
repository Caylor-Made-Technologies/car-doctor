// Backup and restore (app/backup.js): nothing lost, nothing odd let in, and a restore can be undone.
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../../app/backup.js");
const { migrate } = require("../../app/migrate.js");
const fixture = require("../fixtures/v1-localstorage.json");

class MemStore {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
class FullStore extends MemStore { setItem() { throw new Error("QuotaExceededError"); } }

const roundTrip = (obj) => JSON.parse(JSON.stringify(obj));

test("backup of real saved data restores byte for byte on a new phone", () => {
  const old = new MemStore(fixture);
  migrate(old); // what's really on a phone today: v2 data
  const file = roundTrip(B.buildBackup(old, new Date("2026-12-23T12:00:00Z")));
  assert.equal(file.kind, B.KIND);
  assert.equal(file.exportedAt, "2026-12-23T12:00:00.000Z");
  const check = B.validateBackup(file);
  assert.ok(check.ok, check.error);
  const fresh = new MemStore();
  assert.equal(B.restoreBackup(fresh, check.data), true);
  for (const key of B.KEYS) assert.equal(fresh.getItem(key), old.getItem(key), key);
  assert.equal(fresh.getItem("cardoctor.theme"), old.getItem("cardoctor.theme")); // bare word, not JSON
});

test("counts say what a backup holds", () => {
  const s = new MemStore(fixture);
  migrate(s);
  const c = B.counts(B.buildBackup(s).data);
  assert.equal(c.vehicle, 1);
  assert.equal(c.log, JSON.parse(fixture["cardoctor.log"]).length);
  assert.equal(c.reminders, JSON.parse(fixture["cardoctor.reminders"]).length);
});

test("files that aren't backups are refused in plain words", () => {
  for (const bad of [null, 42, "hi", [], {}, { kind: "something-else", data: {} }, { kind: B.KIND, format: 1 }]) {
    const r = B.validateBackup(bad);
    assert.equal(r.ok, false);
    assert.match(r.error, /backup/i);
  }
  assert.match(B.validateBackup({ kind: B.KIND, format: 99, data: {} }).error, /newer version/);
  assert.equal(B.validateBackup({ kind: B.KIND, format: 1, data: { junk: 1 } }).ok, false);
});

test("only known fields get in, cleaned and capped", () => {
  const long = "x".repeat(5000);
  const r = B.validateBackup({
    kind: B.KIND, format: 1, data: {
      "cardoctor.profile": { make: "Chevrolet", year: "2005", nested: { a: 1 }, "<img>": "x", note: long, mileage: "185,000 mi", n: 5 },
      "cardoctor.log": [{ id: "a", note: "pads", date: "2026-12-01" }, "not a record", null, [1, 2], { id: "b", fn: {}, n: 5, note: "oil", date: "2026-11-02", mileage: 180000 }],
      "cardoctor.reminders": Array.from({ length: 1500 }, (_, i) => ({ id: String(i), title: "Oil", date: "2027-01-01" })),
      "cardoctor.state": "<script>",
      "cardoctor.theme": "neon",
      "cardoctor.evil": "x",
    },
  });
  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r.data).sort(), ["cardoctor.log", "cardoctor.profile", "cardoctor.reminders"]);
  assert.deepEqual(r.data["cardoctor.profile"], { make: "Chevrolet", year: "2005", note: "x".repeat(2000), mileage: "185000" });
  assert.deepEqual(r.data["cardoctor.log"], [
    { id: "a", note: "pads", date: "2026-12-01", mileage: "" },
    { id: "b", n: 5, note: "oil", date: "2026-11-02", mileage: "180000" }]);
  assert.equal(r.data["cardoctor.reminders"].length, 1000);
  assert.equal(r.data["cardoctor.reminders"][0].id, "500"); // newest kept
  assert.deepEqual(r.data["cardoctor.reminders"][0], { id: "500", title: "Oil", date: "2027-01-01", type: "custom", time: "09:00", repeat: 0, mileage: "" });
});

test("entries the app can't show are dropped, so a bad file can't stop the app opening", () => {
  const r = B.validateBackup({
    kind: B.KIND, format: 1, data: {
      "cardoctor.log": [{ id: "a", note: "no date" }, { id: "b", note: "number date", date: 20261201 }, { id: "c", date: "2026-12-01" }, { note: "ok", date: "2026-12-01" }],
      "cardoctor.reminders": [{ id: "r", date: "2027-01-01" }, { id: "s", title: "Tires", date: "soon" }, { id: "t", title: "Tires", date: "2027-02-01", time: "late", repeat: 7 }],
      "cardoctor.training": [{ label: "worn_brake_pads" }, { label: "", text: "x" }, { label: "worn_brake_pads", text: "grinding" }],
    },
  });
  assert.ok(r.ok);
  assert.equal(r.data["cardoctor.log"].length, 1);
  assert.match(r.data["cardoctor.log"][0].id, /^log-/); // missing id gets one
  assert.deepEqual(r.data["cardoctor.reminders"].map((x) => [x.id, x.time, x.repeat]), [["t", "09:00", 0]]);
  assert.equal(r.data["cardoctor.training"].length, 1);
});

test("ids are unique and can't break a calendar file", () => {
  const r = B.validateBackup({
    kind: B.KIND, format: 1, data: {
      "cardoctor.reminders": [
        { id: "a\r\nATTENDEE:mailto:x@y.z", title: "Oil", date: "2027-01-01" },
        { id: "same", title: "Oil", date: "2027-01-01" },
        { id: "same", title: "Tires", date: "2027-01-01" }],
    },
  });
  const ids = r.data["cardoctor.reminders"].map((x) => x.id);
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.every((id) => /^[A-Za-z0-9-]+$/.test(id)));
  assert.equal(ids[1], "same");
});

test("odd format numbers are refused", () => {
  for (const format of [0, -5, 0.5, "1"]) assert.equal(B.validateBackup({ kind: B.KIND, format, data: { "cardoctor.state": "TX" } }).ok, false);
});

test("a restore can be undone, back to exactly what was there", () => {
  const mine = new MemStore(fixture);
  migrate(mine);
  const before = Object.fromEntries(B.KEYS.map((k) => [k, mine.getItem(k)]));
  const other = B.validateBackup({ kind: B.KIND, format: 1, data: { "cardoctor.log": [{ id: "z", note: "someone else's", date: "2026-01-01" }], "cardoctor.theme": "dark" } });
  assert.ok(B.restoreBackup(mine, other.data, 1000));
  assert.equal(mine.getItem("cardoctor.profile"), null); // replaced, not merged
  assert.match(mine.getItem("cardoctor.log"), /someone else/);
  assert.ok(B.undoInfo(mine, 2000));
  assert.equal(B.undoRestore(mine, 2000), true);
  for (const k of B.KEYS) assert.equal(mine.getItem(k), before[k], k);
  assert.equal(mine.getItem(B.BEFORE_RESTORE), null);
});

test("undo expires after a day, so it can't wipe newer entries", () => {
  const s = new MemStore(fixture);
  const data = B.validateBackup({ kind: B.KIND, format: 1, data: { "cardoctor.state": "TX" } }).data;
  assert.ok(B.restoreBackup(s, data, 0));
  const later = B.UNDO_HOURS * 3600000 + 1;
  assert.equal(B.undoInfo(s, later), null);
  assert.equal(s.getItem(B.BEFORE_RESTORE), null); // dropped
  assert.equal(B.undoRestore(s, later), false);
  assert.equal(s.getItem("cardoctor.state"), '"TX"');
});

test("if the phone fills up halfway through, everything is put back", () => {
  class FillsUp extends MemStore {
    constructor(init) { super(init); this.writes = 0; this.armed = false; }
    setItem(k, v) { if (this.armed && ++this.writes === 3) throw new Error("QuotaExceededError"); super.setItem(k, v); }
  }
  const s = new FillsUp(fixture);
  migrate(s);
  const before = new Map(s.m);
  s.armed = true;
  const data = B.validateBackup({ kind: B.KIND, format: 1, data: { "cardoctor.profile": { make: "Ford" }, "cardoctor.log": [], "cardoctor.reminders": [], "cardoctor.training": [], "cardoctor.state": "OK", "cardoctor.theme": "dark" } }).data;
  assert.equal(B.restoreBackup(s, data), false);
  assert.deepEqual(s.m, before);
});

test("undo with nothing to undo changes nothing", () => {
  const s = new MemStore(fixture);
  const copy = new Map(s.m);
  assert.equal(B.undoRestore(s), false);
  assert.deepEqual(s.m, copy);
});

test("a full phone reports failure instead of throwing", () => {
  const ok = B.validateBackup({ kind: B.KIND, format: 1, data: { "cardoctor.state": "TX" } });
  assert.equal(B.restoreBackup(new FullStore(), ok.data), false);
});

test("damaged saved values are skipped, not copied into the backup", () => {
  const s = new MemStore({ "cardoctor.log": "{not json", "cardoctor.state": "\"TX\"" });
  const data = B.buildBackup(s).data;
  assert.equal(data["cardoctor.log"], undefined);
  assert.equal(data["cardoctor.state"], "TX");
});

test("file name uses the local date", () => {
  assert.equal(B.fileName(new Date(2026, 11, 3)), "car-doctor-backup-2026-12-03.json");
});
