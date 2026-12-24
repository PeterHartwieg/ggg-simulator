/* Loads the game's rules and data under Node, for tools/sim.js and the tests.
   Every call returns its own copy, so one run cannot disturb the next. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..');

/* The scripts in index.html that hold no browser code, in the order the page loads them. */
var FILES = ['js/util.js', 'js/data/tune.js', 'js/data/cycles.js', 'js/data/events.js', 'js/data/randoms.js',
  'js/data/requests.js', 'js/data/feed.js', 'js/data/eggs.js', 'js/engine.js', 'js/chronicle.js'];

function load(seed) {
  var ctx = { console: console, Math: Math, Date: Date, JSON: JSON };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  FILES.forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }); });
  var G = ctx.GGG;
  seed = seed == null ? 12345 : seed;
  G.engine.rand = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  G.engine.init();
  return G;
}

module.exports = { load: load, ROOT: ROOT, FILES: FILES };
