// Regression suite for Pitch Board. Run from the repo root:  node tests/regression.js
// Needs Playwright with Chromium. Serves the repo itself, drives the app like a coach would (hold, tap, drag),
// and checks every variant, both orientations and a phone. Prints one line per check and exits 1 on any failure.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };

(async () => {
  const server = http.createServer((req, res) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  }).listen(0);
  const URL = `http://localhost:${server.address().port}/index.html`;
  const browser = await chromium.launch();
  const SCREENS = [['tablet landscape', 1280, 800], ['tablet portrait', 800, 1280], ['phone', 390, 844]];

  for (const [screen, w, h] of SCREENS) {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload();
    const off = await p.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return [r.left, r.top]; });
    const pt = async (x, y) => { const [a, c] = await p.evaluate(([x, y]) => window.__pb.toScreen(x, y), [x, y]); return [a + off[0], c + off[1]]; };
    const hold = async (xy) => { await p.mouse.move(...xy); await p.mouse.down(); await p.waitForTimeout(520); await p.mouse.up(); await p.waitForTimeout(150); };
    const tap = async (xy) => { await p.mouse.move(...xy); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(60); };
    const drag = async (xy, dx, dy) => { await p.mouse.move(...xy); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(xy[0] + dx * i / 10, xy[1] + dy * i / 10); await p.mouse.up(); await p.waitForTimeout(60); };
    const ring = async (txt) => { await p.locator('#ring button', { hasText: txt }).first().click({ timeout: 3000 }); await p.waitForTimeout(400); };
    const reset = async () => { for (let i = 0; i < 3; i++) if (await p.locator('#clear').isEnabled()) await p.locator('#clear').click(); await p.waitForTimeout(100); };
    const S = () => p.evaluate(() => ({ tokens: window.__pb.tokens.map((t) => ({ ...t })), strokes: window.__pb.strokes.length, ball: window.__pb.ball, ruck: window.__pb.ruck }));
    const tok = async (n, team = 0) => (await S()).tokens.find((t) => t.team === team && t.n === n);
    const setMode = async (m) => { const on = await p.locator('#ring button.seg span.on').first().innerText(); if (on !== m) { await p.locator('#ring button.seg').first().click(); await p.waitForTimeout(150); } };
    const minGap = (ts, skip = () => false) => { let m = 99; for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) if (!skip(ts[i]) || !skip(ts[j])) m = Math.min(m, Math.hypot(ts[i].x - ts[j].x, ts[i].y - ts[j].y)); return m; };
    // an open spot of grass near (x, y), so a hold doesn't land on another player
    const free = async (x, y) => { const ts = (await S()).tokens, r = 2.4 * fullR;
      for (const [dx, dy] of [[3, 0], [0, 3], [0, -3], [4, 3], [4, -3], [6, 0], [-3, 0], [0, 6], [0, -6]])
        if (ts.every((t) => Math.hypot(t.x - x - dx, t.y - y - dy) > r)) return pt(x + dx, y + dy);
      return pt(x + 3, y); };
    const fullR = await p.evaluate(() => Math.max(1.25, 10 / (window.__pb.view.s)));   // marker radius in metres at full field

    // 1. every formation in every variant and both modes: right player count, a ball, nobody overlapping (lineout line excepted)
    const COUNT = { 15: 15, 10: 10, 7: 7 };
    for (const v of [15, 10, 7]) {
      await p.evaluate((v) => window.__pb.setVariant(v), v);
      for (const mode of ['Attack', 'Defence']) {
        for (const [menu, sub, at] of [['Scrum', null, [50, 30]], ['Lineout', 'first', [60, 4]], ['Penalty', null, [60, 35]], ['Kick-off', null, [60, 35]], ['22 drop-out', null, [40, 35]], ['Open play', 'first', [55, 25]]]) {
          await reset(); await hold(await pt(...at)); await setMode(mode); await ring(menu);
          if (sub) { await p.locator('#ring button:not(.hub):not(.opp)').first().click(); await p.waitForTimeout(400); }
          const s = await S(), ours = s.tokens.filter((t) => t.team === 0);
          const line = menu === 'Lineout' ? (t) => Math.abs(t.x - ours.find((u) => u.n === (v === 7 ? 1 : 1)).x) < 0.5 : () => false;
          const gap = minGap(ours, line);
          check(`${screen} · ${v}s ${mode} ${menu}: ${COUNT[v]} players, ball, spread`, ours.length === COUNT[v] && s.ball && gap > fullR * 2, `gap ${gap.toFixed(1)} m`);
        }
      }
    }
    await p.evaluate(() => window.__pb.setVariant(15));

    // 2. drawing: free-hand line, run off a player, undo
    await reset(); await hold(await pt(55, 25)); await setMode('Attack'); await ring('Open play'); await p.locator('#ring button:not(.hub)').first().click(); await p.waitForTimeout(400);
    await drag(await pt(30, 60), 60, -20);
    const t12 = await tok(12); await drag(await pt(t12.x, t12.y), 50, 20);
    let s = await S(); check(`${screen} · draw free-hand + run`, s.strokes === 2, `${s.strokes} strokes`);
    await p.locator('#undo').click(); s = await S(); check(`${screen} · undo removes last line`, s.strokes === 1);
    await drag(await pt(t12.x, t12.y), 50, 20);

    // 3. Tackle here: phase play, no ring, lines cleared, ball at back of ruck, next pod lined up; second phase uses the next pod
    const two = await tok(2); await tap(await pt(two.x, two.y)); await hold(await free(two.x, two.y)); await ring('Tackle here'); await p.waitForTimeout(400);
    s = await S();
    check(`${screen} · Tackle here: no ring pops up`, (await p.locator('#menu.open').count()) === 0);
    check(`${screen} · Tackle here: lines cleared`, s.strokes === 0);
    check(`${screen} · Tackle here: ball at the ruck`, s.ball && Math.hypot(s.ball.pos[0] - s.ruck.tx, s.ball.pos[1] - s.ruck.ty) < 3);
    check(`${screen} · Tackle here: phase 1, next pod named`, s.ruck.n === 1 && s.ruck.next && s.ruck.next.length > 0, JSON.stringify(s.ruck.next));
    const nextN = s.ruck.next[0], nt = await tok(nextN); await tap(await pt(nt.x, nt.y)); await hold(await free(nt.x, nt.y)); await ring('Tackle here');
    s = await S(); check(`${screen} · phase 2 follows on`, s.ruck.n === 2 && !s.ruck.next.includes(nextN), JSON.stringify(s.ruck.next));
    await hold(await pt(s.ruck.tx, s.ruck.ty)); check(`${screen} · hold the ruck opens the ring`, (await p.locator('#menu.open').count()) === 1); await p.locator('#menu .dim').click({ position: { x: 5, y: 5 } });
    await p.locator('#undo').click(); s = await S(); check(`${screen} · undo goes back a phase`, s.ruck && s.ruck.n === 1);

    // 4. Kick here (opposition on): everyone moves including the kicker, ball lands, dashed path, 15 holds back
    await reset(); await hold(await pt(45, 30));
    if (!(await p.locator('#ring button.opp:not(.seg)').innerText()).endsWith(' on')) await p.locator('#ring button.opp:not(.seg)').click();
    await setMode('Attack'); await ring('Open play'); await p.locator('#ring button:not(.hub)').first().click(); await p.waitForTimeout(400);
    const before = (await S()).tokens; const ten = before.find((t) => t.team === 0 && t.n === 10);
    await tap(await pt(ten.x, ten.y)); await hold(await pt(90, 35)); await ring('Kick here'); await p.waitForTimeout(400);
    s = await S(); const unmoved = before.filter((b) => { const a = s.tokens.find((t) => t.team === b.team && t.n === b.n); return a.x === b.x && a.y === b.y; });
    check(`${screen} · Kick here: every player reacts`, unmoved.length === 0, unmoved.map((t) => t.team + ':' + t.n).join(' '));
    check(`${screen} · Kick here: ball lands, kick path kept`, s.ball && Math.abs(s.ball.pos[0] - 90) < 1 && s.ball.from);
    const fb = s.tokens.find((t) => t.team === 0 && t.n === 15), chaseLine = s.tokens.find((t) => t.team === 0 && t.n === 12);
    check(`${screen} · Kick here: 15 holds back behind the chase`, fb.x < chaseLine.x - 5);
    await hold(await pt(45, 30)); await p.locator('#ring button.opp:not(.seg)').click(); await p.locator('#menu .dim').click({ position: { x: 5, y: 5 } });

    // 5. ball: pick up and drop on a player, undo, clear (two stages), save and reload
    await reset(); await hold(await pt(60, 35)); await ring('Penalty');
    s = await S(); check(`${screen} · penalty: ball with the 9`, s.ball && s.ball.tk === 9);
    const n10 = await tok(10); const bxy = await pt(...s.ball.pos), d10 = await pt(n10.x, n10.y);
    await p.mouse.move(...bxy); await p.mouse.down(); await p.waitForTimeout(550); await p.mouse.move(...d10, { steps: 8 }); await p.mouse.up();
    s = await S(); check(`${screen} · ball dropped on the 10`, s.ball.tk === 10);
    await p.locator('#undo').click(); s = await S(); check(`${screen} · undo gives the ball back to 9`, s.ball.tk === 9);
    await p.waitForTimeout(400); await p.reload(); s = await S(); check(`${screen} · board survives a reload`, s.tokens.length === 15 && s.ball && s.ball.tk === 9);
    await drag(await pt(30, 60), 40, 0); await p.locator('#clear').click(); s = await S(); check(`${screen} · clear 1 removes lines only`, s.strokes === 0 && s.tokens.length === 15);
    await p.locator('#clear').click(); s = await S(); check(`${screen} · clear 2 resets the board`, s.tokens.length === 0 && !s.ball);
    await p.locator('#undo').click(); s = await S(); check(`${screen} · undo brings the board back`, s.tokens.length === 15);

    // 6. iPhone-style finger holds: iOS reports a finger as 42, 63 or 84 px wide. Every size must open the menu, every time,
    //    even after a finger's pointerup goes missing. A touch right after a stylus stroke is still treated as a palm.
    const fingerHold = async (xy, w, id, { up = true, primary = true, type = 'touch', ms = 520 } = {}) => {
      await p.evaluate(([x, y, w, id, primary, type]) => { const el = document.getElementById('ink');
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: primary, clientX: x, clientY: y, width: w, height: w, button: 0, buttons: 1 })); }, [...xy, w, id, primary, type]);
      await p.waitForTimeout(ms);
      if (up) await p.evaluate(([x, y, w, id, primary, type]) => { document.getElementById('ink').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: primary, clientX: x, clientY: y, width: w, height: w, button: 0, buttons: 0 })); }, [...xy, w, id, primary, type]);
      await p.waitForTimeout(100); };
    const menuOpen = async () => (await p.locator('#menu.open').count()) === 1;
    const closeM = async () => { if (await menuOpen()) await p.locator('#menu .dim').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(100); };
    await reset(); await p.waitForTimeout(200);
    let id = 100, okAll = true; const sizes = [];
    for (const w of [42, 63, 84, 63, 84, 42]) { await fingerHold(await pt(50, 35), w, ++id); const o = await menuOpen(); okAll = okAll && o; sizes.push(w + (o ? '✓' : '✗')); await closeM(); }
    check(`${screen} · iPhone finger holds (42/63/84 px) open the menu every time`, okAll, sizes.join(' '));
    await fingerHold(await pt(40, 30), 63, ++id, { up: false, ms: 50 });   // this finger's pointerup is lost
    await fingerHold(await pt(60, 40), 63, ++id);
    check(`${screen} · hold still works after a lost finger lift`, await menuOpen()); await closeM();
    await fingerHold(await pt(30, 30), 0, ++id, { type: 'pen', ms: 30 });   // stylus stroke, then a palm lands
    await fingerHold(await pt(60, 40), 120, ++id);
    check(`${screen} · palm right after the stylus is still ignored`, !(await menuOpen())); await closeM();

    check(`${screen} · no script errors`, errors.length === 0, errors.join(' | '));
    await p.close();
  }

  // 6. offline: the service worker caches a fresh copy of the page
  const ctx = await browser.newContext(), sp = await ctx.newPage();
  await sp.goto(URL.replace('index.html', '')); await sp.waitForTimeout(1500); await sp.reload(); await sp.waitForTimeout(500);
  const sw = await sp.evaluate(async () => ({ ctl: !!navigator.serviceWorker.controller, keys: await caches.keys() }));
  check('service worker controls the page and keeps one cache', sw.ctl && sw.keys.length === 1, sw.keys.join(','));
  await ctx.close();

  await browser.close(); server.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
