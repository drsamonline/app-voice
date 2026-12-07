#!/usr/bin/env node
/* sw-tests — the offline shell, run for real against a fake Cache API.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * (c) 2026 Dr Sohil Momin
 *
 * The worker was only ever asserted by grep: that it does not name another app, and that it
 * does not call addAll(). Neither would have caught a worker that installs and caches nothing,
 * or one whose offline page names the wrong app. So this loads docs/play/sw.js into a sandbox
 * with a Cache API it can actually use, fires install and fetch, and reads what came out.
 *
 *   node tests/sw-tests.js
 */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var SRC = fs.readFileSync(path.join(__dirname, "..", "docs", "play", "sw.js"), "utf8");

var passed = 0;
var failed = [];
function ok(name, cond, detail) { if (cond) { passed++; return; } failed.push(name + (detail ? " — " + detail : "")); }
function eq(name, a, b) { ok(name, a === b, "expected " + JSON.stringify(b) + ", got " + JSON.stringify(a)); }

/* ---------- a Cache API small enough to be read, honest enough to fail ----------
 * Real caches resolve a relative shell entry against the worker's scope, so this one does too:
 * a worker that caches "./app.js" is serving https://x.test/play/app.js. */
var SCOPE = "https://x.test/play/";
function resolveUrl(u) { try { return new URL(u, SCOPE).href; } catch (e) { return u; } }

function fakeCaches(failUrl) {
  var stores = {};
  function cacheFor(name) {
    return {
      add: function (u) {
        if (failUrl && u === failUrl) return Promise.reject(new Error("404 for " + u));
        stores[name][resolveUrl(u)] = { url: resolveUrl(u), cache: name };
        return Promise.resolve();
      },
      put: function (req, res) { stores[name][req.url || req] = res; return Promise.resolve(); },
      match: function (req) { return Promise.resolve(stores[name][req.url || req]); },
      keys: function () { return Promise.resolve(Object.keys(stores[name])); }
    };
  }
  return {
    open: function (name) {
      if (!stores[name]) stores[name] = {};
      return Promise.resolve(cacheFor(name));
    },
    keys: function () { return Promise.resolve(Object.keys(stores)); },
    delete: function (name) { delete stores[name]; return Promise.resolve(true); },
    match: function (req) {
      var url = req.url || req;
      for (var n in stores) if (stores[n][url]) return Promise.resolve(stores[n][url]);
      return Promise.resolve(undefined);
    },
    _stores: stores
  };
}

function load(cachesFake) {
  var handlers = {};
  var self = {
    addEventListener: function (type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    skipWaiting: function () { return Promise.resolve(); },
    clients: { claim: function () { return Promise.resolve(); } }
  };
  var ctx = { self: self, caches: cachesFake, Response: Response, Promise: Promise, URL: URL, console: console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return handlers;
}

function fireLifecycle(handlers, type) {
  var waits = [];
  (handlers[type] || []).forEach(function (fn) { fn({ waitUntil: function (p) { waits.push(p); } }); });
  return Promise.all(waits);
}

function fireFetch(handlers, request) {
  var out = null;
  (handlers.fetch || []).forEach(function (fn) { fn({ request: request, respondWith: function (p) { out = p; } }); });
  return Promise.resolve(out);
}

function shellList() {
  var m = /var SHELL = \[([\s\S]*?)\];/.exec(SRC);
  if (!m) return [];
  return (m[1].match(/"[^"]+"/g) || []).map(function (s) { return s.slice(1, -1); });
}

(async function () {
  var SHELL = shellList();
  ok("the worker declares a shell to cache", SHELL.length > 0, String(SHELL.length));

  /* ---------- install with everything present ---------- */
  var good = fakeCaches(null);
  var h = load(good);
  ok("the worker registers an install handler", (h.install || []).length === 1);
  await fireLifecycle(h, "install");
  var cached = await good.open("voice-v2").then(function (c) { return c.keys(); });
  eq("install caches every file in the shell", cached.length, SHELL.length);
  ok("install caches the app page itself", cached.indexOf(SCOPE + "index.html") >= 0, cached.join(", "));
  ok("the cache is versioned, so a fixed shell replaces the old one", !!good._stores["voice-v2"], Object.keys(good._stores).join(", "));

  /* ---------- install with one file missing: the fix ---------- */
  var broken = fakeCaches("./export-kit.js");
  var h2 = load(broken);
  var threw = null;
  try { await fireLifecycle(h2, "install"); } catch (e) { threw = e; }
  ok("one missing file does not abort the install", threw === null, threw && threw.message);
  var partial = await broken.open("voice-v2").then(function (c) { return c.keys(); });
  eq("the rest of the shell is still cached", partial.length, SHELL.length - 1);
  ok("the missing file is the only one absent", partial.indexOf(SCOPE + "export-kit.js") < 0);

  /* ---------- activate drops older caches ---------- */
  var mixed = fakeCaches(null);
  await mixed.open("voice-v1");
  await mixed.open("voice-v2");
  var h3 = load(mixed);
  await fireLifecycle(h3, "activate");
  ok("an older cache is deleted on activate", !mixed._stores["voice-v1"], Object.keys(mixed._stores).join(", "));
  ok("the current cache is kept", !!mixed._stores["voice-v2"]);

  /* ---------- fetch: a cached file, an uncached page, a POST ---------- */
  var live = fakeCaches(null);
  var h4 = load(live);
  await fireLifecycle(h4, "install");

  var hit = await fireFetch(h4, { url: "https://x.test/play/app.js", method: "GET", mode: "no-cors" });
  ok("a cached file is served from the cache", !!hit && (await hit).url === "https://x.test/play/app.js",
    hit ? JSON.stringify(await hit) : "no response");

  var miss = await fireFetch(h4, { url: "https://x.test/play/not-in-shell.html", method: "GET", mode: "navigate" });
  ok("an uncached page gets an offline page", !!miss);
  var body = miss ? await (await miss).text() : "";
  ok("the offline page names this app", /Reopen Voice from its home page/.test(body), body);
  ok("the offline page does not name another app", !/Doc Diff/.test(body), body);

  var post = await fireFetch(h4, { url: "https://x.test/play/app.js", method: "POST", mode: "no-cors" });
  ok("a POST is left alone", post === null);

  var total = passed + failed.length;
  if (!total) { console.error("sw-tests: 0 assertions ran. That is a failure, not a pass."); process.exit(1); }
  if (failed.length) {
    console.error("sw-tests: " + passed + "/" + total + " passed, " + failed.length + " FAILED");
    failed.forEach(function (f) { console.error("  FAIL " + f); });
    process.exit(1);
  }
  console.log("sw-tests: " + passed + "/" + total + " assertions passed");
})();
