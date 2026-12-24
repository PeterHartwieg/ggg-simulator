/* Checks the tables in js/data/ against each other, the pictures on disk, the page and the statistics Worker. */
'use strict';
var test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
var L = require('../tools/load'), G = L.load(), D = G.data, E = G.engine, U = G.util;
var read = function (f) { return fs.readFileSync(path.join(L.ROOT, f), 'utf8'); };
var events = D.events.concat(D.randoms, D.system);

/* Every choice in the game, with a name to print when it is wrong. */
function choices() {
  var out = [];
  D.cycles.forEach(function (c) { if (c.dilemma) c.dilemma.choices.forEach(function (ch, i) { out.push([c.id + ' ' + i, ch]); }); });
  events.forEach(function (ev) { (ev.choices || []).forEach(function (ch, i) { out.push([ev.id + ' ' + i, ch]); }); });
  return out;
}
/* Every object of effects, wherever it hangs. */
function effects() {
  var out = choices().filter(function (c) { return c[1].fx; }).map(function (c) { return [c[0], c[1].fx]; });
  D.requests.forEach(function (r) { if (r.fx) out.push([r.id, r.fx]); });
  D.cycles.forEach(function (c) { if (c.onLaunch && typeof c.onLaunch !== 'function') out.push([c.id + ' launch', c.onLaunch]); });
  return out;
}

test('ids are unique across releases, events and requests', function () {
  var seen = {};
  D.cycles.concat(events, D.requests).forEach(function (x) { assert.ok(!seen[x.id], 'used twice: ' + x.id); seen[x.id] = 1; });
});

test('dates are real calendar dates, and releases are in order', function () {
  function day(iso, who) {
    assert.match(iso, /^\d{4}-\d{2}-\d{2}$/, who);
    var t = new Date(iso + 'T00:00:00Z');
    assert.equal(isNaN(t) ? '' : t.toISOString().slice(0, 10), iso, who);
  }
  D.cycles.forEach(function (c, i) {
    day(c.date, c.id);
    if (i) assert.ok(U.weekOf(c.date) > U.weekOf(D.cycles[i - 1].date), c.id + ' comes after ' + D.cycles[i - 1].id);
  });
  D.events.forEach(function (ev) { day(ev.date, ev.id); });
  D.requests.forEach(function (r) { day(r.from, r.id); if (r.until) day(r.until, r.id); if (r.earliest) day(r.earliest, r.id); });
});

test('every event fires before the last release', function () {
  var last = U.weekOf(D.cycles[D.cycles.length - 1].date);
  D.events.forEach(function (ev) { assert.ok(ev._w <= last, ev.id); });
});

test('choices have a label, and the historic answer is one of them', function () {
  choices().forEach(function (c) { assert.ok(c[1].label, c[0]); });
  D.cycles.filter(function (c) { return c.dilemma; }).concat(D.events).forEach(function (x) {
    var canon = E.canonOf(x), list = x.dilemma ? x.dilemma.choices : x.choices;
    if (canon != null) assert.ok(list[canon], x.id + ' has no choice ' + canon);
  });
});

test('effects name things that exist', function () {
  var known = ['money', 'moneyW', 'revW', 'mood', 'hype', 'vision', 'sanity', 'debt', 'rep', 'staff', 'staffPct', 'flags', 'unlock', 'peak', 'ret', 'rev',
    'q', 'content', 'polish', 'future', 'futScale', 'revMult', 'players', 'delay', 'hero', 'office', 'egg', 'post', 'fn'];
  effects().forEach(function (e) {
    var fx = e[1];
    Object.keys(fx).forEach(function (k) { assert.ok(known.indexOf(k) >= 0, e[0] + ' uses unknown effect ' + k); });
    if (fx.egg) assert.ok(D.eggs[fx.egg], e[0] + ' names no secret: ' + fx.egg);
    if (fx.hero) assert.ok(D.heroes[fx.hero], e[0] + ' names no hero: ' + fx.hero);
    if (fx.staff) Object.keys(fx.staff).forEach(function (d) { assert.ok(D.depts[d], e[0] + ' names no department: ' + d); });
  });
  D.futures.forEach(function (f) { assert.ok(D.cycles.some(function (c) { return c.id === f.cycle; }), f.id); });
  D.feed.forEach(function (p) {
    ['lg', 'next'].forEach(function (k) { if (p[k]) assert.ok(D.cycles.some(function (c) { return c.id === p[k]; }), 'post about no release: ' + p.t); });
  });
});

/* These belonged to an older screen with an office to poke around in. Nothing in the game gives them any more,
   so the counter in the menu can never reach its total. Take a name off this list when it can be found again. */
var LOST = ['kiwi', 'banana1', 'banana2', 'banana3', 'mirror', 'board', 'rack'];
test('every secret can be found, except the known lost ones', function () {
  var code = ['js/data/cycles.js', 'js/data/events.js', 'js/data/randoms.js', 'js/data/requests.js', 'js/data/eggs.js', 'js/engine.js', 'js/ui.js'].map(read).join('\n');
  var lost = Object.keys(D.eggs).filter(function (id) { return !new RegExp("([eE]gg: '" + id + "')|(egg\\(S, '" + id + "'\\))").test(code); });
  assert.deepEqual(lost.sort(), LOST.slice().sort());
});

test('pictures in the manifest are on disk and belong to something', function () {
  var ctx = { GGG: {} };
  ctx.window = ctx.globalThis = ctx;
  require('vm').runInNewContext(read('art/manifest.js'), ctx);
  var art = ctx.GGG.artOverrides, ids = {};
  D.cycles.concat(events, D.requests).forEach(function (x) { ids[x.id] = 1; });
  ['images', 'releaseLogos', 'photos'].forEach(function (k) {
    Object.keys(art[k]).forEach(function (id) { assert.ok(fs.existsSync(path.join(L.ROOT, art[k][id])), k + ' ' + id + ': ' + art[k][id]); });
  });
  Object.keys(art.photos).forEach(function (id) {
    assert.ok(ids[id], 'photo for nothing: ' + id);
    assert.ok(art.captions[id] && /^https?:/.test(art.sources[id]), 'photo without caption or source: ' + id);
  });
});

test('the page loads every script, in an order the engine works in', function () {
  var tags = Array.from(read('index.html').matchAll(/<script src="([^"]+)"/g)).map(function (m) { return m[1]; });
  tags.forEach(function (f) { assert.ok(fs.existsSync(path.join(L.ROOT, f)), f); });
  assert.deepEqual(tags.filter(function (f) { return L.FILES.indexOf(f) >= 0; }), L.FILES);
});

test('tests and tools stay off the public site', function () {
  var ignored = read('.assetsignore').split(/\r?\n/);
  ['test', 'tools', 'worker', 'research'].forEach(function (d) { assert.ok(ignored.indexOf(d) >= 0, d); });
});
