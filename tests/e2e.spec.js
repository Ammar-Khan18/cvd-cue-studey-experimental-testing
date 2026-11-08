const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const url = 'file://' + path.resolve('dist/index.html');
const out = process.argv[2];
const fails = []; const check = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' :: ' + x : '')); if (!ok) fails.push(n); };
// [has_colour_fix, has_ticks, has_labels, has_shapes]
const CONF = { A:[0,0,0,0], B:[1,0,0,0], T:[1,1,0,0], L:[1,0,1,0], S:[1,0,0,1], C:[1,1,1,1] };
const VERS = ['A','B','T','L','S','C'];
const count = (p, sel) => p.locator(sel).count();

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.evaluate(() => document.fonts.ready);

  // ---- It is a desktop website, not the old study tool ----
  check('desktop header present', (await count(p, '#hdr')) === 1);
  check('no study setup form', (await count(p, '[data-sact=begin]')) === 0 && (await count(p, '#pid')) === 0);
  check('version switcher is a dropdown', (await count(p, 'select#vpick')) === 1 && (await count(p, '#vpick option')) === 6);
  check('home has product grid', (await count(p, '.card')) === 8);
  check('home has category tiles', (await count(p, '.tile')) === 8);
  check('home has promo banner', (await count(p, '.hero')) === 1);
  check('cards carry stock state', (await count(p, '.card .stk')) === 8);
  await p.screenshot({ path: `${out}/home.png` });

  // ---- Per-version cue presence + isolation on the product page ----
  await p.click('.card >> nth=0');               // open product detail
  check('on product page', (await count(p, '.pdp')) === 1);
  for (const v of VERS) {
    const [fix, tick, label, shape] = CONF[v];
    await p.selectOption('#vpick', v);
    check(`${v} palette`, (await p.getAttribute('#root', 'data-v')) === (fix ? 'B' : 'A'));
    check(`${v} thumb names`, (await count(p, '.gthumb span:not(.im)')) === (label ? 6 : 0));
    check(`${v} selected swatch tick`, (await count(p, '.colour .tk')) === tick);
    check(`${v} selected size tick`, (await count(p, '.size.on svg')) === tick);
    check(`${v} sold-out cross`, (await count(p, '.colour .x')) === shape);
    check(`${v} sold-out label`, (await count(p, '.chip-so')) === label);
    check(`${v} low-stock swatch`, (await count(p, '.colour.low')) === 1);
    check(`${v} low-stock label`, (await count(p, '.chip-low')) === label);
    check(`${v} low-stock tick badge`, (await count(p, '.lowtick')) === tick);
    check(`${v} low-stock shape`, (await count(p, '.lowshp')) === shape);
    check(`${v} unavailable size dashed`, (await p.locator('.size.no').first().evaluate(e => getComputedStyle(e).borderTopStyle)) === (shape ? 'dashed' : 'none'));
    check(`${v} selected summary`, (await p.textContent('.picked')).startsWith('Selected') === !!label);
    check(`${v} stock line present`, (await count(p, '.pstock .stk')) === 1);
    check(`${v} stock text only when labels`, (await count(p, '.pstock .stk .t')) === (label ? 1 : 0));
  }
  await p.screenshot({ path: `${out}/product-C.png` });

  // ---- Full desktop site navigation: home -> search -> product -> cart -> checkout -> orders -> track ----
  await p.selectOption('#vpick', 'C');
  await p.click('.logo'); check('nav home', (await count(p, '.hero')) === 1);
  await p.click('.hbtn[data-go=orders]'); check('nav orders', (await count(p, '.orow')) === 3);
  await p.click('.catin button >> nth=0'); check('nav search (category)', (await count(p, '.shop .card')) === 8);
  await p.click('.card >> nth=0'); check('nav product', (await count(p, '.pdp')) === 1);

  // low-stock is purchasable (selectable); select it then add to cart
  await p.click('.colour.low'); check('low-stock selectable', (await p.textContent('.picked')).includes('Brown'));
  await p.click('.colour[data-val="Charcoal Grey"]');
  await p.click('[data-act=plus]'); await p.click('[data-act=add]');
  check('add to cart -> cart', (await count(p, '.citem')) === 1);
  check('cart badge', (await p.textContent('.hcart .cnt')) === '2');
  await p.click('[data-cart=plus][data-ci="0"]'); check('cart qty +', (await p.textContent('.hcart .cnt')) === '3');

  await p.click('[data-go=checkout]'); check('checkout payment radios', (await count(p, '.pay')) === 3);
  check('checkout one selected', (await count(p, '.pay.on')) === 1);
  check('C payment selected label', (await count(p, '.pay.on .selt')) === 1);
  check('C payment selected tick+shape', (await count(p, '.pay.on .pshp')) === 2);
  await p.click('.pay[data-pay=card]'); check('payment selection changes', (await p.getAttribute('.pay[data-pay=card]', 'aria-checked')) === 'true');
  await p.click('[data-go=placed]');
  check('place order -> orders', (await count(p, '.orow')) === 3);
  check('order placed banner', (await count(p, '.banner')) === 1);
  check('cart cleared after order', (await count(p, '.hcart .cnt')) === 0);

  // ---- Order tracking cues (C vs A) ----
  await p.click('.orow >> nth=0'); check('track timeline', (await count(p, '.step-t')) === 5);
  check('C tracking label pill', (await count(p, '.pill')) === 1);
  check('C completed steps show ticks', (await count(p, '.step-t:not(.cur) .rl svg path')) > 0);
  await p.screenshot({ path: `${out}/track-C.png` });
  await p.selectOption('#vpick', 'A');
  check('A tracking no pill', (await count(p, '.pill')) === 0);

  // ---- Empty cart state ----
  await p.click('[data-go=cart]'); check('cart empty state', (await count(p, '.empty')) === 1);

  // ---- ?v= URL param sets the version; #/route sets the page ----
  await p.goto(url + '?v=S#/product'); await p.evaluate(() => document.fonts.ready);
  check('param sets version S', (await p.inputValue('#vpick')) === 'S');
  check('param opens product route', (await count(p, '.pdp')) === 1);
  check('S shows shapes not labels', (await count(p, '.lowshp')) === 1 && (await count(p, '.chip-low')) === 0);

  // ---- Responsive: no horizontal overflow on a narrow desktop/tablet width ----
  await p.setViewportSize({ width: 820, height: 900 }); await p.goto(url);
  check('no sideways scroll at 820px', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

  check('no page errors', !errs.length, errs.join(';'));
  console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASSED'); await b.close();
  process.exit(fails.length ? 1 : 0);
})();
