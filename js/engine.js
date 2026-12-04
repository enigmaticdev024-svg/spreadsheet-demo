/* Payroll Hours + Tips engine.
 * Pure calculation, no DOM. Same rules as the Excel prototype, so both give identical numbers.
 * Works in the browser (window.PayrollEngine) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PayrollEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAYS = 14;
  var WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MS_DAY = 86400000;
  var TOL = 0.005;

  var CHECKS = [
    { label: 'Hours entered for this period = hours in Daily Summary', kind: 'diff', fmt: 'hrs',
      help: 'If different: a shift has a name that is not on the employee list. See the Hours status column.' },
    { label: 'Tips entered for this period = tips allocated to employees', kind: 'diff', fmt: 'money',
      help: 'If different: tips were entered for a day nobody worked (Pooled) or for an unknown employee (Individual). See the Tips status column.' },
    { label: 'Days (or entries) with tips but no hours worked', kind: 'count',
      help: 'Tips can only be linked to hours on the same day. Move the tips to the day they were earned, or add the missing shift.' },
    { label: 'Shifts dated outside the pay period', kind: 'count',
      help: 'These shifts are ignored. Check the date, or the pay period start in Setup.' },
    { label: 'Rows with an unknown employee name', kind: 'count',
      help: 'Pick names from the list so they exactly match the employee list in Setup.' },
    { label: 'Shifts missing a date or clock in/out time', kind: 'count',
      help: 'Complete the shift row on the Hours tab.' },
    { label: 'Shifts over 16 hours or negative', kind: 'count',
      help: 'Usually a typo, such as AM/PM swapped or a break entered in hours instead of minutes.' },
  ];

  // ------------------------------------------------------------ helpers
  function dayNum(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    var p = iso.split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]) / MS_DAY;
  }
  function isoOf(n) { return new Date(n * MS_DAY).toISOString().slice(0, 10); }
  function minutes(hhmm) {
    if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
    var p = hhmm.split(':');
    return +p[0] * 60 + +p[1];
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function round2(x) { return Math.round(x * 100) / 100; }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] || 0; return s; }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  function rate(t, h) { return h === 0 ? null : t / h; }

  /** Hours for one shift: MOD(out-in,1)*24 - break/60, rounded to 2 dp (overnight-safe). */
  function shiftHours(inHHMM, outHHMM, brk) {
    var i = minutes(inHHMM), o = minutes(outHHMM);
    if (i === null || o === null) return null;
    return round2((((o - i) % 1440) + 1440) % 1440 / 60 - num(brk) / 60);
  }

  function weekdayOf(n) { return WD[(new Date(n * MS_DAY).getUTCDay() + 6) % 7]; }
  function labelOf(n) { var d = new Date(n * MS_DAY); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); }

  // ------------------------------------------------------------ main
  function compute(state) {
    var start = dayNum(state.start);
    var end = start + DAYS - 1;
    var mode = state.mode === 'Individual' ? 'Individual' : 'Pooled';

    var dates = [];
    for (var k = 0; k < DAYS; k++) {
      var n = start + k;
      dates.push({ iso: isoOf(n), weekday: weekdayOf(n), label: labelOf(n), week: k < 7 ? 1 : 2 });
    }

    // roster (first occurrence of each non-blank name)
    var roster = [], idx = {};
    (state.employees || []).forEach(function (e) {
      var name = (e.name || '').trim();
      if (name && !(name in idx)) { idx[name] = roster.length; roster.push({ id: e.id, name: name, role: e.role || '' }); }
    });
    var H = roster.map(function () { return zeros(DAYS); });

    // ---- shifts
    var enteredHours = 0;
    var cnt = { outside: 0, unknown: 0, missing: 0, bad: 0 };
    var hoursByNameDate = {}; // any date, roster or not: used for "hours that day"
    var shifts = (state.shifts || []).map(function (s) {
      var name = (s.emp || '').trim();
      var d = dayNum(s.date);
      var hrs = name ? shiftHours(s.in, s.out, s.brk) : null;
      var inPeriod = d !== null && d >= start && d <= end;
      var week = d === null ? '' : inPeriod ? (d < start + 7 ? 'Week 1' : 'Week 2') : 'Outside';
      var status = '';
      if (name) {
        if (!(name in idx)) status = 'Unknown employee';
        else if (d === null) status = 'Missing date';
        else if (hrs === null) status = 'Missing time';
        else if (hrs < 0 || hrs > 16) status = 'Check hours';
        else if (!inPeriod) status = 'Outside period';
        else status = 'OK';
      }
      if (status === 'Unknown employee') cnt.unknown++;
      if (status === 'Missing date' || status === 'Missing time') cnt.missing++;
      if (status === 'Check hours') cnt.bad++;
      if (status === 'Outside period') cnt.outside++;

      if (hrs !== null && inPeriod) enteredHours += hrs;
      if (hrs !== null && d !== null) {
        var key = name + '|' + d;
        hoursByNameDate[key] = (hoursByNameDate[key] || 0) + hrs;
      }
      if (hrs !== null && inPeriod && name in idx) H[idx[name]][d - start] += hrs;
      return { emp: s.emp, date: s.date, in: s.in, out: s.out, brk: s.brk,
        hours: hrs, weekday: d === null ? '' : weekdayOf(d), week: week, status: status };
    });

    var teamH = zeros(DAYS);
    H.forEach(function (row) { row.forEach(function (h, k) { teamH[k] += h; }); });

    // ---- tips
    var pool = [];
    for (k = 0; k < DAYS; k++) {
      var p = (state.pool || [])[k] || {};
      var total = num(p.cash) + num(p.card);
      pool.push({ cash: p.cash, card: p.card, total: total, teamHours: teamH[k], perHour: rate(total, teamH[k]),
        status: total > 0 && teamH[k] === 0 ? 'Tips but no hours: not allocated' : '' });
    }

    var T = roster.map(function () { return zeros(DAYS); });
    var indivEntered = 0, indivNoHours = 0, indivUnknown = 0;
    var indiv = (state.indiv || []).map(function (t) {
      var name = (t.emp || '').trim();
      if (!name) return { emp: t.emp, date: t.date, cash: t.cash, card: t.card, total: null, hoursThatDay: null, status: '' };
      var d = dayNum(t.date);
      var amt = num(t.cash) + num(t.card);
      var hrsDay = d === null ? 0 : (hoursByNameDate[name + '|' + d] || 0);
      var inPeriod = d !== null && d >= start && d <= end;
      var status = !(name in idx) ? 'Unknown employee' : !inPeriod ? 'Outside period' : hrsDay === 0 ? 'Tips but no hours' : 'OK';
      if (inPeriod) indivEntered += amt;
      if (mode === 'Individual') {
        if (status === 'Unknown employee') indivUnknown++;
        if (status === 'Tips but no hours') indivNoHours++;
        if (inPeriod && name in idx) T[idx[name]][d - start] += amt;
      }
      return { emp: t.emp, date: t.date, cash: t.cash, card: t.card, total: amt, hoursThatDay: hrsDay, status: status };
    });

    if (mode === 'Pooled') {
      roster.forEach(function (e, i) {
        for (var k = 0; k < DAYS; k++) T[i][k] = teamH[k] === 0 ? 0 : pool[k].total * H[i][k] / teamH[k];
      });
    }

    // ---- per-employee and team rollups
    function pack(name, role, h, t) {
      var r = h.map(function (x, k) { return rate(t[k], x); });
      var wk = function (a) { return [sum(a.slice(0, 7)), sum(a.slice(7)), sum(a)]; };
      var wh = wk(h), wt = wk(t);
      var wdH = [], wdT = [], wdR = [];
      for (var j = 0; j < 7; j++) { wdH.push(h[j] + h[j + 7]); wdT.push(t[j] + t[j + 7]); wdR.push(rate(wdT[j], wdH[j])); }
      return {
        name: name, role: role, hours: h, tips: t, rate: r,
        totals: { hours: wh, tips: wt, rate: [rate(wt[0], wh[0]), rate(wt[1], wh[1]), rate(wt[2], wh[2])] },
        weekday: { hours: wdH, tips: wdT, rate: wdR, hoursTotal: sum(wdH), tipsTotal: sum(wdT), rateTotal: rate(sum(wdT), sum(wdH)) },
        daysWorked: h.filter(function (x) { return x > 0; }).length,
      };
    }
    var employees = roster.map(function (e, i) { return pack(e.name, e.role, H[i], T[i]); });
    var teamT = zeros(DAYS);
    T.forEach(function (row) { row.forEach(function (x, k) { teamT[k] += x; }); });
    var team = pack('Team', '', teamH, teamT);

    // ---- checks (mirror the Checks sheet)
    var tipsEntered = mode === 'Individual' ? indivEntered : sum(pool.map(function (p) { return p.total; }));
    var values = [
      { entered: enteredHours, summary: team.totals.hours[2] },
      { entered: tipsEntered, summary: team.totals.tips[2] },
      { count: mode === 'Individual' ? indivNoHours : pool.filter(function (p) { return p.status; }).length },
      { count: cnt.outside },
      { count: cnt.unknown + (mode === 'Individual' ? indivUnknown : 0) },
      { count: cnt.missing },
      { count: cnt.bad },
    ];
    var checks = CHECKS.map(function (c, i) {
      var v = values[i], out = { n: i + 1, label: c.label, kind: c.kind, fmt: c.fmt, help: c.help };
      if (c.kind === 'diff') { out.entered = v.entered; out.summary = v.summary; out.value = v.entered - v.summary; }
      else out.value = v.count;
      out.status = Math.abs(out.value) < TOL ? 'PASS' : 'CHECK';
      return out;
    });
    var needReview = checks.filter(function (c) { return c.status === 'CHECK'; }).length;

    // ---- insights (ties -> first weekday, like MATCH)
    function best(a) {
      var bi = -1, bv = -Infinity;
      a.forEach(function (v, i) { if (v !== null && v > bv) { bv = v; bi = i; } });
      return bi < 0 ? null : { weekday: dates[bi].weekday, value: bv };
    }
    var insights = { hours: best(team.weekday.hours), tips: best(team.weekday.tips), rate: best(team.weekday.rate) };

    // ---- explain one Daily Summary cell
    function explain(empIndex, k) {
      var e = employees[empIndex], d = start + k;
      var own = shifts.filter(function (s) { return (s.emp || '').trim() === e.name && dayNum(s.date) === d && s.hours !== null; });
      var out = { name: e.name, date: dates[k], mode: mode, hours: e.hours[k], tips: e.tips[k], rate: e.rate[k], shifts: own };
      if (mode === 'Pooled') {
        out.pool = pool[k].total; out.teamHours = teamH[k];
        out.share = teamH[k] === 0 ? 0 : e.hours[k] / teamH[k];
      } else {
        out.entries = indiv.filter(function (t) { return (t.emp || '').trim() === e.name && dayNum(t.date) === d; });
      }
      return out;
    }

    return {
      start: state.start, end: isoOf(end), mode: mode, dates: dates,
      employees: employees, team: team, shifts: shifts, pool: pool, indiv: indiv,
      checks: checks, needReview: needReview, insights: insights, explain: explain,
    };
  }

  return { compute: compute, shiftHours: shiftHours, dayNum: dayNum, isoOf: isoOf, WD: WD, DAYS: DAYS };
});
