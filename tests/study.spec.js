// End-to-end test for STUDY MODE (?study=1).
// Rebuilds dist/ with a mock endpoint baked in, starts a local mock Apps Script
// server, then drives a full simulated session in a headless browser:
//   - verifies the counterbalanced version order for participants 1..6
//   - runs the practice + all six parts (three tasks each) + ratings/TLX/final
//   - checks a refresh mid-task resumes at the same step
//   - confirms every row reached the (mock) Google Sheet, and prints one
//     example "trials" row per task plus the per-participant order table.
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const http = require('http');
const path = require('path'), fs = require('fs');

const PORT = 8098;
const ENDPOINT = 'http://127.0.0.1:' + PORT + '/collect';
const TOKEN = 'test-secret';
const url = 'file://' + path.resolve('dist/index.html');

const fails = [];
const check = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x != null && x !== '' ? ' :: ' + x : '')); if (!ok) fails.push(n); };

// The six balanced Latin-square rows; a session is randomly assigned one of these.
const SQUARE_ROWS = ['ABCTSL', 'BTALCS', 'TLBSAC', 'LSTCBA', 'SCLATB', 'CASBLT'];

(async () => {
  // 1) Rebuild with the mock endpoint baked in (build injects window.STUDY_*).
  const b = spawnSync(process.execPath, ['scripts/build.js'], {
    cwd: path.resolve('.'),
    env: Object.assign({}, process.env, { STUDY_ENDPOINT: ENDPOINT, STUDY_TOKEN: TOKEN, STUDY_BUILD: 'test-build' }),
    encoding: 'utf8'
  });
  process.stdout.write(b.stdout || ''); if (b.status !== 0) { console.error(b.stderr); process.exit(1); }

  // 2) Mock Apps Script endpoint — captures rows per sheet, echoes {ok:true}.
  const store = { sessions: [], trials: [], ratings: [], final: [], events: [], enchroma: [], uploads: [] };
  const server = http.createServer((req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Content-Type': 'application/json'
    };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const p = JSON.parse(body || '{}');
        if (p.token !== TOKEN) { res.writeHead(401, cors); return res.end('{"ok":false,"error":"bad token"}'); }
        if (p.action === 'upload') {
          store.uploads.push({ participant_code: p.participant_code, name: (p.filename || '') + (p.ext || ''), bytes: (p.data_base64 || '').length });
          res.writeHead(200, cors); return res.end(JSON.stringify({ ok: true, url: 'https://mock.drive/' + encodeURIComponent((p.filename || 'file') + (p.ext || '')), name: (p.filename || '') + (p.ext || '') }));
        }
        if (store[p.sheet]) (p.rows || []).forEach(r => store[p.sheet].push(r));
        res.writeHead(200, cors); res.end('{"ok":true}');
      } catch (e) { res.writeHead(400, cors); res.end('{"ok":false}'); }
    });
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => m.type() === 'error' && errs.push(m.text()));

  const screenTitle = () => page.textContent('#cvd-screen.on h1').catch(() => '');
  const waitTitle = async (re) => { await page.waitForFunction(r => { const h = document.querySelector('#cvd-screen.on h1'); return h && new RegExp(r, 'i').test(h.textContent); }, re.source, { timeout: 8000 }); };
  const state = () => page.evaluate(() => window.CVDStudy._state());

  async function freshSession() {
    await page.goto(url + '?shop=1');          // plain shop: no study boot, safe place to clear storage
    await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
    await page.goto(url + '?study=1');          // fresh study session (auto id + random order)
    await page.evaluate(() => document.fonts.ready);
    await waitTitle(/before we start/i);        // first screen is now consent
  }

  // ---------------------------------------------------------------- Part A: auto id + per-session shuffle
  // No participant number is typed: the identifier is auto-generated and the
  // version order is a full random shuffle of the six versions (720 orders), so
  // repeat sessions on one device almost never share an order. Verify that every
  // assignment is a valid permutation, codes are unique, and orders are jumbled
  // (far more than six distinct orders across 48 sessions).
  console.log('\n--- Auto identifier + per-session shuffle (48 fresh sessions) ---');
  const seenRows = new Set(); const seenCodes = new Set(); let allValid = true, allCodeFmt = true;
  const sorted = s => s.split('').sort().join('');
  const ABCTSL = sorted('ABCTSL');
  for (let i = 0; i < 48; i++) {
    await freshSession();
    const s = await state();
    const order = s.version_order.join('');
    if (sorted(order) !== ABCTSL) allValid = false;   // a permutation of all six, no repeats/missing
    if (!/^P-[0-9A-F]{6}$/.test(s.participant_code)) allCodeFmt = false;
    seenRows.add(order); seenCodes.add(s.participant_code);
  }
  check('every assigned order is a valid permutation of the six versions', allValid);
  check('participant codes match P-XXXXXX format', allCodeFmt);
  check('participant codes are unique', seenCodes.size === 48, `${seenCodes.size}/48`);
  // With 720 possible orders and 48 draws, collisions are rare; require the
  // orders to be well jumbled (far beyond the old six fixed rows).
  check('version orders are jumbled per session (not a handful of fixed rows)', seenRows.size >= 40, `${seenRows.size}/48 distinct`);

  // ---------------------------------------------------------------- helpers for a task run
  // 1x1 PNG, used as the (required) EnChroma result screenshot.
  const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  async function doConsent(enchResult) {
    await page.click('[data-chk=c18]');
    await page.click('[data-chk=cag]');
    await page.click(`[data-single=ench] [data-v="${enchResult || 'normal'}"]`);
    await page.setInputFiles('#cvd-ench-file', { name: 'enchroma.png', mimeType: 'image/png', buffer: PNG_1x1 });
    await page.waitForFunction(() => { const b = document.querySelector('[data-cvd=consent-go]'); return b && !b.disabled; }, null, { timeout: 8000 });
    await page.click('[data-cvd=consent-go]');
    // Upload + enchroma row happen before advancing; wait for the next screen.
    await waitTitle(/quick practice/i);
  }
  async function barVisible() { return (await page.locator('#cvd-bar').isVisible()); }
  let easeChecked = false;
  async function doEase(v) {
    await waitTitle(/how easy/i);
    if (!easeChecked) {
      easeChecked = true;
      check('ease button >= 44px tall', await page.evaluate(() => {
        const b = document.querySelector('[data-ease]'); return b && b.getBoundingClientRect().height >= 44;
      }));
    }
    await page.click(`[data-ease="${v}"]`);
  }
  async function setSlider(key, val) {
    await page.$eval(`.cvd-slider[data-k=${key}] input`, (el, v) => {
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
    }, String(val));
  }
  async function doTLX() {
    await waitTitle(/about this part/i);
    await setSlider('mental', 40); await setSlider('effort', 55); await setSlider('frust', 20);
    await page.click('.cvd-scale[data-k=cluttered] button[data-v="2"]');
    await page.click('.cvd-scale[data-k=clear] button[data-v="4"]');
    await page.click('[data-cvd=tlx-go]');
  }

  // Run the three tasks of the current part. `mode` controls whether the
  // participant answers correctly (to exercise the correctness scoring).
  async function runPart(order, pos, { t1correct = true } = {}) {
    const v = order[pos - 1];
    // interstitial
    await waitTitle(new RegExp(`Part ${pos} of 6`, 'i'));
    await page.click('[data-cvd=inter-go]');

    // ---- Task 1 (starts on Home): find Cotton T-shirt, pick target colour+size, add ----
    await page.waitForFunction(() => document.querySelector('#cvd-bar') && document.querySelector('#cvd-bar').offsetHeight > 0);
    const d = await page.evaluate(ver => window.__SHOP__.studyOf(ver), v);
    await page.click('.card >> nth=0');                   // open Cotton Round Neck T-Shirt (index 0)
    await page.waitForSelector('.pdp');
    const colour = t1correct ? d.target[0] : d.low;       // low-stock colour is a valid wrong answer
    const size = t1correct ? d.target[1] : 'S';
    await page.click(`.colour[data-val="${colour}"]`);
    await page.click(`.size[data-val="${size}"]`);
    await page.click('[data-act=add]');
    await doEase(5);

    // ---- Task 2 (product page): tap the SOLD OUT colour, Confirm ----
    await page.waitForFunction(() => document.querySelector('#cvd-bar [data-cvd=confirm]'));
    await page.waitForSelector('.colour.sold');
    check(`${v} p${pos} confirm disabled before select`, (await page.getAttribute('#cvd-bar [data-cvd=confirm]', 'disabled')) !== null);
    await page.click('.colour.sold', { force: true }); // aria-disabled, but a real tap's click still fires
    await page.waitForFunction(() => !document.querySelector('#cvd-bar [data-cvd=confirm]').disabled);
    await page.click('#cvd-bar [data-cvd=confirm]');
    await doEase(3);

    // ---- Task 3 (Home): My Orders -> order -> current step -> Confirm ----
    await page.waitForFunction(() => document.querySelector('#cvd-bar [data-cvd=confirm]'));
    await page.click('.hbtn[data-go=orders]');
    await page.waitForSelector('.orow');
    if (pos === 1) { const n = await page.locator('.orow').count(); check('study mode shows exactly one order (no ambiguity)', n === 1, n); }
    await page.click('.orow >> nth=0');
    await page.waitForSelector('.step-t.cur');
    await page.click('.step-t.cur');
    await page.waitForFunction(() => !document.querySelector('#cvd-bar [data-cvd=confirm]').disabled);
    await page.click('#cvd-bar [data-cvd=confirm]');
    await doEase(4);

    // ---- TLX ----
    await doTLX();
  }

  async function doFinal() {
    await waitTitle(/last few questions/i);
    await page.click('[data-multi=noticed] [data-v=tick]');
    await page.click('[data-multi=noticed] [data-v=label]');
    await page.click('[data-single=helped] [data-v=colour]');
    await page.click('[data-single=easiest] [data-v=T]');   // easiest style = tick marks
    await page.click('[data-multi=busy] [data-v=S]');        // too busy = shapes
    await page.click('[data-cvd=final-go]');
  }

  // ---------------------------------------------------------------- Part B: full session
  console.log('\n--- Full simulated session ---');
  await freshSession();                         // lands on consent (auto id + order)
  const sInit = await state();
  const order = sInit.version_order.join('');    // whatever random order was assigned
  check('session starts on consent (no participant-number screen)', (await screenTitle()).match(/before we start/i) != null);
  check('auto participant code assigned', /^P-[0-9A-F]{6}$/.test(sInit.participant_code), sInit.participant_code);
  console.log('assigned code ' + sInit.participant_code + ', order ' + order);
  await doConsent();

  // Practice — the instructed colour+size must NOT be the defaults, so the
  // participant has to actually tap (Navy Blue / L; defaults are Charcoal Grey / M).
  await waitTitle(/quick practice/i);
  await page.click('[data-cvd=prac-go]');
  await page.waitForFunction(() => document.querySelector('#cvd-bar') && document.querySelector('#cvd-bar').offsetHeight > 0);
  check('practice: version dropdown hidden', (await page.locator('#vpick').count()) === 0);
  check('practice: shop pushed below bar (header offset)', await page.evaluate(() => {
    const top = getComputedStyle(document.querySelector('#hdr')).top; return parseInt(top, 10) > 0;
  }));
  check('practice: answer not pre-selected (default colour != Navy Blue)', await page.evaluate(() => {
    const on = document.querySelector('.colour.on .tx'); return on && on.textContent.trim() !== 'Navy Blue';
  }));
  check('practice: default size != L', await page.evaluate(() => {
    const on = document.querySelector('.size.on'); return on && on.textContent.trim() !== 'L';
  }));
  // tap targets >= 44px (spec §8) — check the bar's "I can't tell" button
  check('bar button >= 44px tall', await page.evaluate(() => {
    const b = document.querySelector('#cvd-bar [data-cvd=cant]'); return b && b.getBoundingClientRect().height >= 44;
  }));
  // complete practice: choose Navy Blue, size L, add
  await page.click('.colour[data-val="Navy Blue"]');
  await page.click('.size[data-val="L"]');
  await page.click('[data-act=add]');

  // Part 1 — then test refresh/resume mid-Part-2
  await runPart(order, 1);

  // Refresh resume check: we are now at the Part 2 interstitial.
  await waitTitle(/Part 2 of 6/i);
  const beforePtr = (await state()).ptr;
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await waitTitle(/Part 2 of 6/i);
  const afterPtr = (await state()).ptr;
  check('refresh resumes at same step', beforePtr === afterPtr, `${beforePtr} -> ${afterPtr}`);

  // mid-TASK refresh: start Part 2, enter Task 1, reload, expect to still be in Part 2 task flow
  await page.click('[data-cvd=inter-go]');
  await page.waitForSelector('.card');
  const midStage = await page.evaluate(() => { const s = window.CVDStudy._state(); return s.stages[s.ptr]; });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelector('#cvd-bar') && document.querySelector('#cvd-bar').offsetHeight > 0);
  const midStage2 = await page.evaluate(() => { const s = window.CVDStudy._state(); return s.stages[s.ptr]; });
  check('refresh mid-task resumes same version+task', JSON.stringify(midStage) === JSON.stringify(midStage2), `${midStage.v}/${midStage.task}`);

  // finish Part 2's three tasks (we're already in Task 1)
  await page.waitForSelector('.card');
  {
    const v = order[1];
    const d = await page.evaluate(ver => window.__SHOP__.studyOf(ver), v);
    await page.click('.card >> nth=0'); await page.waitForSelector('.pdp');
    await page.click(`.colour[data-val="${d.target[0]}"]`);
    await page.click(`.size[data-val="${d.target[1]}"]`);
    await page.click('[data-act=add]'); await doEase(5);
    await page.waitForSelector('.colour.sold'); await page.click('.colour.sold', { force: true });
    await page.waitForFunction(() => !document.querySelector('#cvd-bar [data-cvd=confirm]').disabled);
    await page.click('#cvd-bar [data-cvd=confirm]'); await doEase(2);
    await page.click('.hbtn[data-go=orders]'); await page.waitForSelector('.orow'); await page.click('.orow >> nth=0');
    await page.waitForSelector('.step-t.cur'); await page.click('.step-t.cur');
    await page.waitForFunction(() => !document.querySelector('#cvd-bar [data-cvd=confirm]').disabled);
    await page.click('#cvd-bar [data-cvd=confirm]'); await doEase(4);
    await doTLX();
  }

  // Parts 3..6
  for (let pos = 3; pos <= 6; pos++) await runPart(order, pos);

  // Final + thank you
  await doFinal();
  await waitTitle(/thank you/i);
  check('thank-you shows the auto participant code', (await page.textContent('#cvd-screen .code')).trim() === sInit.participant_code, await page.textContent('#cvd-screen .code'));
  // wait for the send queue to drain
  await page.waitForFunction(() => window.CVDStudy._pending() === 0, null, { timeout: 8000 }).catch(() => {});
  check('sync queue drained', (await page.evaluate(() => window.CVDStudy._pending())) === 0);
  await page.waitForFunction(() => /All data saved/.test(document.querySelector('#cvd-sync').textContent), null, { timeout: 4000 }).catch(() => {});
  check('thank-you reports all saved', /All data saved/.test(await page.textContent('#cvd-sync')));

  // ---------------------------------------------------------------- Part C: verify what reached the Sheet
  check('1 session row received', store.sessions.length === 1, store.sessions.length);
  check('18 trials rows received (6 parts x 3 tasks)', store.trials.length === 18, store.trials.length);
  check('6 ratings (TLX) rows received', store.ratings.length === 6, store.ratings.length);
  check('1 final row received', store.final.length === 1, store.final.length);
  check('events received (>100)', store.events.length > 100, store.events.length);

  const sess = store.sessions[0] || {};
  check('session version_order correct', sess.version_order === order, sess.version_order);
  check('session has consent flags', sess.consent_18 === 1 && sess.consent_agree === 1);
  check('session has NO cvd_answer / participant_number columns', !('cvd_answer' in sess) && !('participant_number' in sess));
  check('session participant_code is auto format', /^P-[0-9A-F]{6}$/.test(sess.participant_code), sess.participant_code);
  check('session app_build injected', sess.app_build === 'test-build', sess.app_build);

  // ---- EnChroma colour-vision check + screenshot upload ----
  check('1 enchroma row received', store.enchroma.length === 1, store.enchroma.length);
  const ench = store.enchroma[0] || {};
  check('enchroma result recorded', ench.enchroma_result === 'normal', ench.enchroma_result);
  check('enchroma screenshot uploaded (url stored)', /^https:\/\/mock\.drive\//.test(ench.screenshot_url || ''), ench.screenshot_url);
  check('enchroma screenshot_status = uploaded', ench.screenshot_status === 'uploaded', ench.screenshot_status);
  check('screenshot upload reached Drive endpoint', store.uploads.length === 1, store.uploads.length);
  check('uploaded file named with participant code', store.uploads[0] && store.uploads[0].name === sInit.participant_code + '_enchroma.png', store.uploads[0] && store.uploads[0].name);
  check('session row carries enchroma result + screenshot url', sess.enchroma_result === 'normal' && /^https:\/\/mock\.drive\//.test(sess.enchroma_screenshot_url || ''), sess.enchroma_screenshot_url);

  // ---- Per-device identity (spot repeat sessions on the same device) ----
  check('session has device_id', typeof sess.device_id === 'string' && sess.device_id.length > 0, sess.device_id);
  check('session has device_session_seq', +sess.device_session_seq >= 1, sess.device_session_seq);
  check('enchroma row carries same device_id', ench.device_id === sess.device_id, ench.device_id);

  const p1 = store.trials.filter(t => t.version === order[0] && t.version_position === 1);
  const byTask = t => p1.find(r => r.task === t);
  check('t1 scored correct', byTask('t1') && byTask('t1').correct === 1, byTask('t1') && byTask('t1').given_answer);
  check('t2 scored correct', byTask('t2') && byTask('t2').correct === 1, byTask('t2') && byTask('t2').given_answer);
  check('t3 scored correct', byTask('t3') && byTask('t3').correct === 1, byTask('t3') && byTask('t3').given_answer);
  check('ease rating captured in trial', byTask('t1') && byTask('t1').ease_rating === 5, byTask('t1') && byTask('t1').ease_rating);

  console.log('\n--- One example trials row per task (Part 1, version ' + order[0] + ') ---');
  ['t1', 't2', 't3'].forEach(t => { const r = byTask(t); if (r) console.log(t + ': ' + JSON.stringify(r)); });

  // ---- Hidden timing metrics (objective companions to the self-reported load) ----
  const num = x => (x === '' || x == null) ? null : +x;
  const tr1 = byTask('t1');
  check('trial has numeric duration_ms', num(tr1.duration_ms) > 0, tr1.duration_ms);
  check('trial has gap_before_ms field', 'gap_before_ms' in tr1 && num(tr1.gap_before_ms) != null, tr1.gap_before_ms);
  check('trial has ease_ms (dwell on ease screen)', num(tr1.ease_ms) >= 0, tr1.ease_ms);
  check('t2 gap_before_ms > 0 (time between tasks)', num(byTask('t2').gap_before_ms) > 0, byTask('t2').gap_before_ms);

  const tlx = store.ratings.find(r => r.version === order[0]);
  check('TLX raw_tlx_3 = mean of three', tlx && Math.abs(tlx.raw_tlx_3 - (40 + 55 + 20) / 3) < 0.6, tlx && tlx.raw_tlx_3);
  // objective timing filed alongside the subjective rating, same row
  check('ratings row carries per-task durations', num(tlx.t1_ms) > 0 && num(tlx.t2_ms) > 0 && num(tlx.t3_ms) > 0, `${tlx.t1_ms}/${tlx.t2_ms}/${tlx.t3_ms}`);
  check('ratings tasks_ms = sum of t1..t3', num(tlx.tasks_ms) === num(tlx.t1_ms) + num(tlx.t2_ms) + num(tlx.t3_ms), tlx.tasks_ms);
  check('ratings part_ms >= tasks_ms', num(tlx.part_ms) >= num(tlx.tasks_ms), `${tlx.part_ms} >= ${tlx.tasks_ms}`);
  check('ratings has reaction times (first_tap)', num(tlx.t1_first_tap_ms) >= 0 && num(tlx.t2_first_tap_ms) >= 0, `${tlx.t1_first_tap_ms}/${tlx.t2_first_tap_ms}`);
  check('ratings has between-task gaps', num(tlx.t2_gap_ms) > 0 && num(tlx.t3_gap_ms) > 0, `${tlx.t2_gap_ms}/${tlx.t3_gap_ms}`);
  check('ratings tlx_response_ms > 0', num(tlx.tlx_response_ms) > 0, tlx.tlx_response_ms);
  check('ratings ease_mean present', num(tlx.ease_mean) >= 1, tlx.ease_mean);
  console.log('\n--- Objective timing filed with the subjective load (Part 1, v' + order[0] + ') ---');
  console.log(JSON.stringify({
    mental_demand: tlx.mental_demand, effort: tlx.effort, frustration: tlx.frustration, raw_tlx_3: tlx.raw_tlx_3,
    ease_mean: tlx.ease_mean, tasks_ms: tlx.tasks_ms, part_ms: tlx.part_ms,
    t1_ms: tlx.t1_ms, t2_ms: tlx.t2_ms, t3_ms: tlx.t3_ms,
    t1_first_tap_ms: tlx.t1_first_tap_ms, t2_gap_ms: tlx.t2_gap_ms, t3_gap_ms: tlx.t3_gap_ms,
    tlx_response_ms: tlx.tlx_response_ms
  }, null, 0));
  const fin = store.final[0] || {};
  check('final easiest_version recorded by style (letter)', fin.easiest_version === 'T', fin.easiest_version);
  check('final too_busy_versions recorded by style (letter)', fin.too_busy_versions === 'S', fin.too_busy_versions);
  check('final noticed captured', fin.noticed === 'tick;label', fin.noticed);
  check('final helped_most captured', fin.helped_most === 'colour', fin.helped_most);

  // ---------------------------------------------------------------- "Start new participant" resets in the same browser
  check('thank-you has Start new participant button', (await page.locator('#cvd-screen [data-cvd=new]').count()) === 1);
  await page.click('#cvd-screen [data-cvd=new]');           // clears session + reloads
  await page.evaluate(() => document.fonts.ready);
  await waitTitle(/before we start/i);                       // fresh session -> consent
  const sNew = await state();
  check('new participant gets a different code', sNew.participant_code !== sInit.participant_code, `${sInit.participant_code} -> ${sNew.participant_code}`);
  check('new session starts at the beginning (ptr 0)', sNew.ptr === 0, sNew.ptr);
  // Request #3: the same device keeps its device_id across "Start new participant",
  // with an incrementing per-device sequence, so repeat sessions on one device are linkable.
  check('new participant keeps the same device_id', sNew.device_id === sInit.device_id, `${sInit.device_id} -> ${sNew.device_id}`);
  check('device_session_seq increments on same device', sNew.device_session_seq === sInit.device_session_seq + 1, `${sInit.device_session_seq} -> ${sNew.device_session_seq}`);

  // ---------------------------------------------------------------- facilitator preview
  // ?preview=<screen> jumps straight to a screen in a throwaway session.
  await page.goto(url + '?study=1&preview=final');
  await page.evaluate(() => document.fonts.ready);
  await waitTitle(/last few questions/i);
  check('preview=final lands on the final questionnaire', /last few/i.test(await screenTitle()));
  await page.goto(url + '?study=1&preview=tlx');
  await page.evaluate(() => document.fonts.ready);
  await waitTitle(/about this part/i);
  check('preview=tlx lands on the TLX screen', /about this part/i.test(await screenTitle()));

  // ---------------------------------------------------------------- tap-target / overflow sanity
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(url + '?study=1&preview=final');
  await page.evaluate(() => document.fonts.ready);
  await waitTitle(/last few questions/i);
  check('no sideways scroll at 360px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  check('no page errors', !errs.length, errs.join(' ; '));
  await browser.close();
  await new Promise(r => server.close(r));

  // Restore an offline (no-endpoint) dist so later/manual use isn't endpoint-baked.
  spawnSync(process.execPath, ['scripts/build.js'], { cwd: path.resolve('.'), encoding: 'utf8' });

  console.log('\n' + (fails.length ? fails.length + ' FAILED' : 'ALL PASSED'));
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
