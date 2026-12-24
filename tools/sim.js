/* Headless balance check. Runs the real engine and data under Node with a few
   scripted play styles and prints how each release went.
   Usage: node tools/sim.js [par|lazy|greedy|casual|crunch|chaos]
   casual never hires or touches a flask. crunch does the same with crunch switched on whenever it is off.
   chaos is casual with a random answer to every card. As in the game, a wrong answer to a
   decision the real studio faced is overruled, so only the free decisions are truly random. */
'use strict';
var load = require('./load').load;

var HANDS_OFF = { casual: 1, crunch: 1, chaos: 1 };

/* Hire toward a multiple of the real studio's headcount, in the par mix. */
function staffUp(E, S, mode) {
  if (HANDS_OFF[mode]) return;
  var mult = mode === 'lazy' ? 0.6 : mode === 'greedy' ? 1.35 : 1.0;
  var want = E.parHeadcount(S.week + 20) * mult;
  while (E.headcount(S) + 2 > E.capacity(S) && E.nextOffice(S) && S.money > E.nextOffice(S).cost * 1.5) E.moveOffice(S);
  var guard = 0;
  while (E.headcount(S) < want && E.canHire(S) > 0 && guard++ < 400) {
    var best = null, gap = -1e9;
    E.DEPTS.forEach(function (d) {
      var g = want * E.COMP[d] - S.staff[d];
      if (g > gap) { gap = g; best = d; }
    });
    if (S.money < E.hireCost(S, 1) * 6 || !E.hire(S, best, 1)) break;
  }
}

/* Plays one whole game in one of the styles above and returns how it went. The tests use this too.
   G is a loaded game from tools/load.js. on.launch(S, result) runs at each release, on.tick(S) after every tick. */
function play(G, mode, on) {
  var E = G.engine, U = G.util, S = E.newGame();
  var out = { S: S, ticks: 0, modals: 0, broke: 0, minMoney: 1e12, brokeAt: [] };
  on = on || {};
  while (!S.over && out.ticks < 20000) {
    if (S.pending) {
      out.modals++;
      var t = S.pending.type;
      if (t === 'intro') {
        var dl = E.cycle(S).dilemma;
        E.resolveIntro(S, !dl ? null : mode !== 'chaos' ? 0 : dl.free ? Math.floor(E.rand() * dl.choices.length) : (dl.canon || 0));
        staffUp(E, S, mode);
      } else if (t === 'event') {
        var ev = E.pendingEvent(S), fixed = ev.date && !ev.free;
        if (ev.id === 'sys_broke') { out.broke++; out.brokeAt.push(U.fmtDate(S.week)); }
        E.choose(S, mode !== 'chaos' ? 0 : fixed ? (ev.canon || 0) : Math.floor(E.rand() * E.choices(S, ev).length));
      } else if (t === 'launch') {
        if (on.launch) on.launch(S, S.pending.result);
        E.closeLaunch(S);
      } else break;
      continue;
    }
    // Press the desync button like a player would.
    if (S.week % 6 === 0 && !HANDS_OFF[mode]) E.clickRequest(S, 'desync');
    if (mode === 'crunch' && !S.crunch && S.sanity > 60) S.crunch = true;
    E.tick(S); out.ticks++;
    if (on.tick) on.tick(S);
    if (S.money < out.minMoney) out.minMoney = S.money;
  }
  return out;
}

function main() {
  var G = load(), E = G.engine, U = G.util;
  var mode = process.argv[2] && process.argv[2][0] !== '-' ? process.argv[2] : 'par';
  var o = play(G, mode, {
    launch: function (S, r) {
      console.log([U.fmtDate(r.week).padEnd(9), (r.ver + ' ' + r.name).slice(0, 34).padEnd(34),
        'Q' + r.quality.toFixed(2), 'c' + r.contentQ.toFixed(2), 'p' + r.polishQ.toFixed(2),
        r.futQ != null ? 'f' + r.futQ.toFixed(2) : '     ',
        r.online ? (U.short(r.peak) + '/' + U.short(r.realPeak)).padEnd(13) : ''.padEnd(13),
        (r.crash ? 'CRASH' : r.queue ? 'queue' : '     '), 'b' + r.bugs,
        'mood' + Math.round(S.mood), 'hype' + Math.round(r.hype), 'san' + Math.round(S.sanity), 'debt' + Math.round(S.debt),
        'staff' + E.headcount(S) + '/' + Math.round(E.parHeadcount(S.week)), U.money(S.money)].join(' '));
    }
  });
  var S = o.S, e = E.ending(S);
  console.log('\nmode=' + mode + ' ticks=' + o.ticks + ' modals=' + o.modals + ' broke=' + o.broke +
    ' minMoney=' + U.money(o.minMoney) + ' final=' + U.money(S.money) + ' revenue=' + U.money(e.revenue));
  console.log('beat ' + e.beat + '/' + e.launches + ' avgQ=' + e.avgQ.toFixed(2) + ' vsReality=' + e.vsReality.toFixed(2) +
    ' mood=' + Math.round(e.mood) + ' vision=' + Math.round(e.vision) + ' eggs=' + e.eggs + '/' + e.eggTotal +
    ' fired=' + Object.keys(S.fired).length + ' feed posts seen=' + Object.keys(S.seen).length);
  if (o.brokeAt.length) console.log('broke in: ' + o.brokeAt.join(', '));
}

if (require.main === module) main();
module.exports = { play: play };
