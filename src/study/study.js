/* ============================================================================
   CVD Cue Study — guided in-site study mode (replaces the external Google Form).

   Runs the whole session inside the demo shop: participant setup, consent,
   a practice task, then six counterbalanced versions × three tasks each, with
   tap-only ratings and NASA-TLX, a final questionnaire, and a thank-you screen.
   It passively logs behaviour (timings + taps), computes one summary row per
   task, and syncs everything to a Google Sheet (via an Apps Script web app).

   Design rules honoured here:
     - Neutral chrome only (greyscale, no icons) so nothing acts as a cue.
     - The shop renders exactly as normal; study DOM lives OUTSIDE #root
       (fixed bar + overlay) so it survives the shop's innerHTML re-renders.
     - No study UI or logging exists unless study mode is on (boot() is only
       called by the shop when ?study=1 / #/study is present).
     - Session state is persisted to localStorage so a refresh resumes in place.

   Attaches window.CVDStudy with boot(shopApi); the shop calls it at startup.
   The build step inlines this at the /*__STUDY_JS__*\/ marker in index.html.
   ========================================================================== */
(function () {
  'use strict';

  // ---- Endpoint config (injected at build time; see scripts/build.js) --------
  var ENDPOINT = (typeof window !== 'undefined' && window.STUDY_ENDPOINT) || '';
  var TOKEN = (typeof window !== 'undefined' && window.STUDY_TOKEN) || '';
  var APP_BUILD = (typeof window !== 'undefined' && window.STUDY_BUILD) || 'dev';
  var HAS_ENDPOINT = /^https?:\/\//.test(ENDPOINT);

  var LS_SESSION = 'cvd.study.session.v1';
  var LS_QUEUE = 'cvd.study.queue.v1';
  var DEBUG = /[?&]debug=1\b/.test(location.search);

  // ---------------------------------------------------------------- Latin square
  // Balanced order; row = (participantNumber - 1) mod 6.
  var SQUARE = [
    ['A', 'B', 'C', 'T', 'S', 'L'],
    ['B', 'T', 'A', 'L', 'C', 'S'],
    ['T', 'L', 'B', 'S', 'A', 'C'],
    ['L', 'S', 'T', 'C', 'B', 'A'],
    ['S', 'C', 'L', 'A', 'T', 'B'],
    ['C', 'A', 'S', 'B', 'L', 'T']
  ];

  // ---------------------------------------------------------------- small utils
  function $(sel, root) { return (root || document).querySelector(sel); }
  function uuid() {
    if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) {} }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0, v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  function pad3(n) { return ('000' + n).slice(-3); }
  function nowISO() { return new Date().toISOString(); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function readLS(key, fb) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fb; } catch (e) { return fb; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  // =====================================================================
  //  SEND QUEUE  — durable, retrying sync to the Apps Script web app.
  //  Every row is persisted to localStorage first and removed only after a
  //  successful response, so nothing is lost on refresh or a brief offline.
  // =====================================================================
  var Sync = (function () {
    var queue = readLS(LS_QUEUE, []);    // [{id, sheet, row}]
    var sending = false;
    var backoff = 2000;
    var timer = null;

    function persist() { writeLS(LS_QUEUE, queue); }
    function pending() { return queue.length; }

    function enqueue(sheet, rows) {
      (Array.isArray(rows) ? rows : [rows]).forEach(function (row) {
        queue.push({ id: uuid(), sheet: sheet, row: row });
      });
      persist();
      Debug.log('queued ' + sheet + ' (+' + (Array.isArray(rows) ? rows.length : 1) + ', total ' + queue.length + ')');
    }

    function groupBySheet(items) {
      var g = {};
      items.forEach(function (it) { (g[it.sheet] = g[it.sheet] || []).push(it); });
      return g;
    }

    function flush() {
      if (sending || !queue.length) return Promise.resolve();
      if (!HAS_ENDPOINT) return Promise.resolve();   // offline mode: keep in LS
      sending = true;
      var batch = queue.slice(0, 200);
      var groups = groupBySheet(batch);
      var sheets = Object.keys(groups);

      // Send one request per sheet (Apps Script appends {sheet, rows}).
      var chain = Promise.resolve();
      var sentIds = [];
      sheets.forEach(function (sheet) {
        chain = chain.then(function () {
          var items = groups[sheet];
          return fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight
            body: JSON.stringify({ token: TOKEN, sheet: sheet, rows: items.map(function (i) { return i.row; }) })
          }).then(function (r) {
            return r.text().then(function (t) {
              var ok = false; try { ok = JSON.parse(t).ok === true; } catch (e) { ok = r.ok; }
              if (!ok) throw new Error('bad response: ' + t.slice(0, 120));
              items.forEach(function (i) { sentIds.push(i.id); });
            });
          });
        });
      });

      return chain.then(function () {
        queue = queue.filter(function (q) { return sentIds.indexOf(q.id) < 0; });
        persist(); sending = false; backoff = 2000;
        Debug.log('synced ' + sentIds.length + ' row(s); ' + queue.length + ' left');
        if (queue.length) schedule(600);
      }).catch(function (e) {
        sending = false;
        Debug.log('sync failed (' + (e && e.message) + '); retry in ' + backoff + 'ms');
        schedule(backoff);
        backoff = Math.min(backoff * 2, 60000);
      });
    }

    function schedule(ms) { clearTimeout(timer); timer = setTimeout(flush, ms); }

    // Best-effort flush on page hide — sendBeacon survives unload.
    function beaconFlush() {
      if (!HAS_ENDPOINT || !queue.length) return;
      try {
        var groups = groupBySheet(queue.slice(0, 200));
        Object.keys(groups).forEach(function (sheet) {
          var items = groups[sheet];
          var body = JSON.stringify({ token: TOKEN, sheet: sheet, rows: items.map(function (i) { return i.row; }) });
          var blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
          if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob)) {
            // optimistic: assume delivered, clear those ids
            queue = queue.filter(function (q) { return items.indexOf(q) < 0; });
          }
        });
        persist();
      } catch (e) {}
    }

    // periodic batch for the event stream (every 5 s)
    setInterval(function () { if (queue.length) flush(); }, 5000);

    return {
      enqueue: enqueue,
      flushNow: function () { schedule(0); },
      pending: pending,
      beaconFlush: beaconFlush,
      hasEndpoint: HAS_ENDPOINT,
      dump: function () { return queue.slice(); }
    };
  })();

  // =====================================================================
  //  DEBUG PANEL (?debug=1)
  // =====================================================================
  var Debug = (function () {
    var el = null, body = null, lines = [];
    function ensure() {
      if (!DEBUG || el) return;
      el = document.createElement('div'); el.id = 'cvd-debug';
      el.innerHTML = '<div class="dh"><span>study log</span>' +
        '<button type="button" data-x>hide</button></div><div class="db"></div>';
      document.body.appendChild(el);
      body = $('.db', el);
      el.querySelector('[data-x]').addEventListener('click', function () { el.style.display = 'none'; });
    }
    function log(msg) {
      lines.push(msg);
      if (lines.length > 300) lines.shift();
      if (DEBUG) { ensure(); if (body) { body.innerHTML = lines.map(esc).join('<br>'); body.scrollTop = body.scrollHeight; } }
    }
    function event(ev) {
      if (!DEBUG) return;
      log('<span class="q">' + esc(ev.event_type) + '</span> ' +
        (ev.task || '-') + ' ' + (ev.version || '') + ' ' + (ev.target || '') +
        (ev.target_state ? ' [' + ev.target_state + ']' : '') + ' @' + ev.t_ms + 'ms');
    }
    return { log: log, event: event };
  })();

  // =====================================================================
  //  CONTROLLER
  // =====================================================================
  function boot(shop) {
    if (window.__CVD_BOOTED__) return;
    window.__CVD_BOOTED__ = true;

    var VERS = shop.VERS;                 // ['A','B','T','L','S','C']
    var PRODUCT_INDEX = 0;                // Cotton Round Neck T-Shirt
    var PRACTICE_INDEX = 7;              // Adjustable LED Desk Lamp (neutral, in stock)

    // -------------------------------------------------- session record
    var S = readLS(LS_SESSION, null);
    var fresh = !S || !S.session_id;
    if (fresh) {
      S = {
        session_id: uuid(),
        participant_number: null,
        participant_code: null,
        order_row: null,
        version_order: null,      // array of version letters
        cvd_answer: null,
        consent_18: false,
        consent_agree: false,
        start_iso: null,
        end_iso: null,
        ptr: 0,                   // index into the stage list
        stages: null,             // built after participant number is known
        answers: {},              // { 't1@A': {...}, 'tlx@A': {...}, final: {...} }
        sent_session: false
      };
      writeLS(LS_SESSION, S);
    }
    function save() { writeLS(LS_SESSION, S); }

    // Base stages before the participant number is known.
    function baseStages() { return [{ k: 'start' }, { k: 'consent' }, { k: 'practice' }]; }

    // Build the full flat stage list once the order is known.
    function buildStages() {
      var out = baseStages();
      S.version_order.forEach(function (v, i) {
        var pos = i + 1;
        out.push({ k: 'interstitial', v: v, pos: pos });
        out.push({ k: 'task', task: 't1', v: v, pos: pos });
        out.push({ k: 'rating', task: 't1', v: v, pos: pos });
        out.push({ k: 'task', task: 't2', v: v, pos: pos });
        out.push({ k: 'rating', task: 't2', v: v, pos: pos });
        out.push({ k: 'task', task: 't3', v: v, pos: pos });
        out.push({ k: 'rating', task: 't3', v: v, pos: pos });
        out.push({ k: 'tlx', v: v, pos: pos });
      });
      out.push({ k: 'final' });
      out.push({ k: 'thankyou' });
      return out;
    }
    function stages() { return S.stages || baseStages(); }
    function stage() { return stages()[S.ptr]; }

    // -------------------------------------------------- DOM: bar + overlay
    document.body.classList.add('cvd-study-active');
    var bar = document.createElement('div'); bar.id = 'cvd-bar'; bar.style.display = 'none';
    var screen = document.createElement('div'); screen.id = 'cvd-screen';
    screen.innerHTML = '<div class="wrap"></div>';
    document.body.appendChild(bar);
    document.body.appendChild(screen);
    var wrap = $('.wrap', screen);

    function measureBar() {
      var h = bar.style.display === 'none' ? 0 : bar.offsetHeight;
      document.documentElement.style.setProperty('--cvd-bar', h + 'px');
    }
    window.addEventListener('resize', function () { if (bar.style.display !== 'none') measureBar(); });

    function showBar(html) {
      bar.innerHTML = '<div class="in">' + html + '</div>';
      bar.style.display = '';
      document.body.classList.add('cvd-study');
      measureBar();
    }
    function hideBar() {
      bar.style.display = 'none';
      document.body.classList.remove('cvd-study');
      measureBar();
    }
    var screenShownAt = 0; // ms timestamp the current overlay screen became visible (for dwell timing)
    function showScreen(html) {
      wrap.innerHTML = html;
      screen.classList.add('on');
      screen.scrollTop = 0;
      screenShownAt = Date.now();
      hideBar();
    }
    function hideScreen() { screen.classList.remove('on'); }

    // =====================================================================
    //  LOGGING
    // =====================================================================
    var task = null; // active task context (see startTask)
    function num(x) { return (x === '' || x == null) ? null : +x; }

    function logEvent(type, target, target_state) {
      var st = stage();
      var ev = {
        session_id: S.session_id,
        participant_code: S.participant_code || '',
        version: task ? task.v : (st && st.v) || '',
        version_position: task ? task.pos : (st && st.pos) || '',
        task: task ? task.task : (st ? (st.task || st.k) : ''),
        event_type: type,
        target: target || '',
        target_state: target_state || '',
        t_ms: task ? (Date.now() - task.t0) : 0,
        timestamp: nowISO()
      };
      Sync.enqueue('events', ev);
      Debug.event(ev);
      return ev;
    }

    // ---- describe a tapped shop element for the event log ----
    function describeTap(el) {
      var c = el.closest ? el : null;
      var sw = c && c.closest('.colour');
      if (sw) {
        var name = txt(sw, '.tx');
        var state = sw.classList.contains('sold') ? 'sold_out'
          : sw.classList.contains('low') ? 'low_stock' : 'in_stock';
        return { target: 'colour:' + name, state: state, kind: 'colour', val: name };
      }
      var sz = c && c.closest('.size');
      if (sz) {
        var sn = txt(sz, 'span') || sz.textContent.trim();
        var ss = sz.classList.contains('no') ? 'unavailable' : (sz.classList.contains('on') ? 'selected' : '');
        return { target: 'size:' + sn, state: ss, kind: 'size', val: sn };
      }
      var step = c && c.closest('.step-t');
      if (step) {
        var stn = txt(step, '.bb h4');
        var stst = step.classList.contains('cur') ? 'current' : step.classList.contains('up') ? 'upcoming' : 'completed';
        return { target: 'step:' + stn, state: stst, kind: 'step', val: stn };
      }
      var g = c && c.closest('[data-go]');
      if (g) return { target: 'nav:' + g.getAttribute('data-go'), state: '', kind: 'nav', val: g.getAttribute('data-go') };
      var act = c && c.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        var map = { add: 'add_to_cart', minus: 'qty_minus', plus: 'qty_plus', colour: 'colour', size: 'size' };
        return { target: 'button:' + (map[a] || a), state: '', kind: 'button', val: a };
      }
      var pay = c && c.closest('[data-pay]');
      if (pay) return { target: 'pay:' + pay.getAttribute('data-pay'), state: '', kind: 'pay', val: pay.getAttribute('data-pay') };
      return null;
    }
    function txt(root, sel) { var e = root.querySelector(sel); return e ? e.textContent.trim() : ''; }

    // =====================================================================
    //  GLOBAL TAP CAPTURE  — every pointerdown on an interactive shop element,
    //  including disabled ones, is logged (spec §6). Selection handling for
    //  tasks 2/3 is done on click (capture) so the shop never re-renders.
    // =====================================================================
    document.addEventListener('pointerdown', function (e) {
      if (!task) return;
      if (bar.contains(e.target) || screen.contains(e.target)) return;
      var d = describeTap(e.target);
      if (!d) return;
      logEvent('tap', d.target, d.state);
      task.taps_total++;
      if (task.first_tap_ms == null) task.first_tap_ms = Date.now() - task.t0;

      // per-kind counters relative to the task's correct answer
      if (d.state === 'sold_out' || d.state === 'unavailable') task.soldout_or_unavailable_taps++;
      if (task.task === 't1') {
        if (d.kind === 'colour' && d.val !== task.target[0]) task.wrong_taps++;
        if (d.kind === 'size' && d.val !== task.target[1]) task.wrong_taps++;
      } else if (task.task === 't2') {
        if (d.kind === 'colour' && d.val !== task.answerKey) task.wrong_taps++;
      } else if (task.task === 't3') {
        if (d.kind === 'step' && d.val !== task.answerKey) task.wrong_taps++;
      }
    }, true);

    // Selection handling for tasks 2 & 3 (click capture, blocks the shop so no
    // re-render and no shop highlight — only a uniform neutral outline shows).
    document.addEventListener('click', function (e) {
      if (!task || bar.contains(e.target) || screen.contains(e.target)) return;
      if (task.task === 't2') {
        var sw = e.target.closest && e.target.closest('.colour');
        if (sw) {
          e.preventDefault(); e.stopPropagation();
          var name = txt(sw, '.tx');
          chooseSelection(name, sw, '.colour');
        }
      } else if (task.task === 't3') {
        var step = e.target.closest && e.target.closest('.step-t');
        if (step) {
          e.preventDefault(); e.stopPropagation();
          var sn = txt(step, '.bb h4');
          chooseSelection(sn, step, '.step-t');
        }
      }
    }, true);

    function chooseSelection(val, el, groupSel) {
      if (task.selection != null && task.selection !== val) task.selection_changes++;
      task.selection = val;
      // repaint neutral outline across the current group
      Array.prototype.forEach.call(document.querySelectorAll(groupSel + '.cvd-chosen'),
        function (n) { n.classList.remove('cvd-chosen'); });
      el.classList.add('cvd-chosen');
      task._groupSel = groupSel;
      logEvent('select', (task.task === 't2' ? 'colour:' : 'step:') + val, '');
      updateBarButtons();
    }

    // re-apply neutral selection after any shop re-render (defensive)
    shop.on('render', function () {
      if (task && task.selection != null && task._groupSel) {
        var sel = task._groupSel, found = null;
        Array.prototype.forEach.call(document.querySelectorAll(sel), function (n) {
          var label = sel === '.step-t' ? txt(n, '.bb h4') : txt(n, '.tx');
          if (label === task.selection) found = n;
        });
        if (found) found.classList.add('cvd-chosen');
      }
      if (task && (task.task === 't2' || task.task === 't3')) markPickable();
    });

    function markPickable() {
      var sel = task.task === 't2' ? '.colour' : '.step-t';
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (n) { n.classList.add('cvd-pickable'); });
    }

    // shop events
    shop.on('route', function (r) { logEvent('route_change', 'nav:' + r, ''); });
    shop.on('add_to_cart', function (d) {
      if (task && task.task === 't1') {
        task.given = d.colour + ' ' + d.size;
        logEvent('add_to_cart', 'colour:' + d.colour + '|size:' + d.size, d.state);
        endTask(false);
      }
    });

    // visibility (left tab)
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (task) task.left_tab = 1; logEvent('visibility_hidden', '', ''); }
      else logEvent('visibility_visible', '', '');
    });
    // flush on hide / unload
    window.addEventListener('visibilitychange', function () { if (document.hidden) Sync.beaconFlush(); });
    window.addEventListener('pagehide', function () { Sync.beaconFlush(); });

    // =====================================================================
    //  TASK LIFECYCLE
    // =====================================================================
    function startTask(st) {
      var sd = shop.studyOf(st.v);
      var answerKey = st.task === 't1' ? null : st.task === 't2' ? sd.sold : sd.step;
      task = {
        v: st.v, pos: st.pos, task: st.task, t0: Date.now(),
        target: sd.target, answerKey: answerKey,
        taps_total: 0, first_tap_ms: null, wrong_taps: 0,
        selection: null, selection_changes: 0, soldout_or_unavailable_taps: 0,
        left_tab: 0, given: null, cant_tell: 0, _groupSel: null
      };
      // Between-task gap: time from the previous task's end (through the ease
      // screen) to this task's start. For Task 1 it's measured from the part's
      // Start press. This is an objective companion to the self-reported load.
      task.gap_before_ms = (S.part && S.part.lastEndAt != null) ? Math.max(0, task.t0 - S.part.lastEndAt) : 0;
      hideScreen();
      document.body.classList.remove('cvd-t2');
      if (st.task === 't2') document.body.classList.add('cvd-t2'); // neutralise shop swatch selection styling

      // Place the participant at the task's starting page.
      if (st.task === 't1') { shop.resetSession(); shop.setVersion(st.v); shop.go('home'); }
      else if (st.task === 't2') { shop.setVersion(st.v); shop.openProduct(PRODUCT_INDEX); shop.go('product'); }
      else if (st.task === 't3') { shop.setVersion(st.v); shop.go('home'); }

      showBar(barHtmlForTask(st));
      if (st.task === 't2' || st.task === 't3') markPickable();
      logEvent('task_start', '', '');
    }

    function practiceStart() {
      task = {
        v: '', pos: '', task: 'practice', t0: Date.now(), target: ['', 'M'], answerKey: null,
        taps_total: 0, first_tap_ms: null, wrong_taps: 0, selection: null, selection_changes: 0,
        soldout_or_unavailable_taps: 0, left_tab: 0, given: null, cant_tell: 0, _groupSel: null
      };
      hideScreen();
      shop.resetSession();
      shop.setVersion('A');                 // neutral baseline for practice
      shop.openProduct(PRACTICE_INDEX);
      shop.go('product');
      showBar(
        '<div class="task"><span class="lead">Practice (not scored)</span>' +
        'Choose size <b>M</b> and add it to your cart.</div>' +
        '<div class="acts"><button type="button" class="cvd-bbtn" data-cvd="cant">I can’t tell</button></div>'
      );
      logEvent('task_start', '', '');
    }

    function barHtmlForTask(st) {
      var sd = shop.studyOf(st.v);
      var lead = 'Part ' + st.pos + ' of 6 · Task ' + st.task.slice(1);
      var body, confirm = '';
      if (st.task === 't1') {
        body = 'Find the <b>Cotton Round Neck T-Shirt</b>, choose <b>' + esc(sd.target[0]) +
          '</b> in size <b>' + esc(sd.target[1]) + '</b>, and add it to your cart.';
      } else if (st.task === 't2') {
        body = 'Tap the colour that is <b>SOLD OUT</b>, then press Confirm.';
        confirm = '<button type="button" class="cvd-bbtn pri" data-cvd="confirm" disabled>Confirm</button>';
      } else {
        body = 'Open <b>My Orders</b>, open the order, tap its <b>current</b> delivery step, then press Confirm.';
        confirm = '<button type="button" class="cvd-bbtn pri" data-cvd="confirm" disabled>Confirm</button>';
      }
      return '<div class="task"><span class="lead">' + lead + '</span>' + body + '</div>' +
        '<div class="acts"><button type="button" class="cvd-bbtn" data-cvd="cant">I can’t tell</button>' + confirm + '</div>';
    }

    function updateBarButtons() {
      var btn = bar.querySelector('[data-cvd=confirm]');
      if (btn) btn.disabled = task.selection == null;
    }

    function endTask(viaCantTell) {
      if (!task) return;
      document.body.classList.remove('cvd-t2');
      task.cant_tell = viaCantTell ? 1 : 0;
      if (viaCantTell) logEvent('cant_tell', '', '');
      logEvent('task_end', '', '');
      var duration = Date.now() - task.t0;

      if (task.task !== 'practice') {
        var target_answer, given_answer, correct;
        if (task.task === 't1') {
          target_answer = task.target[0] + ' ' + task.target[1];
          given_answer = viaCantTell ? '' : (task.given || '');
          correct = (!viaCantTell && given_answer === target_answer) ? 1 : 0;
        } else {
          target_answer = task.answerKey;
          given_answer = viaCantTell ? '' : (task.selection || '');
          correct = (!viaCantTell && given_answer === target_answer) ? 1 : 0;
        }
        // Stash the trial IN the persisted session so a refresh during the ease
        // screen can't lose it; ease_rating is attached by the following rating
        // screen, then the complete row is enqueued (one summary row per task).
        S.pendingTrial = {
          session_id: S.session_id, participant_code: S.participant_code,
          version: task.v, version_position: task.pos, task: task.task,
          target_answer: target_answer, given_answer: given_answer,
          correct: correct, cant_tell: task.cant_tell, duration_ms: duration,
          first_tap_ms: task.first_tap_ms == null ? '' : task.first_tap_ms,
          taps_total: task.taps_total, wrong_taps: task.wrong_taps,
          selection_changes: task.selection_changes,
          soldout_or_unavailable_taps: task.soldout_or_unavailable_taps,
          left_tab: task.left_tab,
          gap_before_ms: task.gap_before_ms == null ? '' : task.gap_before_ms, // objective "between tasks" time
          ease_rating: '', ease_ms: '' // filled by the following ease screen
        };
        // Keep this task's timing in the per-part accumulator so the TLX screen
        // can file the objective numbers alongside the subjective load rating.
        if (S.part && S.part.t) {
          S.part.t[task.task] = {
            duration_ms: duration, first_tap_ms: task.first_tap_ms,
            gap_before_ms: task.gap_before_ms, taps_total: task.taps_total, wrong_taps: task.wrong_taps
          };
          S.part.lastEndAt = Date.now();
        }
      }
      task = null;
      Sync.flushNow();   // flush the event batch on every task_end
      advance();         // advance() persists S (incl. S.pendingTrial)
    }

    // Bar button clicks (Confirm / I can't tell)
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cvd]'); if (!b || !task) return;
      var kind = b.getAttribute('data-cvd');
      if (kind === 'cant') endTask(true);
      else if (kind === 'confirm' && task.selection != null) { logEvent('confirm', (task.task === 't2' ? 'colour:' : 'step:') + task.selection, ''); endTask(false); }
    });

    // =====================================================================
    //  SCREENS
    // =====================================================================
    function render() {
      var st = stage();
      if (!st) return;
      if (st.k === 'start') return screenStart();
      if (st.k === 'consent') return screenConsent();
      if (st.k === 'practice') return screenPracticeIntro();
      if (st.k === 'interstitial') return screenInterstitial(st);
      if (st.k === 'task') return startTask(st);
      if (st.k === 'rating') return screenRating(st);
      if (st.k === 'tlx') return screenTLX(st);
      if (st.k === 'final') return screenFinal();
      if (st.k === 'thankyou') return screenThankYou();
    }

    function advance() { S.ptr++; save(); render(); }

    // ---- Start ----
    function screenStart() {
      showScreen(
        '<div class="card"><h1>Colour vision shopping study</h1>' +
        '<p class="sub">Facilitator setup. Enter the participant number to begin.</p>' +
        '<label class="q" for="cvd-pn">Participant number' +
        '<span class="hint">Whole number, e.g. 7 → code P007.</span></label>' +
        '<input id="cvd-pn" type="number" min="1" step="1" inputmode="numeric" placeholder="e.g. 7">' +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="start-go" disabled>Continue</button></div></div>'
      );
      var inp = $('#cvd-pn'), go = wrap.querySelector('[data-cvd=start-go]');
      function valid() { return /^\d+$/.test(inp.value) && +inp.value >= 1; }
      inp.addEventListener('input', function () { go.disabled = !valid(); });
      inp.focus();
      go.addEventListener('click', function () {
        if (!valid()) return;
        var n = parseInt(inp.value, 10);
        S.participant_number = n;
        S.participant_code = 'P' + pad3(n);
        S.order_row = (n - 1) % 6;
        S.version_order = SQUARE[S.order_row].slice();
        S.stages = buildStages();
        S.start_iso = nowISO();
        Debug.log('participant ' + S.participant_code + ' row ' + S.order_row + ' order ' + S.version_order.join(''));
        advance();
      });
    }

    // ---- Consent ----
    var CVD_OPTS = [
      ['rg', 'Yes, red–green'],
      ['other', 'Yes, other or not sure which'],
      ['think', 'I think so, never tested'],
      ['no', 'No']
    ];
    function screenConsent() {
      showScreen(
        '<div class="card"><h1>Before we start</h1>' +
        '<p class="sub">Please confirm the following. Your answers are anonymous and used only for research.</p>' +
        '<div class="cvd-opts">' +
        '<button type="button" class="cvd-opt" data-chk="c18"><span class="box"></span>I am 18 years or older</button>' +
        '<button type="button" class="cvd-opt" data-chk="cag"><span class="box"></span>I agree to take part. My answers are anonymous and used only for research.</button>' +
        '</div>' +
        '<label class="q">Do you have colour blindness?</label><div class="cvd-opts" data-grp="cvd">' +
        CVD_OPTS.map(function (o) { return '<button type="button" class="cvd-opt radio" data-cvd-val="' + o[0] + '"><span class="box"></span>' + esc(o[1]) + '</button>'; }).join('') +
        '</div>' +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="consent-go" disabled>Continue</button></div></div>'
      );
      var state = { c18: false, cag: false, cvd: null };
      var go = wrap.querySelector('[data-cvd=consent-go]');
      function sync() { go.disabled = !(state.c18 && state.cag && state.cvd); }
      wrap.querySelectorAll('[data-chk]').forEach(function (b) {
        b.addEventListener('click', function () {
          var k = b.getAttribute('data-chk'); state[k] = !state[k];
          b.classList.toggle('sel', state[k]);
          b.querySelector('.box').innerHTML = state[k] ? '✓' : '';
          sync();
        });
      });
      wrap.querySelectorAll('[data-cvd-val]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.cvd = b.getAttribute('data-cvd-val');
          wrap.querySelectorAll('[data-cvd-val]').forEach(function (x) {
            var on = x === b; x.classList.toggle('sel', on); x.querySelector('.box').innerHTML = on ? '✓' : '';
          });
          sync();
        });
      });
      go.addEventListener('click', function () {
        S.consent_18 = state.c18; S.consent_agree = state.cag; S.cvd_answer = state.cvd; advance();
      });
    }

    // ---- Practice intro ----
    function screenPracticeIntro() {
      showScreen(
        '<div class="card"><h1>Quick practice</h1>' +
        '<p class="sub">A short warm-up so you get used to the grey bar at the top. It is not scored.</p>' +
        '<p style="font-size:15px;line-height:1.5">A task will appear in the bar at the top of the screen. ' +
        'Do what it says using the shop below it. You can tap <b>I can’t tell</b> if you are unsure.</p>' +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="prac-go">Start practice</button></div></div>'
      );
      wrap.querySelector('[data-cvd=prac-go]').addEventListener('click', practiceStart);
    }

    // practice ends via add_to_cart or cant_tell -> but practice uses its own listeners:
    shop.on('add_to_cart', function (d) {
      if (task && task.task === 'practice') { logEvent('add_to_cart', 'colour:' + d.colour + '|size:' + d.size, d.state); endTask(false); }
    });

    // ---- Interstitial ----
    function screenInterstitial(st) {
      showScreen(
        '<div class="card" style="text-align:center">' +
        '<h1>Part ' + st.pos + ' of 6</h1>' +
        '<p class="sub">Three short tasks in this part. Take your time.</p>' +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="inter-go">Start Part ' + st.pos + '</button></div></div>'
      );
      wrap.querySelector('[data-cvd=inter-go]').addEventListener('click', function () {
        // Begin timing the part here (Start press). lastEndAt seeds the gap for Task 1.
        S.part = { v: st.v, pos: st.pos, startedAt: Date.now(), lastEndAt: Date.now(), t: {} };
        shop.resetSession(); advance();
      });
    }

    // ---- Ease rating (1..5, one tap auto-advance) ----
    var EASE = [['1', 'Very difficult'], ['2', ''], ['3', ''], ['4', ''], ['5', 'Very easy']];
    function screenRating(st) {
      showScreen(
        '<div class="card"><h1>How easy was this task?</h1>' +
        '<p class="sub">Tap one.</p>' +
        '<div class="cvd-scale">' +
        EASE.map(function (e) { return '<button type="button" data-ease="' + e[0] + '"><span>' + e[0] + '</span>' + (e[1] ? '<span class="cap">' + e[1] + '</span>' : '') + '</button>'; }).join('') +
        '</div></div>'
      );
      wrap.querySelectorAll('[data-ease]').forEach(function (b) {
        b.addEventListener('click', function () {
          var val = +b.getAttribute('data-ease');
          var easeMs = Date.now() - screenShownAt; // how long they dwelt before rating
          logEvent('rating', 'ease:' + val, '');
          if (S.pendingTrial) { S.pendingTrial.ease_rating = val; S.pendingTrial.ease_ms = easeMs; Sync.enqueue('trials', S.pendingTrial); S.pendingTrial = null; Sync.flushNow(); }
          if (S.part && S.part.t && S.part.t[st.task]) { S.part.t[st.task].ease_rating = val; S.part.t[st.task].ease_ms = easeMs; }
          advance();
        });
      });
    }

    // ---- NASA-TLX + clutter/clarity (one screen per version) ----
    var LIKERT = ['Strongly disagree', '', '', '', 'Strongly agree'];
    function screenTLX(st) {
      showScreen(
        '<div class="card"><h1>About this part</h1>' +
        '<p class="sub">Move each slider and tap an option for each question.</p>' +
        sliderHtml('mental', 'How mentally demanding was this part?', 'Very low', 'Very high') +
        sliderHtml('effort', 'How hard did you have to work?', 'Very low', 'Very high') +
        sliderHtml('frust', 'How irritated or stressed did you feel?', 'Very low', 'Very high') +
        likertHtml('cluttered', 'The screens felt cluttered.') +
        likertHtml('clear', 'The screens were clear to read.') +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="tlx-go" disabled>Continue</button></div></div>'
      );
      var vals = { mental: null, effort: null, frust: null, cluttered: null, clear: null };
      var go = wrap.querySelector('[data-cvd=tlx-go]');
      function sync() { go.disabled = !(vals.mental != null && vals.effort != null && vals.frust != null && vals.cluttered != null && vals.clear != null); }

      // ---- Passive interaction dynamics (indecision / deliberation proxies) ----
      // Per slider: time to first touch, number of repositions, total thumb
      // travel, direction reversals, settle time. Plus the order items were
      // first answered. A confident rater taps once; an unsure one wiggles.
      var dyn = {};
      ['mental', 'effort', 'frust'].forEach(function (k) {
        dyn[k] = { touch_ms: '', adjust: 0, travel: 0, reversals: 0, firstAt: null, lastAt: null, lastVal: null, lastDir: 0 };
      });
      var answerOrder = [];
      function noteFirst(key) { if (answerOrder.indexOf(key) < 0) answerOrder.push(key); }

      ['mental', 'effort', 'frust'].forEach(function (key) {
        var box = wrap.querySelector('.cvd-slider[data-k=' + key + ']');
        var rng = box.querySelector('input'); var out = box.querySelector('.val');
        rng.addEventListener('input', function () {
          var v = +rng.value, nowt = Date.now(), dd = dyn[key];
          if (dd.firstAt == null) { dd.firstAt = nowt; dd.touch_ms = nowt - screenShownAt; noteFirst(key); }
          if (dd.lastVal != null) {
            var delta = v - dd.lastVal;
            if (delta !== 0) {
              dd.travel += Math.abs(delta);
              var dir = delta > 0 ? 1 : -1;
              if (dd.lastDir !== 0 && dir !== dd.lastDir) dd.reversals++;
              dd.lastDir = dir;
            }
          }
          dd.adjust++; dd.lastVal = v; dd.lastAt = nowt;
          box.classList.remove('unset'); vals[key] = v;
          out.classList.remove('unset'); out.textContent = rng.value;
          sync();
        });
      });
      wrap.querySelectorAll('.cvd-scale[data-k]').forEach(function (grp) {
        var key = grp.getAttribute('data-k');
        grp.querySelectorAll('button').forEach(function (b) {
          b.addEventListener('click', function () {
            noteFirst(key);
            vals[key] = +b.getAttribute('data-v');
            grp.querySelectorAll('button').forEach(function (x) { x.classList.toggle('sel', x === b); });
            sync();
          });
        });
      });
      function settle(k) { var dd = dyn[k]; return (dd.firstAt != null && dd.lastAt != null) ? (dd.lastAt - dd.firstAt) : ''; }
      go.addEventListener('click', function () {
        var raw = Math.round(((vals.mental + vals.effort + vals.frust) / 3) * 10) / 10;
        // Objective timing for this part, paired with the subjective load above so
        // task time / reaction time can stand in where the 0–100 rating is noisy.
        var t = (S.part && S.part.t) || {};
        var g = function (k, f) { return (t[k] && t[k][f] != null) ? t[k][f] : ''; };
        var d1 = num(g('t1', 'duration_ms')), d2 = num(g('t2', 'duration_ms')), d3 = num(g('t3', 'duration_ms'));
        var e1 = num(g('t1', 'ease_rating')), e2 = num(g('t2', 'ease_rating')), e3 = num(g('t3', 'ease_rating'));
        var easeMean = (e1 != null && e2 != null && e3 != null) ? Math.round(((e1 + e2 + e3) / 3) * 10) / 10 : '';
        var tasksMs = (d1 || 0) + (d2 || 0) + (d3 || 0);
        var sumTaps = (num(g('t1', 'taps_total')) || 0) + (num(g('t2', 'taps_total')) || 0) + (num(g('t3', 'taps_total')) || 0);
        var sumWrong = (num(g('t1', 'wrong_taps')) || 0) + (num(g('t2', 'wrong_taps')) || 0) + (num(g('t3', 'wrong_taps')) || 0);
        Sync.enqueue('ratings', {
          session_id: S.session_id, participant_code: S.participant_code,
          version: st.v, version_position: st.pos,
          // --- subjective (self-reported) ---
          mental_demand: vals.mental, effort: vals.effort, frustration: vals.frust,
          raw_tlx_3: raw, cluttered: vals.cluttered, clear: vals.clear,
          // --- objective (passively timed) companions ---
          t1_ms: g('t1', 'duration_ms'), t2_ms: g('t2', 'duration_ms'), t3_ms: g('t3', 'duration_ms'),
          tasks_ms: tasksMs,
          t1_first_tap_ms: g('t1', 'first_tap_ms'), t2_first_tap_ms: g('t2', 'first_tap_ms'), t3_first_tap_ms: g('t3', 'first_tap_ms'),
          t2_gap_ms: g('t2', 'gap_before_ms'), t3_gap_ms: g('t3', 'gap_before_ms'),
          part_taps: sumTaps, part_wrong_taps: sumWrong,
          ease_mean: easeMean,
          tlx_response_ms: Date.now() - screenShownAt,          // time deliberating on the TLX screen
          part_ms: (S.part && S.part.startedAt) ? (Date.now() - S.part.startedAt) : '', // whole-part wall-clock
          // --- slider interaction dynamics (indecision proxies) ---
          mental_touch_ms: dyn.mental.touch_ms, mental_adjust: dyn.mental.adjust, mental_travel: dyn.mental.travel, mental_reversals: dyn.mental.reversals, mental_settle_ms: settle('mental'),
          effort_touch_ms: dyn.effort.touch_ms, effort_adjust: dyn.effort.adjust, effort_travel: dyn.effort.travel, effort_reversals: dyn.effort.reversals, effort_settle_ms: settle('effort'),
          frust_touch_ms: dyn.frust.touch_ms, frust_adjust: dyn.frust.adjust, frust_travel: dyn.frust.travel, frust_reversals: dyn.frust.reversals, frust_settle_ms: settle('frust'),
          tlx_answer_order: answerOrder.join(';') // sequence the 5 items were first answered
        });
        Sync.flushNow();
        advance();
      });
    }
    function sliderHtml(key, label, lo, hi) {
      return '<label class="q">' + esc(label) + '</label>' +
        '<div class="cvd-slider unset" data-k="' + key + '"><div class="val unset">Not set</div>' +
        '<input type="range" min="0" max="100" step="5" value="50" aria-label="' + esc(label) + '">' +
        '<div class="ends"><span>' + lo + '</span><span>' + hi + '</span></div></div>';
    }
    function likertHtml(key, label) {
      return '<label class="q">' + esc(label) + '</label>' +
        '<div class="cvd-scale" data-k="' + key + '">' +
        LIKERT.map(function (c, i) { return '<button type="button" data-v="' + (i + 1) + '"><span>' + (i + 1) + '</span>' + (c ? '<span class="cap">' + c + '</span>' : '') + '</button>'; }).join('') +
        '</div>';
    }

    // ---- Final questionnaire ----
    function screenFinal() {
      var noticed = [['tick', 'Tick marks'], ['label', 'Text labels'], ['shape', 'Shapes (crossed-out swatches, dashed borders)'], ['none', 'None']];
      var helped = [['tick', 'Tick marks'], ['label', 'Text labels'], ['shape', 'Shapes'], ['colour', 'Better colours only'], ['none', 'None helped']];
      var parts = [1, 2, 3, 4, 5, 6];
      showScreen(
        '<div class="card"><h1>Last few questions</h1>' +
        '<p class="sub">Tap your answers.</p>' +
        '<label class="q">Which of these did you notice?<span class="hint">Choose any that apply.</span></label>' +
        '<div class="cvd-opts" data-multi="noticed">' + noticed.map(optMulti).join('') + '</div>' +
        '<label class="q">Which helped you the most?</label>' +
        '<div class="cvd-opts" data-single="helped">' + helped.map(optSingle).join('') + '</div>' +
        '<label class="q">Which part was easiest?</label>' +
        '<div class="cvd-opts" data-single="easiest">' + parts.map(function (p) { return optSingle([String(p), 'Part ' + p]); }).join('') + '</div>' +
        '<label class="q">Did any part feel too busy?<span class="hint">Choose any that apply.</span></label>' +
        '<div class="cvd-opts" data-multi="busy">' + parts.map(function (p) { return optMulti([String(p), 'Part ' + p]); }).join('') + optMulti(['none', 'None']) + '</div>' +
        '<div class="foot"><button type="button" class="cvd-primary" data-cvd="final-go" disabled>Finish</button></div></div>'
      );
      var multi = { noticed: {}, busy: {} }, single = { helped: null, easiest: null };
      // Passive per-question dynamics: taps before finalising (confidence proxy),
      // time to first touch, and the order the four questions were answered.
      var meta = { noticed: { clicks: 0, first_ms: null }, helped: { clicks: 0, first_ms: null }, easiest: { clicks: 0, first_ms: null }, busy: { clicks: 0, first_ms: null } };
      var qOrder = [];
      function qTouch(name) { meta[name].clicks++; if (meta[name].first_ms == null) { meta[name].first_ms = Date.now() - screenShownAt; qOrder.push(name); } }
      var go = wrap.querySelector('[data-cvd=final-go]');
      function sync() {
        var noticedAny = Object.keys(multi.noticed).some(function (k) { return multi.noticed[k]; });
        var busyAny = Object.keys(multi.busy).some(function (k) { return multi.busy[k]; });
        go.disabled = !(noticedAny && busyAny && single.helped && single.easiest);
      }
      wrap.querySelectorAll('[data-multi]').forEach(function (grp) {
        var name = grp.getAttribute('data-multi');
        grp.querySelectorAll('[data-v]').forEach(function (b) {
          b.addEventListener('click', function () {
            qTouch(name);
            var v = b.getAttribute('data-v');
            // "None" is exclusive within its group
            if (v === 'none') { multi[name] = { none: !multi[name].none }; }
            else { delete multi[name].none; multi[name][v] = !multi[name][v]; }
            grp.querySelectorAll('[data-v]').forEach(function (x) {
              var on = !!multi[name][x.getAttribute('data-v')];
              x.classList.toggle('sel', on); x.querySelector('.box').innerHTML = on ? '✓' : '';
            });
            sync();
          });
        });
      });
      wrap.querySelectorAll('[data-single]').forEach(function (grp) {
        var name = grp.getAttribute('data-single');
        grp.querySelectorAll('[data-v]').forEach(function (b) {
          b.addEventListener('click', function () {
            qTouch(name);
            single[name] = b.getAttribute('data-v');
            grp.querySelectorAll('[data-v]').forEach(function (x) {
              var on = x === b; x.classList.toggle('sel', on); x.querySelector('.box').innerHTML = on ? '✓' : '';
            });
            sync();
          });
        });
      });
      go.addEventListener('click', function () {
        var noticedList = Object.keys(multi.noticed).filter(function (k) { return multi.noticed[k]; });
        var busyParts = Object.keys(multi.busy).filter(function (k) { return multi.busy[k] && k !== 'none'; });
        // Map part numbers back to the version letters shown in that position.
        var easiestVer = single.easiest && single.easiest !== 'none' ? S.version_order[(+single.easiest) - 1] : single.easiest;
        var busyVers = busyParts.map(function (p) { return S.version_order[(+p) - 1]; });
        var blank = function (x) { return x == null ? '' : x; };
        Sync.enqueue('final', {
          session_id: S.session_id, participant_code: S.participant_code,
          noticed: noticedList.join(';'), helped_most: single.helped,
          easiest_version: easiestVer || '', too_busy_versions: busyVers.join(';'),
          // --- passive dynamics ---
          noticed_count: noticedList.length,
          noticed_changes: meta.noticed.clicks, helped_changes: meta.helped.clicks,
          easiest_changes: meta.easiest.clicks, busy_changes: meta.busy.clicks,
          noticed_first_ms: blank(meta.noticed.first_ms), helped_first_ms: blank(meta.helped.first_ms),
          easiest_first_ms: blank(meta.easiest.first_ms), busy_first_ms: blank(meta.busy.first_ms),
          final_answer_order: qOrder.join(';'),
          final_response_ms: Date.now() - screenShownAt
        });
        Sync.flushNow();
        advance();
      });
    }
    function optMulti(o) { return '<button type="button" class="cvd-opt" data-v="' + o[0] + '"><span class="box"></span>' + esc(o[1]) + '</button>'; }
    function optSingle(o) { return '<button type="button" class="cvd-opt radio" data-v="' + o[0] + '"><span class="box"></span>' + esc(o[1]) + '</button>'; }

    // ---- Thank you ----
    function screenThankYou() {
      if (!S.end_iso) { S.end_iso = nowISO(); save(); }
      if (!S.sent_session) { sendSessionRow(); S.sent_session = true; save(); }
      showScreen(
        '<div class="card" style="text-align:center">' +
        '<div class="big">✓</div><h1>Thank you!</h1>' +
        '<p class="sub">Your session is complete.</p>' +
        '<p>Participant code</p><div class="code">' + esc(S.participant_code) + '</div>' +
        '<div class="sync" id="cvd-sync">Saving… don’t close this page.</div>' +
        '<div class="foot" id="cvd-finact"></div></div>'
      );
      var syncEl = $('#cvd-sync'), act = $('#cvd-finact');
      function tick() {
        var left = Sync.pending();
        if (!HAS_ENDPOINT) {
          syncEl.className = 'sync'; syncEl.textContent = 'Saved locally on this device (' + left + ' rows queued; no endpoint configured).';
          if (!act.childElementCount) {
            var b = document.createElement('button'); b.className = 'cvd-ghost'; b.textContent = 'Download CSV (facilitator)';
            b.addEventListener('click', downloadCSV); act.appendChild(b);
          }
          return;
        }
        if (left === 0) { syncEl.className = 'sync ok'; syncEl.textContent = 'All data saved.'; }
        else { syncEl.className = 'sync'; syncEl.textContent = 'Saving… don’t close this page. (' + left + ' left)'; Sync.flushNow(); setTimeout(tick, 1200); }
      }
      tick();
      // Facilitator CSV always available on ?debug=1
      if (DEBUG && !act.childElementCount) {
        var b2 = document.createElement('button'); b2.className = 'cvd-ghost'; b2.textContent = 'Download CSV (facilitator)';
        b2.addEventListener('click', downloadCSV); act.appendChild(b2);
      }
    }

    function sessionRow() {
      var mm = function (q) { try { return matchMedia(q).matches; } catch (e) { return false; } };
      return {
        session_id: S.session_id, participant_code: S.participant_code, participant_number: S.participant_number,
        order_row: S.order_row, version_order: (S.version_order || []).join(''),
        cvd_answer: S.cvd_answer, consent_18: S.consent_18 ? 1 : 0, consent_agree: S.consent_agree ? 1 : 0,
        start_iso: S.start_iso, end_iso: S.end_iso,
        total_ms: (S.start_iso && S.end_iso) ? (new Date(S.end_iso) - new Date(S.start_iso)) : '',
        user_agent: navigator.userAgent, screen_w: window.screen && screen.width, screen_h: window.screen && screen.height,
        device_pixel_ratio: window.devicePixelRatio || 1,
        prefers_contrast: mm('(prefers-contrast: more)') ? 'more' : (mm('(prefers-contrast: less)') ? 'less' : 'no-preference'),
        forced_colors: mm('(forced-colors: active)') ? 'active' : 'none',
        prefers_color_scheme: mm('(prefers-color-scheme: dark)') ? 'dark' : 'light',
        app_build: APP_BUILD
      };
    }
    function sendSessionRow() { Sync.enqueue('sessions', sessionRow()); Sync.flushNow(); }

    // ---- Facilitator CSV (offline fallback) ----
    function downloadCSV() {
      var items = Sync.dump();
      // group by sheet; one CSV section per sheet, concatenated
      var bySheet = {};
      items.forEach(function (it) { (bySheet[it.sheet] = bySheet[it.sheet] || []).push(it.row); });
      // Make sure the session row is present even if already sent.
      if (!bySheet.sessions) bySheet.sessions = [sessionRow()];
      var out = [];
      Object.keys(bySheet).forEach(function (sheet) {
        var rows = bySheet[sheet]; if (!rows.length) return;
        var cols = Object.keys(rows[0]);
        out.push('# ' + sheet);
        out.push(cols.join(','));
        rows.forEach(function (r) { out.push(cols.map(function (c) { return csvCell(r[c]); }).join(',')); });
        out.push('');
      });
      var blob = new Blob([out.join('\n')], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (S.participant_code || 'session') + '_cvd_study.csv';
      document.body.appendChild(a); a.click(); a.remove();
    }
    function csvCell(v) {
      var s = v == null ? '' : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    // -------------------------------------------------- resume / kick off
    // If resuming mid-task, re-enter the task cleanly (restart that task's
    // timer — a refresh is a fresh start for that single task).
    render();
    Sync.flushNow();
    Debug.log('study booted; resume ptr=' + S.ptr + ' endpoint=' + (HAS_ENDPOINT ? 'yes' : 'no(offline)'));

    // expose for the e2e harness / facilitator console
    window.CVDStudy._state = function () { return S; };
    window.CVDStudy._square = SQUARE;
    window.CVDStudy._pending = function () { return Sync.pending(); };
    window.CVDStudy._downloadCSV = downloadCSV;
  }

  window.CVDStudy = { boot: boot };
})();
