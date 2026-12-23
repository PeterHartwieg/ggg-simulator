/* The chronicle: everything that has happened in a game so far, told again with what really happened.
   It reads the save and the data and returns plain lists and HTML text. No DOM in here, so the tests can run it. */
(function (root) {
  'use strict';
  var GGG = root.GGG, U = GGG.util, D = GGG.data, E = GGG.engine;
  var C = GGG.chronicle = {};

  /* Filters, in the order of their buttons. History is what the real studio went through, office life is made up. */
  C.FILTERS = [['all', 'Everything'], ['release', 'Releases'], ['history', 'Decisions and news'], ['office', 'Office life']];

  /* What the player answered, compared with history:
     same, overruled, late (no answer), free (history had no say), unknown (a save from before answers were kept). */
  function verdictOf(rec, canon, choices) {
    if (!choices || choices.length < 2) return 'news';
    if (rec.tried === undefined) return canon == null ? 'free' : 'unknown';
    if (rec.tried === null) return 'late';
    return canon == null ? 'free' : rec.tried === rec.pick ? 'same' : 'overruled';
  }
  function labelOf(choices, i) { return choices && choices[i] ? choices[i].label : ''; }

  function told(rec, o) {
    var pick = (o.choices || [])[rec.pick] || {}, how = verdictOf(rec, o.canon, o.choices);
    /* A save from before answers were kept counted only the choices that were open that week.
       Where some can be closed, its number no longer says which one it was, so nothing is claimed. */
    var vague = rec.tried === undefined && (o.choices || []).some(function (c) { return c.cond; });
    return {
      kind: o.kind, w: rec.w, rank: o.rank, id: rec.id, title: o.title, who: o.who || '', text: typeof o.text === 'function' ? '' : o.text || '',
      how: vague ? 'vague' : how, said: how === 'overruled' ? labelOf(o.choices, rec.tried) : '',
      did: vague ? '' : labelOf(o.choices, rec.pick),
      result: vague ? '' : rec.text || (typeof pick.result === 'string' ? pick.result : ''),
      reality: (!vague && pick.reality) || o.reality || '', photo: o.photo || null
    };
  }

  /* Oldest first. An entry whose release, event or request is no longer in the game is left out. */
  C.entries = function (S) {
    var out = [], cycles = {}, requests = {};
    D.cycles.forEach(function (c) { cycles[c.id] = c; });
    D.requests.forEach(function (r) { requests[r.id] = r; });
    (S.history || []).forEach(function (r) {
      var c = cycles[r.id];
      if (!c) return;
      out.push({ kind: 'release', w: r.week, rank: 1, id: r.id, title: c.name, ver: c.ver || '', text: c.blurb || '', reality: c.reality || '',
        launch: r, late: r.week - U.weekOf(c.date), photo: r.id });
    });
    (S.log || []).forEach(function (rec) {
      var c = cycles[rec.id], ev = E._eventById[rec.id];
      /* A release's opening question comes after the release that ended the same week. */
      if (c && c.dilemma) out.push(told(rec, { kind: 'history', rank: 2, title: c.name, who: 'Starting work', text: c.dilemma.text, choices: c.dilemma.choices, canon: E.canonOf(c), reality: c.dilemma.reality }));
      else if (ev) out.push(told(rec, { kind: ev.date ? 'history' : 'office', rank: 0, title: ev.title, who: ev.who, text: ev.text, choices: ev.choices, canon: E.canonOf(ev), reality: ev.reality, photo: ev.id }));
    });
    Object.keys(S.req || {}).forEach(function (id) {
      var r = requests[id];
      if (r && S.req[id].built != null) out.push({ kind: 'history', w: S.req[id].built, rank: 0, id: id, title: r.name, who: 'The players asked, you built it', text: r.what, how: 'news', said: '', did: '', result: r.done || '', reality: r.real || '', photo: null });
    });
    return out.map(function (e, i) { return [e, i]; })
      .sort(function (a, b) { return a[0].w - b[0].w || a[0].rank - b[0].rank || a[1] - b[1]; })
      .map(function (p) { return p[0]; });
  };

  /* asked counts only the questions the player answered and history settled. */
  C.summary = function (entries) {
    var s = { asked: 0, same: 0, launches: 0, beat: 0 };
    entries.forEach(function (e) {
      if (e.how === 'same' || e.how === 'overruled') { s.asked++; if (e.how === 'same') s.same++; }
      if (e.launch && e.launch.online && !e.launch.est) { s.launches++; if (e.launch.beat) s.beat++; }
    });
    return s;
  };

  /* ---------- HTML ---------- */

  var h = function (s) { return U.esc(s == null ? '' : s); };
  function signed(ratio) { var p = Math.round((ratio - 1) * 100); return (p > 0 ? '+' : p < 0 ? '\u2212' : '') + Math.abs(p) + '%'; }

  /* One bar per launch with a known Steam peak: up when it beat the real one, down when it did not.
     Bars go in order of release, not by date, so two launches a month apart stay readable. */
  C.chart = function (entries) {
    var L = entries.filter(function (e) { return e.launch && e.launch.online && !e.launch.est && e.launch.realPeak; });
    if (L.length < 2) return '';
    var reach = 0.2, year = null, apart = Math.max(4, Math.ceil(L.length / 8));
    L.forEach(function (e) { reach = Math.max(reach, Math.abs(e.launch.peak / e.launch.realPeak - 1)); });
    reach = Math.ceil(reach * 10) / 10;
    var lastLabel = -99, bars = L.map(function (e, i) {
      var r = e.launch.peak / e.launch.realPeak, size = Math.max(1.5, Math.abs(r - 1) / reach * 50), up = r >= 1, y = U.dateOf(e.w).getUTCFullYear(), mark = '';
      if (y !== year && i - lastLabel >= apart) { mark = '<small>' + y + '</small>'; lastLabel = i; }
      year = y;
      return '<button data-m="go" data-id="' + h(e.id) + '" tabindex="-1" data-tip="' + h(signed(r) + '  ' + e.title + '. You ' + U.num(e.launch.peak) + ', real ' + U.num(e.launch.realPeak) + '.') + '">' +
        '<i class="' + (up ? 'up' : 'down') + '" style="height:' + size.toFixed(1) + '%"></i>' + mark + '</button>';
    }).join('');
    return '<figure class="ch-chart"><figcaption><b>Your launches against the real Steam peaks</b><span class="up">Yours was bigger</span><span class="down">The real one was bigger</span></figcaption>' +
      '<div class="ch-plot"><em class="top">+' + Math.round(reach * 100) + '%</em><em class="mid">Same</em><em class="low">\u2212' + Math.round(reach * 100) + '%</em><div class="ch-bars">' + bars + '</div></div></figure>';
  };

  function real(text) { return text ? '<div class="ch-real"><b>What really happened</b><p>' + h(text) + '</p></div>' : ''; }
  function photo(id) {
    var o = GGG.artOverrides || {}, src = id && o.photos && o.photos[id], cap = src && (o.captions || {})[id], from = src && (o.sources || {})[id];
    return src ? '<figure class="ch-photo"><img loading="lazy" src="' + h(src) + '" alt="' + h(cap || '') + '"><figcaption>' + h(cap || '') +
      (from ? ' <a href="' + h(from) + '" target="_blank" rel="noopener">Source</a>' : '') + '</figcaption></figure>' : '';
  }
  function launchLine(e) {
    var r = e.launch, bits = ['<b class="t-' + h(r.tier) + '">' + h(E.verdict(r)) + '</b>'];
    if (r.online) bits.push(U.num(r.peak) + ' players at peak' + (r.est || !r.realPeak ? '' : ', the real one had ' + U.num(r.realPeak) + ' <b class="' + (r.beat ? 'up' : 'down') + '">' + signed(r.peak / r.realPeak) + '</b>'));
    if (r.crash) bits.push('servers crashed'); else if (r.queue) bits.push('login queue');
    if (r.bugs) bits.push(r.bugs + (r.bugs === 1 ? ' bug' : ' bugs'));
    if (e.late) bits.push(Math.abs(e.late) + (Math.abs(e.late) === 1 ? ' week ' : ' weeks ') + (e.late > 0 ? 'later' : 'earlier') + ' than the real one');
    return '<p class="ch-launch">' + bits.join('<span> \u00b7 </span>') + '</p>';
  }
  function answer(e) {
    var did = '<b>' + h(e.did) + '</b>';
    if (e.how === 'same') return '<p class="ch-did">You said ' + did + ' <span class="ch-tag">So did history</span></p>';
    if (e.how === 'overruled') return '<p class="ch-did">You said <s>' + h(e.said) + '</s></p><p class="ch-did">History said ' + did + '</p>';
    if (e.how === 'late') return '<p class="ch-did">You did not answer. It became ' + did + '</p>';
    if (e.how === 'unknown') return '<p class="ch-did">History said ' + did + '</p>';
    if (e.how === 'free') return '<p class="ch-did">You chose ' + did + '</p>';
    return '';
  }
  function entry(e) {
    var rel = e.kind === 'release';
    return '<article class="ch-' + e.kind + '"' + (rel ? ' data-rel="' + h(e.id) + '" tabindex="-1"' : '') + '><time>' + U.fmtDate(e.w) + '</time><div>' +
      '<h3>' + (rel && e.ver ? '<small>' + h(e.ver) + '</small> ' : '') + h(e.title) + (e.who ? ' <small>' + h(e.who) + '</small>' : '') + '</h3>' +
      (rel ? launchLine(e) : '') + photo(e.photo) + (e.text ? '<p>' + h(e.text) + '</p>' : '') +
      (rel ? '' : answer(e) + (e.result ? '<p class="ch-result">' + h(e.result) + '</p>' : '')) + real(e.reality) + '</div></article>';
  }

  /* o.filter is one of C.FILTERS, o.newest puts the latest entry on top. */
  C.html = function (S, o) {
    var all = C.entries(S), sum = C.summary(all), year = null;
    if (!all.length) return '<p class="ch-empty">Nothing has happened yet. Ship something.</p>';
    var list = all.filter(function (e) { return o.filter === 'all' || e.kind === o.filter; });
    if (o.newest) list = list.slice().reverse();
    var facts = [];
    if (sum.launches) facts.push('<b>' + sum.beat + ' of ' + sum.launches + '</b> launches beat the real Steam peak');
    if (sum.asked) facts.push('<b>' + sum.same + ' of ' + sum.asked + '</b> decisions went the way you wanted');
    return (facts.length ? '<p class="ch-sum">' + facts.join('<span> \u00b7 </span>') + '</p>' : '') + C.chart(all) +
      '<div class="ch-filters">' + C.FILTERS.map(function (f) {
        var n = f[0] === 'all' ? all.length : all.filter(function (e) { return e.kind === f[0]; }).length, on = f[0] === o.filter;
        return '<button class="btn' + (on ? ' on' : '') + '" data-m="filter" data-id="' + f[0] + '" aria-pressed="' + on + '">' + f[1] + ' <small>' + n + '</small></button>';
      }).join('') + '<button class="btn order" data-m="order">' + (o.newest ? 'Newest first' : 'Oldest first') + '</button></div>' +
      (list.length ? list.map(function (e) {
        var y = U.dateOf(e.w).getUTCFullYear(), top = y !== year ? '<h2>' + y + '</h2>' : '';
        year = y;
        return top + entry(e);
      }).join('') : '<p class="ch-empty">Nothing of this kind yet.</p>');
  };
})(typeof window !== 'undefined' ? window : globalThis);
