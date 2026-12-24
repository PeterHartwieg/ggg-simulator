/* Plays whole games with the real engine and data, and checks the rules a player relies on. */
'use strict';
var test = require('node:test'), assert = require('node:assert/strict');
var load = require('../tools/load').load, play = require('../tools/sim').play;

function started(seed) { var G = load(seed), S = G.engine.newGame(); return { G: G, E: G.engine, S: S }; }
/* Answers whatever comes up with its first choice until the game reaches a date. */
function until(g, iso) {
  var E = g.E, S = g.S, end = g.G.util.weekOf(iso);
  while (S.week < end || S.pending) step(E, S);
}
function step(E, S) {
  if (!S.pending) E.tick(S);
  else if (S.pending.type === 'intro') E.resolveIntro(S, E.cycle(S).dilemma ? 0 : null);
  else if (S.pending.type === 'event') E.choose(S, 0);
  else E.closeLaunch(S);
}

function checkState(S, mode) {
  var where = mode + ', week ' + S.week;
  ['money', 'players', 'peak', 'floor', 'decay', 'mtxQ', 'revMult', 'rep'].forEach(function (k) { assert.ok(Number.isFinite(S[k]), k + ' is ' + S[k] + ', ' + where); });
  ['mood', 'hype', 'vision', 'sanity', 'debt'].forEach(function (k) { assert.ok(S[k] >= 0 && S[k] <= 100, k + ' is ' + S[k] + ', ' + where); });
  Object.keys(S.staff).forEach(function (d) { assert.ok(Number.isInteger(S.staff[d]) && S.staff[d] >= 0, d + ' is ' + S.staff[d] + ', ' + where); });
  assert.equal(Object.values(S.alloc).reduce(function (a, b) { return a + b; }, 0), 10, 'flask shares, ' + where);
}

['par', 'lazy', 'greedy', 'casual', 'crunch', 'chaos'].forEach(function (mode) {
  test('a ' + mode + ' game ships every release with sane numbers', function () {
    [1, 2, 3].forEach(function (seed) {
      var G = load(seed), o = play(G, mode, { tick: function (S) { checkState(S, mode); } }), S = o.S;
      assert.equal(S.over, true);
      assert.deepEqual(Array.from(S.history, function (r) { return r.id; }), Array.from(G.data.cycles, function (c) { return c.id; }));
      var e = G.engine.ending(S);
      assert.ok(e.beat <= e.launches && Number.isFinite(e.vsReality));
    });
  });
});

/* The game is meant to be easy, so its history carries it. This fails if a balance change turns it hard. */
test('a player who never hires or touches a flask still does about as well as the real studio', function () {
  [1, 2, 3].forEach(function (seed) {
    var G = load(seed), e = G.engine.ending(play(G, 'casual').S);
    assert.ok(e.vsReality > 0.85 && e.vsReality < 1.15, 'players against the real studio: ' + e.vsReality);
    assert.ok(e.money > 0);
  });
});

test('playing well beats playing lazily', function () {
  function score(mode) { var G = load(7); return G.engine.ending(play(G, mode).S).vsReality; }
  assert.ok(score('par') > score('lazy'));
});

test('a game loaded from its save goes on exactly as the one that never stopped', function () {
  var a = started(5), b = started(5), i;
  until(a, '2014-06-01'); until(b, '2014-06-01');
  b.S = JSON.parse(JSON.stringify(b.S));
  for (i = 0; i < 400; i++) { step(a.E, a.S); step(b.E, b.S); }
  assert.equal(JSON.stringify(b.S), JSON.stringify(a.S));
});

test('flask clicks always share out the whole team, and the release keeps its fifth', function () {
  var g = started(), E = g.E, S = g.S, i;
  until(g, '2015-01-01');
  for (i = 0; i < 400; i++) {
    E.setPip(S, E.STREAMS[Math.floor(E.rand() * 5)], E.rand() < 0.5 ? 1 : -1);
    assert.ok(S.alloc.content >= 2 && E.freePips(S) >= 0);
    E.STREAMS.forEach(function (s) { assert.ok(S.alloc[s] >= 0); });
  }
});

test('hiring stops at the candidates, the desks and the cash', function () {
  var g = started(), E = g.E, S = g.S;
  S.money = 1e9; S.hiresLeft = 2;
  assert.equal(E.hire(S, 'art', 99), 2);
  assert.equal(E.hire(S, 'art', 1), 0);
  S.hiresLeft = 99;
  E.hire(S, 'art', 99);
  assert.equal(E.headcount(S), E.capacity(S));
  S = E.newGame(); S.money = 0;
  assert.equal(E.hire(S, 'art', 1), 0);
});

test('a layoff never takes the last programmer or designer', function () {
  var g = started(), E = g.E, S = g.S, guard = 0;
  S.staff = { code: 6, art: 4, design: 5, qa: 2, comm: 1 };
  while (E.layoff(S) && guard++ < 100) { /* keep going until nobody is left to let go */ }
  assert.deepEqual(Object.assign({}, S.staff), { code: 1, art: 0, design: 1, qa: 0, comm: 0 });
});

test('a request costs its hours once, and only if they are there', function () {
  var g = started(), E = g.E, S = g.S;
  until(g, '2014-06-20');
  S.cyc.pts.content = 0;
  assert.equal(E.buildRequest(S, 'filter').ok, false);
  S.cyc.pts.content = 100;
  assert.equal(E.buildRequest(S, 'filter').ok, true);
  assert.equal(S.cyc.pts.content, 100 - 1200 / 40);
  assert.ok(!E.openRequests(S).some(function (r) { return r.id === 'filter'; }));
});

test('a release can be corrupted once', function () {
  var g = started(), E = g.E, S = g.S;
  assert.equal(E.vaal(S), null);
  S.flags.vaal = 1;
  assert.ok(E.vaal(S));
  assert.equal(E.vaal(S), null);
});
