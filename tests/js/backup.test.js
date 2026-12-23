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
      "cardoctor.profile": { make: "Chevrolet", year: "2005", nested: { a: 1 }, "<img>": "x", note: long },
      "cardoctor.log": [{ id: "a", note: "pads", date: "2026-12-01" }, "not a record", null, [1, 2], { id: "b", fn: {}, n: 5 }],
      "cardoctor.reminders": Array.from({ length: 1500 }, (_, i) => ({ id: String(i), title: "Oil" })),
      "cardoctor.state": "<script>",
      "cardoctor.theme": "neon",
      "cardoctor.evil": "x",
    },
  });
  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r.data).sort(), ["cardoctor.log", "cardoctor.profile", "cardoctor.reminders"]);
  assert.deepEqual(Object.keys(r.data["cardoctor.profile"]).sort(), ["make", "note", "year"]);
  assert.equal(r.data["cardoctor.profile"].note.length, 2000);
  assert.deepEqual(r.data["cardoctor.log"], [{ id: "a", note: "pads", date: "2026-12-01" }, { id: "b", n: 5 }]);
  assert.equal(r.data["cardoctor.reminders"].length, 1000);
  assert.equal(r.data["cardoctor.reminders"][0].id, "500"); // newest kept
});

test("a restore can be undone, back to exactly what was there", () => {
  const mine = new MemStore(fixture);
  migrate(mine);
  const before = Object.fromEntries(B.KEYS.map((k) => [k, mine.getItem(k)]));
  const other = B.validateBackup({ kind: B.KIND, format: 1, data: { "cardoctor.log": [{ id: "z", note: "someone else's" }], "cardoctor.theme": "dark" } });
  assert.ok(B.restoreBackup(mine, other.data));
  assert.equal(mine.getItem("cardoctor.profile"), null); // replaced, not merged
  assert.match(mine.getItem("cardoctor.log"), /someone else/);
  assert.equal(B.undoRestore(mine), true);
  for (const k of B.KEYS) assert.equal(mine.getItem(k), before[k], k);
  assert.equal(mine.getItem(B.BEFORE_RESTORE), null);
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
