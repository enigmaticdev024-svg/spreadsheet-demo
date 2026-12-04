/* Payroll Hours + Tips web demo: UI layer.
 * State -> PayrollEngine.compute(state) -> render the active tab. Edits re-compute everything.
 */
(function () {
  'use strict';

  var KEY = 'payroll-demo-v1';
  var PE = window.PayrollEngine;
  var SAMPLE = window.PAYROLL_SAMPLE;

  var TABS = [
    ['overview', 'Overview'], ['setup', 'Setup'], ['hours', 'Hours'], ['tips', 'Tips'],
    ['summary', 'Daily Summary'], ['rollup', 'Weekday Rollup'], ['statement', 'Employee Statement'], ['checks', 'Checks'],
  ];

  // ------------------------------------------------------------ state
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function fresh() {
    var s = clone(SAMPLE);
    s.ui = { tab: 'overview', metric: 'hours', rollupMetric: 'hours', stmtEmp: s.employees[0].name, hoursFilter: '' };
    return s;
  }
  function loadState() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.shifts && s.pool && s.ui) return s;
    } catch (e) { /* ignore */ }
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } }

  var S = loadState();
  var R = null; // computed result

  // ------------------------------------------------------------ formatting
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hrs(v) { return v == null || v === '' ? '' : v.toFixed(2); }
  function money(v) {
    if (v == null || v === '') return '';
    var s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (v < -0.0049 ? '−$' : '$') + s;
  }
  function pct(v) { return (v * 100).toFixed(1) + '%'; }
  function moneyIn(v) { return v === '' || v == null || !isFinite(+v) ? '' : (+v).toFixed(2); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateLong(iso) {
    var n = PE.dayNum(iso); if (n === null) return '';
    var d = new Date(n * 86400000);
    return PE.WD[(d.getUTCDay() + 6) % 7] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }
  function dateShort(iso) {
    var n = PE.dayNum(iso); if (n === null) return '';
    var d = new Date(n * 86400000);
    return PE.WD[(d.getUTCDay() + 6) % 7] + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate();
  }
  function time12(hhmm) {
    if (!hhmm) return '';
    var p = hhmm.split(':'), h = +p[0], m = p[1];
    return ((h + 11) % 12 + 1) + ':' + m + (h < 12 ? ' AM' : ' PM');
  }
  function fmtMetric(metric, v) { return metric === 'hours' ? hrs(v) : money(v); }
  function statusChip(status) {
    if (!status) return '';
    if (status === 'OK' || status === 'PASS') return '<span class="chip ok"><span class="ic">✓</span>' + esc(status) + '</span>';
    return '<span class="chip warn"><span class="ic">!</span>' + esc(status) + '</span>';
  }
  function names() { return R.employees.map(function (e) { return e.name; }); }
  function nameOptions(current, includeBlank) {
    var list = names(), out = includeBlank ? '<option value="">(choose)</option>' : '';
    if (current && list.indexOf(current) < 0) out += '<option value="' + esc(current) + '" selected>' + esc(current) + ' (not on list)</option>';
    list.forEach(function (n) { out += '<option' + (n === current ? ' selected' : '') + '>' + esc(n) + '</option>'; });
    return out;
  }
  function seg(action, current, options) {
    return '<div class="seg" role="group">' + options.map(function (o) {
      return '<button type="button" data-action="' + action + '" data-value="' + o[0] + '" aria-pressed="' + (o[0] === current) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }
  function modeSeg() { return seg('set-mode', R.mode, [['Pooled', 'Pooled (split by hours)'], ['Individual', 'Individual tips']]); }

  // ------------------------------------------------------------ render loop
  var VIEWS = {};
  function render() {
    R = PE.compute(S);
    save();
    // header
    document.getElementById('period-line').innerHTML =
      '<b>' + esc(S.business || 'Your business') + '</b> · Pay period ' + esc(dateShort(R.start)) + ' – ' + esc(dateShort(R.end)) + ', ' + R.end.slice(0, 4) +
      ' · Tip mode <span class="pill">' + esc(R.mode) + '</span>';
    // tabs
    document.getElementById('tabs').innerHTML = TABS.map(function (t) {
      var badge = '';
      if (t[0] === 'checks') badge = '<span class="badge' + (R.needReview ? '' : ' ok') + '">' + (R.needReview || '✓') + '</span>';
      return '<button class="tab" role="tab" type="button" data-tab="' + t[0] + '" aria-selected="' + (S.ui.tab === t[0]) + '">' + t[1] + badge + '</button>';
    }).join('');
    // views
    document.querySelectorAll('.view').forEach(function (el) {
      var active = el.getAttribute('data-view') === S.ui.tab;
      el.classList.toggle('hidden', !active);
      el.innerHTML = active && VIEWS[S.ui.tab] ? VIEWS[S.ui.tab]() : '';
    });
  }

  // ------------------------------------------------------------ state editing
  function setPath(path, value) {
    var parts = path.split('.'), o = S;
    for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = value;
  }
  function getPath(path) {
    return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, S);
  }

  var ACTIONS = {
    'set-mode': function (d) { S.mode = d.value; },
    'goto': function (d) { S.ui.tab = d.value; window.scrollTo(0, 0); },
  };

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab]');
    if (t) { S.ui.tab = t.getAttribute('data-tab'); hidePopover(); render(); return; }
    var a = ev.target.closest('[data-action]');
    if (a && ACTIONS[a.getAttribute('data-action')]) {
      var keep = ACTIONS[a.getAttribute('data-action')](a.dataset, a, ev);
      if (keep !== false) render();
      return;
    }
    var pop = document.getElementById('popover');
    if (!pop.classList.contains('hidden') && !pop.contains(ev.target)) hidePopover();
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target, path = el.getAttribute && el.getAttribute('data-bind');
    if (!path) return;
    var v = el.value;
    if (el.getAttribute('data-type') === 'num') v = v === '' ? '' : Number(v);
    var old = getPath(path);
    setPath(path, v);
    // renaming an employee renames their shifts and tip rows too
    var m = /^employees\.(\d+)\.name$/.exec(path);
    if (m && old && v && old !== v) {
      S.shifts.forEach(function (s) { if (s.emp === old) s.emp = v; });
      S.indiv.forEach(function (t) { if (t.emp === old) t.emp = v; });
      if (S.ui.stmtEmp === old) S.ui.stmtEmp = v;
      if (S.ui.hoursFilter === old) S.ui.hoursFilter = v;
    }
    render();
  });

  // ------------------------------------------------------------ tooltip + popover
  var tip = document.getElementById('tooltip');
  document.addEventListener('mousemove', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-tip]');
    if (!el) { tip.classList.add('hidden'); return; }
    tip.textContent = el.getAttribute('data-tip');
    tip.classList.remove('hidden');
    var x = ev.clientX + 14, y = ev.clientY + 14, w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });

  var pop = document.getElementById('popover');
  function showPopover(html, anchor) {
    pop.innerHTML = '<button class="btn icon close" type="button" data-action="close-pop" aria-label="Close">✕</button>' + html;
    pop.classList.remove('hidden');
    var r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    var x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
    var y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 8);
    pop.style.left = x + 'px'; pop.style.top = y + 'px';
  }
  function hidePopover() {
    pop.classList.add('hidden');
    document.querySelectorAll('td.sel').forEach(function (td) { td.classList.remove('sel'); });
  }
  ACTIONS['close-pop'] = function () { hidePopover(); return false; };
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') hidePopover(); });
  window.addEventListener('scroll', function () { if (!pop.classList.contains('hidden')) hidePopover(); }, true);
  window.addEventListener('resize', hidePopover);

  // ============================================================ VIEWS
  // ------------------------------------------------------------ Overview
  VIEWS.overview = function () {
    var T = R.team, shiftsInPeriod = R.shifts.filter(function (s) { return s.week === 'Week 1' || s.week === 'Week 2'; }).length;
    var checksTile = R.needReview
      ? '<div class="value">' + statusChip(R.needReview + ' to review') + '</div><div class="note">Reconciliation caught a problem. <a data-action="goto" data-value="checks">See Checks</a></div>'
      : '<div class="value">' + statusChip('All pass') + '</div><div class="note">Every total reconciles.</div>';

    var h = '<h2>Overview</h2>' +
      '<p class="lead">For each employee, this tool totals the hours worked on every calendar day of a two-week pay period ' +
      'and links them to the tips earned on those same days. Edit any shift or tip and every total updates instantly.</p>' +
      '<div class="tiles">' +
        '<div class="tile hero"><div class="label">Team hours</div><div class="value">' + hrs(T.totals.hours[2]) + '</div><div class="note">Week 1 ' + hrs(T.totals.hours[0]) + ' · Week 2 ' + hrs(T.totals.hours[1]) + '</div></div>' +
        '<div class="tile"><div class="label">Tips allocated</div><div class="value">' + money(T.totals.tips[2]) + '</div><div class="note">Week 1 ' + money(T.totals.tips[0]) + ' · Week 2 ' + money(T.totals.tips[1]) + '</div></div>' +
        '<div class="tile"><div class="label">Average tips per hour</div><div class="value">' + money(T.totals.rate[2]) + '</div><div class="note">Team, whole period</div></div>' +
        '<div class="tile"><div class="label">Employees · shifts</div><div class="value">' + R.employees.length + ' · ' + shiftsInPeriod + '</div><div class="note">Shifts inside this period</div></div>' +
        '<div class="tile"><div class="label">Checks</div>' + checksTile + '</div>' +
      '</div>';

    h += '<div class="hero-card" style="margin-top:16px">' +
      '<div class="card"><h3>How it works each pay period</h3><ol class="steps">' +
        step(1, 'setup', 'Setup', 'Pick the start date (all 14 days fill in), the tip mode, and the employees.') +
        step(2, 'hours', 'Hours', 'One row per shift. Overnight shifts and unpaid breaks are handled.') +
        step(3, 'tips', 'Tips', 'Enter the daily tip pool, or each employee\'s tips per day.') +
        step(4, 'summary', 'Daily Summary', 'Hours and same-day tips for every employee across all 14 days. Click any cell to see how it is calculated.') +
        step(5, 'rollup', 'Weekday Rollup', 'Week 1 and Week 2 combined for each weekday, to show which days drive hours and tips.') +
        step(6, 'checks', 'Checks', 'Reconcile before payroll: hours in = hours out, tips in = tips out.') +
      '</ol></div>' +
      '<div class="card"><h3>How tips are linked to hours</h3>' + modeSeg() +
        '<p>' + (R.mode === 'Pooled'
          ? 'Each day\'s tip pool is split among the people who worked <b>that day</b>, in proportion to their hours.'
          : 'Each employee\'s own tips for a date are matched to their hours on <b>the same date</b>.') + '</p>' +
        exampleBox() +
      '</div></div>';
    return h;
  };
  function step(n, tab, title, text) {
    return '<li><span class="n">' + n + '</span><div><a data-action="goto" data-value="' + tab + '">' + title + '</a>: ' + esc(text) + '</div></li>';
  }
  function exampleBox() {
    // busiest tip day, and the employee with the most hours that day
    var k = 0;
    R.team.tips.forEach(function (v, i) { if (v > R.team.tips[k]) k = i; });
    var ei = -1;
    R.employees.forEach(function (e, i) { if (e.hours[k] > 0 && (ei < 0 || e.hours[k] > R.employees[ei].hours[k])) ei = i; });
    if (ei < 0) return '';
    var x = R.explain(ei, k);
    var body = R.mode === 'Pooled'
      ? esc(x.name) + ' worked <b>' + hrs(x.hours) + ' h</b> of the team\'s ' + hrs(x.teamHours) + ' h on ' + esc(dateShort(x.date.iso)) + '.' +
        '<div class="formula">' + pct(x.share) + ' × ' + money(x.pool) + ' pool = ' + money(x.tips) + ' (' + money(x.rate) + '/h)</div>'
      : esc(x.name) + ' entered <b>' + money(x.tips) + '</b> in tips on ' + esc(dateShort(x.date.iso)) + ', over ' + hrs(x.hours) + ' h worked that day.' +
        '<div class="formula">' + money(x.tips) + ' ÷ ' + hrs(x.hours) + ' h = ' + money(x.rate) + ' per hour</div>';
    return '<div class="example"><div class="muted" style="font-size:12px;font-weight:600">EXAMPLE FROM THE BUSIEST DAY</div>' + body + '</div>';
  }

  // ------------------------------------------------------------ Setup
  VIEWS.setup = function () {
    var cal = function (w) {
      return '<div class="cal-label">Week ' + w + '</div><div class="cal">' + R.dates.filter(function (d) { return d.week === w; }).map(function (d) {
        return '<div class="d"><div class="w">' + d.weekday + '</div><div class="dt">' + d.label + '</div></div>';
      }).join('') + '</div>';
    };
    var hoursBy = {};
    R.employees.forEach(function (e) { hoursBy[e.name] = e.totals.hours[2]; });
    var rows = S.employees.map(function (e, i) {
      return '<tr><td><input class="in" data-bind="employees.' + i + '.id" value="' + esc(e.id) + '" aria-label="Employee ID"></td>' +
        '<td><input class="in" data-bind="employees.' + i + '.name" value="' + esc(e.name) + '" aria-label="Name"></td>' +
        '<td><input class="in" data-bind="employees.' + i + '.role" value="' + esc(e.role) + '" aria-label="Role"></td>' +
        '<td class="n">' + hrs(hoursBy[(e.name || '').trim()] || 0) + '</td>' +
        '<td><button class="btn icon" type="button" data-action="del-emp" data-i="' + i + '" aria-label="Remove employee" data-tip="Remove employee">✕</button></td></tr>';
    }).join('');
    return '<h2>Setup</h2><p class="lead">Change the start date and all 14 days update everywhere. Yellow fields are inputs.</p>' +
      '<div class="grid cols-2">' +
        '<div class="card"><h3>Pay period</h3><div class="grid cols-2" style="gap:12px">' +
          '<div class="field"><label for="f-biz">Business name</label><input id="f-biz" class="in" data-bind="business" value="' + esc(S.business) + '"></div>' +
          '<div class="field"><label for="f-start">Pay period start</label><input id="f-start" class="in" type="date" data-bind="start" value="' + esc(S.start) + '"></div>' +
          '<div class="field"><label>Pay period end (automatic)</label><div style="padding:6px 0;font-weight:600">' + esc(dateLong(R.end)) + '</div></div>' +
          '<div class="field"><label>Tip mode</label>' + modeSeg() + '</div>' +
        '</div>' + cal(1) + cal(2) + '</div>' +
        '<div class="card"><h3>Employees</h3><div class="table-wrap"><table class="edit-table"><thead><tr><th>ID</th><th>Name</th><th>Role</th><th class="n">Hours this period</th><th></th></tr></thead><tbody>' +
          rows + '</tbody></table></div>' +
          '<div class="table-foot" style="padding-left:0"><button class="btn small" type="button" data-action="add-emp">+ Add employee</button>' +
          '<span class="muted">Renaming someone also renames their shifts and tips.</span></div></div>' +
      '</div>';
  };
  ACTIONS['add-emp'] = function () {
    var n = S.employees.length + 1;
    S.employees.push({ id: 'E' + String(n).padStart(2, '0'), name: 'New Employee ' + n, role: 'Server' });
  };
  ACTIONS['del-emp'] = function (d) {
    var e = S.employees[+d.i];
    var used = S.shifts.filter(function (s) { return s.emp === e.name; }).length;
    if (used && !window.confirm('Remove ' + e.name + '? Their ' + used + ' shift(s) will stay on the Hours tab, flagged as "Unknown employee".')) return false;
    S.employees.splice(+d.i, 1);
  };

  // ------------------------------------------------------------ Hours
  VIEWS.hours = function () {
    var f = S.ui.hoursFilter, shown = 0, shownHrs = 0;
    var rows = R.shifts.map(function (s, i) {
      if (f && (s.emp || '') !== f) return '';
      shown++; if (s.hours != null && (s.week === 'Week 1' || s.week === 'Week 2')) shownHrs += s.hours;
      var p = 'shifts.' + i + '.';
      return '<tr>' +
        '<td><select class="in" data-bind="' + p + 'emp" aria-label="Employee">' + nameOptions(s.emp, true) + '</select></td>' +
        '<td><input class="in" type="date" data-bind="' + p + 'date" value="' + esc(s.date) + '" aria-label="Date"></td>' +
        '<td><input class="in" type="time" data-bind="' + p + 'in" value="' + esc(s.in) + '" aria-label="Clock in"></td>' +
        '<td><input class="in" type="time" data-bind="' + p + 'out" value="' + esc(s.out) + '" aria-label="Clock out"></td>' +
        '<td><input class="in" type="number" min="0" step="5" data-type="num" data-bind="' + p + 'brk" value="' + esc(s.brk) + '" aria-label="Break minutes" style="width:80px;min-width:80px"></td>' +
        '<td class="n computed"><b>' + hrs(s.hours) + '</b></td>' +
        '<td>' + esc(s.weekday) + '</td><td>' + esc(s.week) + '</td>' +
        '<td>' + statusChip(s.status) + '</td>' +
        '<td><button class="btn icon" type="button" data-action="del-shift" data-i="' + i + '" aria-label="Delete shift" data-tip="Delete shift">✕</button></td></tr>';
    }).join('');
    var filterSel = '<select class="in" style="width:auto;background:var(--surface);color:var(--ink)" data-action-change="filter" id="hours-filter">' +
      '<option value="">All employees</option>' + names().map(function (n) { return '<option' + (n === f ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
    return '<h2>Hours</h2><p class="lead">One row per shift. Hours = clock out − clock in − unpaid break. A shift that runs past midnight counts on the day it starts.</p>' +
      '<div class="row" style="margin-bottom:12px">' + filterSel +
        '<button class="btn primary small" type="button" data-action="add-shift">+ Add shift</button><span class="spacer"></span>' +
        '<span class="muted">' + shown + ' shifts shown · <b style="color:var(--ink)">' + hrs(shownHrs) + ' h</b> inside this period</span></div>' +
      '<div class="table-wrap"><table class="edit-table"><thead><tr><th>Employee</th><th>Date</th><th>Clock in</th><th>Clock out</th><th class="n">Break (min)</th>' +
      '<th class="n">Hours</th><th>Weekday</th><th>Week</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  };
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'hours-filter') { S.ui.hoursFilter = ev.target.value; render(); }
  });
  ACTIONS['add-shift'] = function () {
    var last = S.shifts[S.shifts.length - 1];
    S.shifts.push({ emp: S.ui.hoursFilter || (R.employees[0] && R.employees[0].name) || '', date: last ? last.date : S.start, in: '17:00', out: '23:00', brk: 30 });
  };
  ACTIONS['del-shift'] = function (d) { S.shifts.splice(+d.i, 1); };

  // ------------------------------------------------------------ Tips
  VIEWS.tips = function () {
    var h = '<h2>Tips</h2><p class="lead">How tips are entered depends on the tip mode. The tool links them to hours on the same calendar day.</p>' +
      '<div class="row" style="margin-bottom:12px">' + modeSeg() + '<span class="muted">' +
      (R.mode === 'Pooled' ? 'Enter each day\'s tip pool. It is split by hours worked that day.' : 'Enter each employee\'s tips per day.') + '</span></div>';
    if (R.mode === 'Pooled') {
      var rows = R.pool.map(function (p, k) {
        var d = R.dates[k];
        return '<tr><td>' + esc(d.weekday) + ' ' + esc(d.label) + '</td><td>Week ' + d.week + '</td>' +
          '<td><input class="in money" type="number" min="0" step="0.01" data-type="num" data-bind="pool.' + k + '.cash" value="' + moneyIn(S.pool[k].cash) + '" aria-label="Cash tips"></td>' +
          '<td><input class="in money" type="number" min="0" step="0.01" data-type="num" data-bind="pool.' + k + '.card" value="' + moneyIn(S.pool[k].card) + '" aria-label="Card tips"></td>' +
          '<td class="n"><b>' + money(p.total) + '</b></td><td class="n">' + hrs(p.teamHours) + '</td><td class="n">' + money(p.perHour) + '</td>' +
          '<td>' + (p.status ? statusChip(p.status) : '') + '</td></tr>';
      }).join('');
      var tot = R.pool.reduce(function (a, p) { a.c += +p.cash || 0; a.d += +p.card || 0; a.t += p.total; a.h += p.teamHours; return a; }, { c: 0, d: 0, t: 0, h: 0 });
      h += '<div class="table-wrap"><table class="edit-table"><thead><tr><th>Date</th><th>Week</th><th class="n">Cash tips</th><th class="n">Card tips</th><th class="n">Total pool</th><th class="n">Team hours</th><th class="n">Pool per hour</th><th>Status</th></tr></thead><tbody>' +
        rows + '<tr class="total"><td>Period total</td><td></td><td class="n">' + money(tot.c) + '</td><td class="n">' + money(tot.d) + '</td><td class="n">' + money(tot.t) + '</td><td class="n">' + hrs(tot.h) + '</td><td class="n">' + money(tot.h ? tot.t / tot.h : null) + '</td><td></td></tr></tbody></table></div>';
    } else {
      var irows = R.indiv.map(function (t, i) {
        var p = 'indiv.' + i + '.';
        return '<tr><td><select class="in" data-bind="' + p + 'emp" aria-label="Employee">' + nameOptions(t.emp, true) + '</select></td>' +
          '<td><input class="in" type="date" data-bind="' + p + 'date" value="' + esc(t.date) + '" aria-label="Date"></td>' +
          '<td><input class="in money" type="number" min="0" step="0.01" data-type="num" data-bind="' + p + 'cash" value="' + moneyIn(t.cash) + '" aria-label="Cash tips"></td>' +
          '<td><input class="in money" type="number" min="0" step="0.01" data-type="num" data-bind="' + p + 'card" value="' + moneyIn(t.card) + '" aria-label="Card tips"></td>' +
          '<td class="n"><b>' + money(t.total) + '</b></td><td class="n">' + hrs(t.hoursThatDay) + '</td><td>' + statusChip(t.status) + '</td>' +
          '<td><button class="btn icon" type="button" data-action="del-tip" data-i="' + i + '" aria-label="Delete row" data-tip="Delete row">✕</button></td></tr>';
      }).join('');
      h += '<div class="row" style="margin-bottom:12px"><button class="btn primary small" type="button" data-action="add-tip">+ Add tip entry</button></div>' +
        '<div class="table-wrap"><table class="edit-table"><thead><tr><th>Employee</th><th>Date</th><th class="n">Cash tips</th><th class="n">Card tips</th><th class="n">Total</th><th class="n">Hours that day</th><th>Status</th><th></th></tr></thead><tbody>' +
        irows + '</tbody></table></div>';
    }
    return h;
  };
  ACTIONS['add-tip'] = function () {
    S.indiv.push({ emp: (R.employees[0] && R.employees[0].name) || '', date: S.start, cash: '', card: '' });
  };
  ACTIONS['del-tip'] = function (d) { S.indiv.splice(+d.i, 1); };

  // ------------------------------------------------------------ shared: heat shading
  function heat(v, max) {
    if (!v || !max || v <= 0) return '';
    return ' style="background:rgba(var(--heat),' + (0.07 + 0.43 * Math.min(1, v / max)).toFixed(3) + ')"';
  }
  var METRICS = [['hours', 'Hours'], ['tips', 'Tips'], ['rate', 'Tips per hour']];

  // ------------------------------------------------------------ Daily Summary
  VIEWS.summary = function () {
    var m = S.ui.metric, D = R.dates;
    var max = 0;
    R.employees.forEach(function (e) { e[m].forEach(function (v) { if (v > max) max = v; }); });
    var head1 = '<tr><th class="name" rowspan="3">Employee</th><th class="wk1" colspan="7">Week 1</th><th class="wk2" colspan="7">Week 2</th><th class="tot tot-first" colspan="3">Totals</th></tr>';
    var head2 = '<tr>' + D.map(function (d, k) { return '<th class="n' + (k === 7 ? ' wk2-first' : '') + '">' + d.weekday + '</th>'; }).join('') +
      '<th class="n tot-first">Wk 1</th><th class="n">Wk 2</th><th class="n">Period</th></tr>';
    var head3 = '<tr>' + D.map(function (d, k) { return '<th class="n' + (k === 7 ? ' wk2-first' : '') + '" style="font-weight:500">' + d.label + '</th>'; }).join('') + '<th class="tot-first"></th><th></th><th></th></tr>';
    function row(e, idx, isTeam) {
      var vals = e[m], tot = e.totals[m];
      var tds = vals.map(function (v, k) {
        var cls = 'n click' + (k === 7 ? ' wk2-first' : '') + (!v ? ' zero' : '');
        var shown = v == null ? '–' : (v === 0 ? '–' : fmtMetric(m === 'rate' ? 'tips' : m, v));
        return '<td class="' + cls + '"' + (isTeam ? '' : heat(v, max)) + ' tabindex="0" data-action="explain" data-e="' + idx + '" data-k="' + k + '">' + shown + '</td>';
      }).join('');
      var t = tot.map(function (v, j) { return '<td class="n' + (j === 0 ? ' tot-first' : '') + '"><b>' + (v == null ? '–' : fmtMetric(m === 'rate' ? 'tips' : m, v)) + '</b></td>'; }).join('');
      return '<tr' + (isTeam ? ' class="total"' : '') + '><td class="name">' + esc(isTeam ? (m === 'rate' ? 'Team average' : 'Team total') : e.name) + '</td>' + tds + t + '</tr>';
    }
    var body = R.employees.map(function (e, i) { return row(e, i, false); }).join('') + row(R.team, 'team', true);
    var label = { hours: 'Hours worked on each calendar day', tips: 'Tips earned on the same days', rate: 'Tips per hour (tips ÷ hours, same day)' }[m];
    return '<h2>Daily Summary</h2><p class="lead">Every employee across all 14 days of the period. ' +
      (R.mode === 'Pooled' ? 'Tips = that day\'s pool × the employee\'s share of that day\'s hours.' : 'Tips = the employee\'s own tips entered for that day.') +
      ' <b>Click any cell to see how it is calculated.</b></p>' +
      '<div class="row" style="margin-bottom:12px">' + seg('set-metric', m, METRICS) + '<span class="muted">' + label + '</span></div>' +
      '<div class="table-wrap"><table id="summary-table"><thead>' + head1 + head2 + head3 + '</thead><tbody>' + body + '</tbody></table></div>';
  };
  ACTIONS['set-metric'] = function (d) { S.ui.metric = d.value; };
  ACTIONS['explain'] = function (d, el) {
    hidePopover();
    el.classList.add('sel');
    showPopover(d.e === 'team' ? explainTeam(+d.k) : explainEmp(+d.e, +d.k), el);
    return false;
  };
  function shiftLine(s) {
    return '<li>' + time12(s.in) + ' – ' + time12(s.out) + (s.brk ? ' (' + s.brk + ' min break)' : '') + ' = <b>' + hrs(s.hours) + ' h</b></li>';
  }
  function explainEmp(ei, k) {
    var x = R.explain(ei, k), h = '<h4>' + esc(x.name) + '</h4><div class="sub">' + esc(dateLong(x.date.iso)) + ' · Week ' + x.date.week + ' · ' + x.mode + ' tips</div>';
    h += x.shifts.length ? '<div><b>Shifts</b><ul>' + x.shifts.map(shiftLine).join('') + '</ul></div>' : '<div class="muted">No shifts on this day.</div>';
    if (x.mode === 'Pooled') {
      if (!x.hours) h += '<div class="eq">No hours worked → no share of this day\'s ' + money(x.pool) + ' pool.</div>';
      else h += '<div class="eq">' + hrs(x.hours) + ' h ÷ ' + hrs(x.teamHours) + ' team h = <b>' + pct(x.share) + '</b> share<br>' +
        pct(x.share) + ' × ' + money(x.pool) + ' pool = <b>' + money(x.tips) + '</b></div>' +
        '<div>Tips per hour: <b>' + money(x.rate) + '</b></div>';
    } else {
      h += x.entries.length ? '<div><b>Tip entries</b><ul>' + x.entries.map(function (t) { return '<li>Cash ' + money(+t.cash || 0) + ' + Card ' + money(+t.card || 0) + ' = <b>' + money(t.total) + '</b></li>'; }).join('') + '</ul></div>' : '<div class="muted">No tips entered for this day.</div>';
      h += '<div class="eq">Tips <b>' + money(x.tips) + '</b>' + (x.hours ? ' ÷ ' + hrs(x.hours) + ' h = <b>' + money(x.rate) + '</b> per hour' : ' · no hours that day') + '</div>';
    }
    return h;
  }
  function explainTeam(k) {
    var d = R.dates[k], p = R.pool[k];
    var who = R.employees.filter(function (e) { return e.hours[k] > 0; }).map(function (e) { return '<li>' + esc(e.name) + ': ' + hrs(e.hours[k]) + ' h → ' + money(e.tips[k]) + '</li>'; }).join('');
    return '<h4>Team · ' + esc(dateLong(d.iso)) + '</h4><div class="sub">Week ' + d.week + ' · ' + R.mode + ' tips</div>' +
      '<div class="eq">' + hrs(R.team.hours[k]) + ' team hours · ' + money(R.team.tips[k]) + ' tips allocated' +
      (R.mode === 'Pooled' ? '<br>Pool entered: ' + money(p.total) : '') + '</div>' +
      (who ? '<ul>' + who + '</ul>' : '<div class="muted">Nobody worked this day.</div>') +
      (p.status && R.mode === 'Pooled' ? '<p>' + statusChip(p.status) + '</p>' : '');
  }

  // ------------------------------------------------------------ chart (single-series column chart, inline SVG)
  function niceStep(max, ticks) {
    var raw = max / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }
  function columnChart(values, labels, color, fmt, unit) {
    var W = 600, H = 250, ml = 50, mr = 8, mt = 18, mb = 26;
    var pw = W - ml - mr, ph = H - mt - mb;
    var vmax = Math.max.apply(null, values.concat([0]));
    var step = niceStep(vmax || 1, 4), top = Math.ceil((vmax || 1) / step) * step;
    var y = function (v) { return mt + ph - (v / top) * ph; };
    var band = pw / values.length, bw = Math.min(24, band * 0.6);
    var maxI = values.indexOf(vmax);
    var g = '<g class="grid">';
    for (var t = 0; t <= top + 1e-9; t += step) {
      g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
        '<text x="' + (ml - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + fmt(t, true) + '</text>';
    }
    g += '</g>';
    var bars = values.map(function (v, i) {
      var cx = ml + band * i + band / 2, x0 = cx - bw / 2, y0 = y(v), base = y(0), r = Math.min(4, (base - y0) / 2);
      var path = v > 0 ? 'M' + x0 + ',' + base + 'V' + (y0 + r) + 'Q' + x0 + ',' + y0 + ' ' + (x0 + r) + ',' + y0 + 'H' + (x0 + bw - r) + 'Q' + (x0 + bw) + ',' + y0 + ' ' + (x0 + bw) + ',' + (y0 + r) + 'V' + base + 'Z' : '';
      return '<g class="bar-g" data-tip="' + labels[i] + ' · ' + fmt(v) + unit + '">' +
        '<rect class="hit" x="' + (ml + band * i) + '" y="' + mt + '" width="' + band + '" height="' + ph + '"/>' +
        (path ? '<path d="' + path + '" fill="' + color + '"/>' : '') +
        (i === maxI && v > 0 ? '<text class="val" x="' + cx + '" y="' + (y0 - 5) + '" text-anchor="middle">' + fmt(v) + '</text>' : '') +
        '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle">' + labels[i] + '</text></g>';
    }).join('');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + g + bars +
      '<line class="base" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(0) + '" y2="' + y(0) + '"/></svg>';
  }
  function axisHrs(v, tick) { return tick ? String(Math.round(v)) : hrs(v); }
  function axisMoney(v, tick) { return tick ? '$' + (v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'K' : Math.round(v)) : money(v); }

  // ------------------------------------------------------------ Weekday Rollup
  VIEWS.rollup = function () {
    var m = S.ui.rollupMetric, wd = R.dates.slice(0, 7).map(function (d) { return d.weekday; });
    var pairs = R.dates.slice(0, 7).map(function (d, j) { return d.label + ' + ' + R.dates[j + 7].label; });
    var T = R.team.weekday, I = R.insights;
    var max = 0;
    R.employees.forEach(function (e) { e.weekday[m].forEach(function (v) { if (v > max) max = v; }); });
    var f = function (v) { return v == null || v === 0 ? '–' : fmtMetric(m === 'rate' ? 'tips' : m, v); };
    var rows = R.employees.map(function (e) {
      var tot = m === 'hours' ? e.weekday.hoursTotal : m === 'tips' ? e.weekday.tipsTotal : e.weekday.rateTotal;
      return '<tr><td class="name">' + esc(e.name) + '</td>' + e.weekday[m].map(function (v) {
        return '<td class="n' + (!v ? ' zero' : '') + '"' + heat(v, max) + '>' + f(v) + '</td>';
      }).join('') + '<td class="n tot-first"><b>' + f(tot) + '</b></td></tr>';
    }).join('');
    var teamTot = m === 'hours' ? T.hoursTotal : m === 'tips' ? T.tipsTotal : T.rateTotal;
    rows += '<tr class="total"><td class="name">' + (m === 'rate' ? 'Team average' : 'Team total') + '</td>' + T[m].map(function (v) { return '<td class="n">' + f(v) + '</td>'; }).join('') + '<td class="n tot-first">' + f(teamTot) + '</td></tr>';
    var ins = function (label, x, fmt) { return '<div class="tile"><div class="label">' + label + '</div><div class="value">' + (x ? x.weekday : '–') + '</div><div class="note">' + (x ? fmt(x.value) : '') + '</div></div>'; };
    return '<h2>Weekday Rollup</h2><p class="lead">Week 1 and Week 2 combined for each day of the week (for example, Tue = ' + esc(pairs[1]) + '). Shows which days of the week drive hours and tips.</p>' +
      '<div class="tiles" style="margin-bottom:16px">' +
        ins('Busiest weekday (team hours)', I.hours, function (v) { return hrs(v) + ' h'; }) +
        ins('Highest-tip weekday', I.tips, money) +
        ins('Best tips per hour', I.rate, function (v) { return money(v) + ' / h'; }) +
      '</div>' +
      '<div class="grid cols-2" style="margin-bottom:16px">' +
        '<div class="card chart-card"><p class="chart-title">Team hours by weekday</p><p class="chart-sub">Week 1 + Week 2, hours</p>' + columnChart(T.hours, wd, 'var(--series-hours)', axisHrs, ' h') + '</div>' +
        '<div class="card chart-card"><p class="chart-title">Team tips by weekday</p><p class="chart-sub">Week 1 + Week 2, dollars</p>' + columnChart(T.tips, wd, 'var(--series-tips)', axisMoney, '') + '</div>' +
      '</div>' +
      '<div class="row" style="margin-bottom:12px">' + seg('set-rollup-metric', m, METRICS) + '<span class="muted">By employee</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th class="name">Employee</th>' + wd.map(function (w, j) { return '<th class="n" data-tip="' + esc(pairs[j]) + '">' + w + '</th>'; }).join('') + '<th class="n tot-first">Total</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  };
  ACTIONS['set-rollup-metric'] = function (d) { S.ui.rollupMetric = d.value; };

  // ------------------------------------------------------------ Employee Statement
  VIEWS.statement = function () {
    var list = names();
    if (list.indexOf(S.ui.stmtEmp) < 0) S.ui.stmtEmp = list[0] || '';
    var ei = list.indexOf(S.ui.stmtEmp);
    var sel = '<select class="in" id="stmt-emp" style="width:auto">' + list.map(function (n) { return '<option' + (n === S.ui.stmtEmp ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
    if (ei < 0) return '<h2>Employee Statement</h2><p class="lead">Add an employee in Setup first.</p>';
    var e = R.employees[ei];
    var rows = R.dates.map(function (d, k) {
      var sh = R.shifts.filter(function (s) { return (s.emp || '').trim() === e.name && s.date === d.iso && s.hours != null; });
      return '<tr' + (e.hours[k] ? '' : ' class="off"') + '><td>' + esc(d.weekday) + ' ' + esc(d.label) + '</td><td>Week ' + d.week + '</td>' +
        '<td class="shifts">' + (sh.map(function (s) { return time12(s.in) + '–' + time12(s.out); }).join(', ') || 'Off') + '</td>' +
        '<td class="n">' + (e.hours[k] ? hrs(e.hours[k]) : '–') + '</td><td class="n">' + (e.tips[k] ? money(e.tips[k]) : '–') + '</td><td class="n">' + (e.rate[k] == null ? '–' : money(e.rate[k])) + '</td></tr>';
    }).join('');
    var tot = function (label, j) { return '<tr class="total"><td colspan="3">' + label + '</td><td class="n">' + hrs(e.totals.hours[j]) + '</td><td class="n">' + money(e.totals.tips[j]) + '</td><td class="n">' + (e.totals.rate[j] == null ? '–' : money(e.totals.rate[j])) + '</td></tr>'; };
    var shiftsCount = R.shifts.filter(function (s) { return (s.emp || '').trim() === e.name && (s.week === 'Week 1' || s.week === 'Week 2') && s.hours != null; }).length;
    return '<h2>Employee Statement</h2><p class="lead">One employee\'s pay period: hours and same-day tips for each day, ready to print.</p>' +
      '<div class="row no-print" style="margin-bottom:12px"><label for="stmt-emp" class="muted">Employee</label>' + sel +
        '<button class="btn small" type="button" data-action="print">⎙ Print</button></div>' +
      '<div class="card stack"><div class="stmt-head"><span class="who">' + esc(e.name) + '</span><span class="muted">' + esc(e.role) + '</span>' +
        '<span class="muted">' + esc(S.business || '') + ' · ' + esc(dateShort(R.start)) + ' – ' + esc(dateShort(R.end)) + ' · ' + R.mode + ' tips</span></div>' +
        '<div class="tiles">' +
          '<div class="tile"><div class="label">Hours</div><div class="value">' + hrs(e.totals.hours[2]) + '</div></div>' +
          '<div class="tile"><div class="label">Tips</div><div class="value">' + money(e.totals.tips[2]) + '</div></div>' +
          '<div class="tile"><div class="label">Avg tips per hour</div><div class="value">' + (e.totals.rate[2] == null ? '–' : money(e.totals.rate[2])) + '</div></div>' +
          '<div class="tile"><div class="label">Days worked · shifts</div><div class="value">' + e.daysWorked + ' · ' + shiftsCount + '</div></div>' +
        '</div>' +
        '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Week</th><th>Shifts</th><th class="n">Hours</th><th class="n">Tips</th><th class="n">Tips / hour</th></tr></thead><tbody>' +
          rows + tot('Week 1 total', 0) + tot('Week 2 total', 1) + tot('Period total', 2) + '</tbody></table></div></div>';
  };
  document.addEventListener('change', function (ev) {
    if (ev.target.id === 'stmt-emp') { S.ui.stmtEmp = ev.target.value; render(); }
  });
  ACTIONS['print'] = function () { window.print(); return false; };

  // ------------------------------------------------------------ Checks
  VIEWS.checks = function () {
    var n = R.needReview;
    var banner = n
      ? '<div class="check-banner warn"><span>!</span><span>' + n + ' check' + (n > 1 ? 's' : '') + ' need review before running payroll</span></div>'
      : '<div class="check-banner ok"><span>✓</span><span>All checks pass. Hours and tips reconcile.</span></div>';
    var fmtV = function (c, v) { return c.fmt === 'money' ? money(v) : c.fmt === 'hrs' ? hrs(v) + ' h' : String(v); };
    var list = R.checks.map(function (c) {
      var vals = c.kind === 'diff'
        ? 'Entered <b>' + fmtV(c, c.entered) + '</b><br>In summary <b>' + fmtV(c, c.summary) + '</b><br>Difference <b>' + fmtV(c, c.value) + '</b>'
        : 'Count <b>' + c.value + '</b>';
      return '<div class="check ' + (c.status === 'PASS' ? 'good' : 'bad') + '"><div>' + statusChip(c.status) + '</div>' +
        '<div><div class="what">' + c.n + '. ' + esc(c.label) + '</div><div class="help">' + esc(c.help) + '</div></div>' +
        '<div class="vals">' + vals + '</div></div>';
    }).join('');
    var hint = '';
    if (R.mode === 'Pooled' && R.pool.some(function (p) { return p.status; })) {
      var bad = R.pool.map(function (p, k) { return p.status ? R.dates[k] : null; }).filter(Boolean);
      hint = '<div class="card" style="margin-top:16px"><h3>Why the sample flags this</h3><p style="margin:0 0 10px">The sample data has ' +
        money(R.pool[R.dates.indexOf(bad[0])].total) + ' of tips entered on <b>' + esc(dateLong(bad[0].iso)) + '</b>, a day when nobody worked. ' +
        'Tips can only be linked to hours on the same day, so the tool refuses to guess and flags it instead.</p>' +
        '<div class="row"><button class="btn small" type="button" data-action="goto" data-value="tips">Go to Tips</button>' +
        '<button class="btn small" type="button" data-action="fix-sample">Move it to the next working day</button></div></div>';
    }
    return '<h2>Checks</h2><p class="lead">Reconciliation to run before payroll. Every hour and every tip dollar entered must land on an employee and a day.</p>' +
      banner + '<div class="check-list">' + list + '</div>' + hint;
  };
  ACTIONS['fix-sample'] = function () {
    // move the unallocated pool amount onto the next day that has hours
    for (var k = 0; k < PE.DAYS; k++) {
      if (!R.pool[k].status) continue;
      for (var j = k + 1; j < PE.DAYS; j++) {
        if (R.team.hours[j] > 0) {
          S.pool[j].cash = Math.round(((+S.pool[j].cash || 0) + (+S.pool[k].cash || 0)) * 100) / 100;
          S.pool[j].card = Math.round(((+S.pool[j].card || 0) + (+S.pool[k].card || 0)) * 100) / 100;
          S.pool[k].cash = 0; S.pool[k].card = 0;
          break;
        }
      }
    }
  };

  // ------------------------------------------------------------ toolbar
  document.getElementById('btn-reset').addEventListener('click', function () {
    if (!window.confirm('Discard your edits and reload the sample data?')) return;
    var tab = S.ui.tab;
    S = fresh(); S.ui.tab = tab;
    hidePopover(); render();
  });
  document.getElementById('btn-csv').addEventListener('click', function () {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var r2 = function (v) { return v == null ? '' : (Math.round(v * 100) / 100).toFixed(2); };
    var head = ['Metric', 'Employee'].concat(R.dates.map(function (d) { return d.weekday + ' ' + d.iso; }), ['Week 1', 'Week 2', 'Period']);
    var lines = [head.map(q).join(',')];
    [['hours', 'Hours'], ['tips', 'Tips'], ['rate', 'Tips per hour']].forEach(function (m) {
      R.employees.concat([R.team]).forEach(function (e) {
        lines.push([m[1], e.name].concat(e[m[0]].map(r2), e.totals[m[0]].map(r2)).map(q).join(','));
      });
    });
    var blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'daily-summary-' + R.start + '-to-' + R.end + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  // ------------------------------------------------------------ go
  render();
  window.__payrollDemo = { state: function () { return S; }, result: function () { return R; } }; // for automated tests
})();
