/* The statistics Worker, with a stand-in for its database. */
'use strict';
var test = require('node:test'), assert = require('node:assert/strict'), path = require('path'), url = require('url');
var L = require('../tools/load'), G = L.load(), play = require('../tools/sim').play;
var SITE = 'https://ggg-simulator.com';

async function send(pathname, body, o) {
  o = o || {};
  var worker = (await import(url.pathToFileURL(path.join(L.ROOT, 'worker/stats.js')).href)).default, rows = [];
  var env = {
    ASSETS: { fetch: function () { return new Response('page'); } },
    DB: { prepare: function () { return { bind: function () { var args = Array.from(arguments); return { run: async function () { rows.push(args); } }; } }; } }
  };
  var res = await worker.fetch(new Request(SITE + pathname, { method: o.method || 'POST', body: o.method === 'GET' ? undefined : body || '', headers: { Origin: o.origin || SITE } }), env);
  return { status: res.status, rows: rows };
}
/* The same record js/stats.js sends at the end of a game. */
function record() {
  var S = play(G, 'par').S, E = G.engine;
  return {
    id: '0123456789abcdef', week: S.week, launches: S.history.length, last: S.history[S.history.length - 1].id, ended: true, secs: 9999,
    money: Math.round(S.money), staff: E.headcount(S), par: Math.round(E.parHeadcount(S.week)), mood: Math.round(S.mood), sanity: Math.round(S.sanity),
    beat: S.tot.beat, eggs: E.eggCount(S), narrow: false, depth: 1,
    trail: S.history.map(function (h) { return [h.id, h.quality, h.online && !h.est && h.realPeak ? h.peak / h.realPeak : null]; })
  };
}

test('a finished game fits in one record and keeps every release', async function () {
  var r = await send('/api/run', JSON.stringify(record()));
  assert.equal(r.status, 204);
  var row = r.rows[0];
  assert.equal(row[4], 'c_sim');
  assert.deepEqual(JSON.parse(row[row.length - 1]).map(function (t) { return t[0]; }), Array.from(G.data.cycles, function (c) { return c.id; }));
});

test('only the game\'s own pages can write, and only valid records', async function () {
  assert.equal((await send('/api/run', '{}', { origin: 'https://example.com' })).status, 403);
  assert.equal((await send('/api/run', 'not json')).status, 400);
  assert.equal((await send('/api/run', JSON.stringify(Object.assign(record(), { id: 'x' })))).status, 400);
  assert.equal((await send('/api/run', ' '.repeat(7000))).status, 400);
  assert.equal((await send('/api/visit', '', { method: 'GET' })).status, 405);
  assert.equal((await send('/', '', { method: 'GET' })).status, 200);
});
