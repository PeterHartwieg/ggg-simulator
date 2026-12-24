/* The chronicle must tell what happened in a game correctly, for new saves and for ones from before it existed. */
'use strict';
var test = require('node:test'), assert = require('node:assert/strict');
var load = require('../tools/load').load, play = require('../tools/sim').play;

function setup() {
  var G = load(3), S = G.engine.newGame();
  S.pending = null;
  return { G: G, E: G.engine, C: G.chronicle, D: G.data, S: S };
}
function put(g, id) { g.S.pending = { type: 'event', id: id }; return g.D.events.concat(g.D.randoms, g.D.system).find(function (e) { return e.id === id; }); }
var ALL = { filter: 'all', newest: false };

test('an overruled answer keeps both what the player said and what happened', function () {
  var g = setup(), ev = put(g, 'e_invest1');
  g.E.choose(g.S, 0, 1);
  var e = g.C.entries(g.S)[0];
  assert.equal(e.how, 'overruled');
  assert.equal(e.said, ev.choices[1].label);
  assert.equal(e.did, ev.choices[0].label);
  assert.equal(e.result, ev.choices[0].result);
  assert.equal(e.reality, ev.reality);
});

test('a right answer, no answer and a free answer are told apart', function () {
  var g = setup();
  put(g, 'e_invest1'); g.E.choose(g.S, 0, 0);
  g.S.week++; put(g, 'e_invest1'); g.E.choose(g.S, 0, null);
  g.S.week++; put(g, 'sys_notready'); g.E.choose(g.S, 1, 1);
  g.S.week++; put(g, 'r_mirror'); g.E.choose(g.S, 0);
  var list = g.C.entries(g.S), sum = g.C.summary(list);
  assert.deepEqual(Array.from(list, function (e) { return e.how; }), ['same', 'late', 'free', 'news']);
  assert.deepEqual([sum.asked, sum.same], [1, 1]);
});

test('a release\'s opening question is told too', function () {
  var g = setup(), c = g.D.cycles[0];
  g.E.resolveIntro(g.S, 0, 2);
  var e = g.C.entries(g.S)[0];
  assert.deepEqual([e.how, e.said, e.did, e.title], ['overruled', c.dilemma.choices[2].label, c.dilemma.choices[0].label, c.name]);
});

/* The first choice of this event only shows once the shop is open, so on screen the others move up by one. */
test('an answer is right even when some choices were closed that week', function () {
  var g = setup(), ev = put(g, 'sys_broke'), open;
  assert.ok(ev.choices[0].cond);
  open = g.E.choices(g.S, ev);
  assert.equal(open.length, ev.choices.length - 1);
  g.E.choose(g.S, 1, 1);
  assert.equal(g.C.entries(g.S)[0].did, open[1].label);
});

test('a result that depended on the game is told as it was that day', function () {
  var g = setup(), ev = put(g, 'e_exilecon19'), text = g.E.choose(g.S, 0).text;
  assert.equal(typeof ev.choices[0].result, 'function');
  assert.equal(g.C.entries(g.S)[0].result, text);
});

test('a save from before answers were kept claims nothing it cannot know', function () {
  var g = setup();
  g.S.log = [{ w: 1, id: 'e_invest1', pick: 0 }, { w: 2, id: 'sys_broke', pick: 1 }, { w: 3, id: 'c_sim', pick: 0 }, { w: 4, id: 'gone', pick: 0 }];
  var list = g.C.entries(g.S), html = g.C.html(g.S, ALL);
  assert.deepEqual(Array.from(list, function (e) { return e.how; }), ['unknown', 'vague', 'free']);
  assert.equal(list[1].did, '');
  assert.equal(g.C.summary(list).asked, 0);
  assert.ok(html.indexOf('You said') < 0);
});

test('a whole game is told in order, with nothing missing', function () {
  var G = load(3), S = JSON.parse(JSON.stringify(play(G, 'chaos').S)), list = G.chronicle.entries(S), i;
  var built = Object.values(S.req).filter(function (r) { return r.built != null; }).length;
  assert.equal(list.length, S.history.length + S.log.length + built);
  for (i = 1; i < list.length; i++) assert.ok(list[i].w >= list[i - 1].w);
  assert.equal(G.chronicle.summary(list).beat, S.tot.beat);
  assert.equal(G.chronicle.summary(list).launches, S.tot.launches);
  /* The question that opens a release follows the launch that ended the same week. */
  var alpha = list.findIndex(function (e) { return e.id === 'c_alpha' && e.kind === 'history'; });
  assert.equal(list[alpha - 1].id, 'c_proto');
  var html = G.chronicle.html(S, ALL);
  assert.ok(!/undefined|NaN|\[object/.test(html));
  assert.equal(html.match(/<article/g).length, list.length);
});

test('the chart leaves out launches with no public figure and shows which side won', function () {
  var g = setup();
  function launch(id, peak, real, est) { return { kind: 'release', id: id, title: id, w: g.S.week += 60, launch: { online: true, est: est, peak: peak, realPeak: real } }; }
  var html = g.C.chart([launch('a', 90, 100), launch('b', 150, 100), launch('c', 1, 1, true)]);
  assert.equal(html.match(/<button/g).length, 2);
  assert.match(html, /data-id="a"[^>]*><i class="down" style="height:10\.0%"/);
  assert.match(html, /data-id="b"[^>]*><i class="up" style="height:50\.0%"/);
});

test('filters and order change the list, and text is escaped', function () {
  var g = setup();
  put(g, 'e_invest1').title = '<b>&'; g.E.choose(g.S, 0, 0);
  g.S.week++; put(g, 'r_mirror'); g.E.choose(g.S, 0);
  var html = g.C.html(g.S, { filter: 'history', newest: false });
  assert.equal(html.match(/<article/g).length, 1);
  assert.ok(html.indexOf('&lt;b&gt;&amp;') > 0);
  html = g.C.html(g.S, { filter: 'all', newest: true });
  assert.ok(html.indexOf('A Mirror dropped') < html.indexOf('&lt;b&gt;&amp;'));
  assert.match(g.C.html(g.S, { filter: 'release', newest: true }), /Nothing of this kind yet/);
  assert.match(g.C.html(g.E.newGame(), ALL), /Nothing has happened yet/);
});
