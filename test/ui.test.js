/* Runs the real js/ui.js on a stand-in page, for the few screen rules that protect a save.
   The stand-in has no layout and no Tab order: it checks what is shut off and what the buttons do. */
'use strict';
var test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
var L = require('../tools/load'), play = require('../tools/sim').play;
var SAVE = 'ggg-sim-save-v1';

function page(saved) {
  var els = {}, handlers = {}, store = {};
  store[SAVE] = saved;
  function el() {
    var kids = {}, attrs = {};
    var e = {
      style: { setProperty: function () {} }, classList: { add: function () {}, remove: function () {}, toggle: function () {} },
      className: '', innerHTML: '', children: [], inert: false, scrollTop: 0,
      querySelector: function (q) { return kids[q] || (kids[q] = el()); }, querySelectorAll: function () { return []; },
      getAttribute: function (k) { return k in attrs ? attrs[k] : null; }, setAttribute: function (k, v) { attrs[k] = v; }, removeAttribute: function (k) { delete attrs[k]; },
      addEventListener: function () {}, insertAdjacentHTML: function () {}, focus: function () { doc.activeElement = e; }, blur: function () {}
    };
    return e;
  }
  function on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); }
  var doc = {
    body: el(), documentElement: el(), activeElement: null, baseURI: 'http://localhost/', addEventListener: on, createElement: el,
    querySelector: function () { return null; }, getElementById: function (id) { return els[id] || (els[id] = el()); }
  };
  var G = L.load(1);
  G.art = { embers: function () {}, drawChart: function () {} };
  G.audio = { play: function () {}, level: function () { return 50; } };
  G.stats = { visit: function () {}, begin: function () {}, resume: function () {}, end: function () {}, launch: function () {} };
  G.artOverrides = { logo: 'logo.png', title: 'title.png', background: 'bg.png' };
  var ctx = {
    GGG: G, document: doc, URL: URL, Image: function () {}, setTimeout: function () { return 1; }, clearTimeout: function () {}, addEventListener: function () {},
    localStorage: { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function (k) { delete store[k]; } }
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(L.ROOT, 'js/ui.js'), 'utf8'), ctx, { filename: 'js/ui.js' });
  G.ui.boot();
  return {
    $: doc.getElementById, doc: doc, save: function () { return store[SAVE]; },
    key: function (k) { handlers.keydown.forEach(function (fn) { fn({ key: k, code: k, target: doc.body, preventDefault: function () {} }); }); }
  };
}

test('nothing behind the chronicle can be reached, so it cannot erase the finished game', function () {
  var saved = JSON.stringify(play(L.load(1), 'casual').S), p = page(saved);
  assert.match(p.$('title').innerHTML, /id="t-past"/);
  p.$('t-past').onclick();
  assert.equal(p.$('modal-root').className, 'open');
  assert.equal(p.$('title').inert, true);
  assert.equal(p.$('app').inert, true);
  p.$('t-new').onclick();
  assert.equal(p.save(), saved);

  p.key('Escape');
  assert.equal(p.$('modal-root').className, '');
  assert.equal(p.$('title').inert, false);
  assert.equal(p.$('app').inert, false);
  assert.equal(p.doc.activeElement, p.$('t-past'));
  p.$('t-new').onclick();
  assert.equal(JSON.parse(p.save()).history.length, 0);
});
