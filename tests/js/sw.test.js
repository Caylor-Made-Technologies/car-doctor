// Service worker (app/sw.js) run in a sandbox with a fake network and cache:
// fast signal, weak signal, no signal, and no mixing of old and new files.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "../../app/sw.js"), "utf8");
const ORIGIN = "https://example.test";

class Res {
  constructor(body, ok = true) { this.body = body; this.ok = ok; this.type = "basic"; }
  clone() { return new Res(this.body, this.ok); }
}

function load({ network, cached = {} }) {
  const handlers = {};
  const store = new Map(Object.entries(cached).map(([k, v]) => [new URL(k, ORIGIN + "/").href, new Res(v)]));
  const cache = { put: async (req, res) => { store.set(req.url, res); }, addAll: async () => {} };
  const ctx = {
    self: { addEventListener: (type, fn) => { handlers[type] = fn; }, location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim() {} } },
    caches: {
      open: async () => cache,
      match: async (req) => store.get(typeof req === "string" ? new URL(req, ORIGIN + "/").href : req.url),
      keys: async () => [], delete: async () => true,
    },
    fetch: (req) => network(req),
    Response: class { constructor(body, init) { this.body = body; this.init = init; } static error() { return { type: "error" }; } },
    URL,
    setTimeout: (fn, ms) => setTimeout(fn, ms / 50), // 3.5 s becomes 70 ms
    Promise,
    Date,
  };
  vm.runInNewContext(SOURCE, ctx);
  const fetchEvent = (url, mode = "no-cors") => new Promise((resolve) => {
    const req = { url: new URL(url, ORIGIN + "/").href, method: "GET", mode };
    let answer = null;
    handlers.fetch({ request: req, respondWith: (p) => { answer = Promise.resolve(p); }, waitUntil: () => {} });
    if (!answer) resolve(undefined); else answer.then(resolve);
  });
  return { fetchEvent, store };
}

const never = () => new Promise(() => {});
const offline = () => Promise.reject(new TypeError("offline"));

test("good signal: the page and files come from the network", async () => {
  const sw = load({ network: async (req) => new Res("new " + req.url.split("/").pop()), cached: { "index.html": "old page" } });
  assert.equal((await sw.fetchEvent("/index.html", "navigate")).body, "new index.html");
  assert.equal((await sw.fetchEvent("/app.js")).body, "new app.js");
});

test("weak signal: the saved page opens instead of a blank screen", async () => {
  const sw = load({ network: never, cached: { "index.html": "saved page" } });
  const start = Date.now();
  assert.equal((await sw.fetchEvent("/index.html", "navigate")).body, "saved page");
  assert.ok(Date.now() - start < 1000);
});

test("no signal: the saved page opens", async () => {
  const sw = load({ network: offline, cached: { "index.html": "saved page" } });
  assert.equal((await sw.fetchEvent("/", "navigate")).body, "saved page");
});

test("after the saved page opens, its files come from the same saved set", async () => {
  let slowPage = true;
  const sw = load({
    network: (req) => (slowPage && req.url.endsWith("index.html") ? never() : Promise.resolve(new Res("new " + req.url.split("/").pop()))),
    cached: { "index.html": "old page", "app.js": "old app.js" },
  });
  assert.equal((await sw.fetchEvent("/index.html", "navigate")).body, "old page");
  assert.equal((await sw.fetchEvent("/app.js")).body, "old app.js"); // not the new one
  slowPage = false;
});

test("nothing saved and no signal: a clean error, no hang", async () => {
  const sw = load({ network: offline });
  assert.equal((await sw.fetchEvent("/index.html", "navigate")).type, "error");
  assert.equal((await sw.fetchEvent("/style.css")).type, "error");
});

test("the calendar endpoint only serves calendar files", async () => {
  const sw = load({ network: offline });
  assert.equal((await sw.fetchEvent("/event.ics?d=" + encodeURIComponent("<script>"))).init.status, 400);
  const ok = await sw.fetchEvent("/event.ics?d=" + encodeURIComponent("BEGIN:VCALENDAR\r\nEND:VCALENDAR"));
  assert.match(ok.init.headers["Content-Type"], /text\/calendar/);
});
