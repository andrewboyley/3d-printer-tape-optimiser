// Offline UI test of original-index.html. Run: python3 -m http.server 8768 --bind 127.0.0.1 -d test-fixtures & node test-fixtures/original-e2e.mjs
import fs from 'fs';
import assert from 'assert/strict';
import { createRequire } from 'module';
const { chromium } = createRequire('/home/andrew/.npm/_npx/9833c18b2d85bc59/node_modules/')('playwright-core');
const shots = '/home/andrew/Projects/.worktrees/ender-tape-ux-shots';
fs.mkdirSync(shots, { recursive: true });
const URL_ = 'http://127.0.0.1:8768/original-index.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
const outside = [], errors = [], sockets = [], dialogs = [];
async function open(width, height, dpr = 1) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, acceptDownloads: true });
  await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname !== '127.0.0.1') { outside.push(r.request().url()); return r.abort(); } r.continue(); });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));
  page.on('websocket', w => sockets.push(w.url()));
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await page.goto(URL_);
  return page;
}
const page = await open(1440, 900);
const $ = s => page.locator(s);
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tapeSession')));
const names = async () => (await saved()).settings.screws.map(q => q.name);
const cell = (i, f) => $(`#screwTable input[data-i="${i}"][data-f=${f}]`);
const ok = m => console.log('ok', m);

// disconnected: disabled with reasons
for (const id of ['bHome', 'bPark', 'bGrid', 'bMesh', 'bPlan', 'bLineBefore', 'bLineAfter', 'bEdgeGo', 'bScrewsKlipper', 'bConnect']) assert.ok(await $('#' + id).isDisabled(), id);
assert.ok(await $('#bEstop').isEnabled());
assert.match(await $('[data-why="bGrid bMesh"]').textContent(), /not connected/);
assert.match(await $('[data-why=bPlan]').textContent(), /measure the bed first/);
assert.equal(await $('#connText').textContent(), 'disconnected');
assert.equal(await $('#steps li.current').textContent(), '1 Measure');
assert.equal(await $('#steps li.locked').count(), 4);
await page.screenshot({ path: shots + '/1440-empty.png' });
ok('disabled reasons');

// screws
await $('#cardBed > summary').click();
for (const [x, y] of [[30, 30], [205, 30], [205, 205]]) {
  await $('#bScrewAdd').click();
  const i = await $('#screwTable tbody tr').count() - 1;
  await cell(i, 'x').fill(String(x)); await cell(i, 'y').fill(String(y));
}
assert.deepEqual(await names(), ['Screw 1', 'Screw 2', 'Screw 3']);
await cell(0, 'name').fill('front left'); await cell(1, 'name').fill('front right'); await cell(2, 'name').fill('back right');
await cell(1, 'x').fill('abc');
assert.ok((await cell(1, 'x').getAttribute('class')).includes('bad'));
assert.match(await $('#screwTable tbody').textContent(), /X: not a number/);
assert.equal((await saved()).settings.screws[1].x, 205);
await cell(1, 'x').fill('999'); assert.match(await $('#screwTable tbody').textContent(), /off the bed/);
await cell(1, 'x').fill('205'); assert.equal(await $('#screwTable .bad').count(), 0);
await $('#screwTable button[data-i="2"][data-op=up]').click();
assert.deepEqual(await names(), ['front left', 'back right', 'front right']);
await $('#screwTable input[name=ref][data-i="2"]').click();
assert.deepEqual(await names(), ['front right', 'front left', 'back right']);
await $('#screwTable button[data-i="2"][data-op=del]').click();
assert.deepEqual(await names(), ['front right', 'front left']);
ok('add/edit/reorder/delete/ref');

// map click + drag
const at = async (x, y) => {
  await $('#bed').scrollIntoViewIfNeeded();
  return page.evaluate(([x, y]) => { const b = document.getElementById('bed').getBoundingClientRect(), [px, py] = toPx(x, y); return [b.left + px, b.top + py]; }, [x, y]);
};
await $('#bScrewMap').click();
assert.equal(await $('#bScrewMap').getAttribute('aria-pressed'), 'true');
await page.mouse.click(...await at(30, 200));
assert.equal((await saved()).settings.screws.length, 3);
let s3 = (await saved()).settings.screws[2];
assert.ok(Math.abs(s3.x - 30) <= 1 && Math.abs(s3.y - 200) <= 1, JSON.stringify(s3));
await page.keyboard.press('Escape');
assert.equal(await $('#bScrewMap').getAttribute('aria-pressed'), 'false');
await page.mouse.move(...await at(30, 200)); await page.mouse.down(); await page.mouse.move(...await at(100, 150), { steps: 5 }); await page.mouse.up();
s3 = (await saved()).settings.screws[2];
assert.ok(Math.abs(s3.x - 100) <= 1 && Math.abs(s3.y - 150) <= 1, JSON.stringify(s3));
assert.equal(+await cell(2, 'x').inputValue(), s3.x);
assert.match(await $('#readout').textContent(), /X 100 {2}Y 150/);
ok('map add + drag + readout');

// thread
await $('#thread').selectOption('0.7'); assert.equal((await saved()).settings.pitch, 0.7);
assert.ok(await $('#pitchLabel').isHidden());
await $('#thread').selectOption('custom'); await $('#s_pitch').fill('0.6'); await $('#s_pitch').press('Tab');
await $('#cwDir').selectOption('0');
await $('#host').fill('');
let st = (await saved()).settings;
assert.ok(st.pitch === 0.6 && st.cwRaises === false);
await page.reload();
assert.equal(await $('#thread').inputValue(), 'custom'); assert.equal(await $('#s_pitch').inputValue(), '0.6');
assert.equal(await $('#cwDir').inputValue(), '0');
assert.equal(await $('#screwTable tbody tr').count(), 3); assert.equal(await cell(0, 'name').inputValue(), 'front right');
assert.match(await $('#sumBed').textContent(), /3 screw\(s\)/);
ok('thread + reload');

// synthetic measurement through the session API
const inject = () => page.evaluate(() => {
  const g = session.gridPoints(reach());
  const surf = (x, y) => -0.2 * Math.exp(-(((x - 5) / 40) ** 2)) - 0.1 * Math.exp(-(((x - 150) ** 2 + (y - 160) ** 2) / 1600)) + 0.0002 * x;
  session.addGrid('grid', g, g.pts.map(([x, y]) => surf(x, y) + S.placed.reduce((s, p) => s + 0.07 * Core.resp(p, x, y, 35), 0)), 0); save(); render();
});
await inject();
assert.equal(await $('#steps li.current').textContent(), '3 Calibrate');
assert.ok(await $('#bPlan').isEnabled());
assert.match(await $('[data-why="bLineBefore bLineAfter"]').textContent(), /not connected/);
await page.screenshot({ path: shots + '/1440-planned.png' });
await page.mouse.move(...await at(120, 120));
assert.match(await $('#readout').textContent(), /height [+-]?\d/);
// strips on the map: hover shows a tooltip, click selects, arrows step, "Placed" moves on
// a later strip's centre that no earlier (higher-drawn) strip covers
const [c2, lab2] = await page.evaluate(() => { for (const g of pieceGroups().planned.slice(1)) { const p = g.p, x = (p.x0 + p.x1) / 2, y = (p.y0 + p.y1) / 2; if (groupAt(x, y).key === g.key) return [[x, y], g.label]; } });
await page.mouse.move(...await at(...c2));
assert.ok(!(await $('#tip').isHidden())); assert.match(await $('#tip').innerText(), new RegExp(`^Strip ${lab2} of \\d+`));
await page.mouse.click(...await at(...c2));
assert.match(await $('#stepTxt').textContent(), new RegExp(`^Strip ${lab2} of`));
for (let i = +lab2; i > 2; i--) await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft'); assert.match(await $('#stepTxt').textContent(), /^Strip 1 of/);
const nPlan = await page.evaluate(() => pieceGroups().planned.length);
await $('#bSelPlaced').click(); assert.match(await $('#stepTxt').textContent(), new RegExp(`^Strip 1 of ${nPlan - 1}`));
await page.keyboard.press('Escape'); assert.match(await $('#stepTxt').textContent(), /to place/);
await page.mouse.move(2, 2); assert.ok(await $('#tip').isHidden());
ok('strip hover/select/step');
await inject();
assert.equal(await $('#fitInfo table tr').count(), 2);
await page.evaluate(() => { const g = S.grids.at(-1), pts = g.pts.slice(0, 12).map((p, i) => [100, 10 + i * 15]); session.lineStart(pts, pts.map(() => 0), S.planned[0].id); session.place(S.planned[0].id); session.lineFinish(pts.map(p => 0.07 * Core.resp(S.placed.at(-1), p[0], p[1], 35))); save(); render(); });
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: shots + '/1440-placed.png' });
await $('#cardBed > summary').click();
await $('#steps button[data-step="2"]').click();
await $('#step2 details.sub > summary').click();
await page.waitForTimeout(700);
await page.screenshot({ path: shots + '/1440-step2.png' });
await page.evaluate(() => window.scrollTo(0, 0));
await $('#cardBed > summary').click();
await page.screenshot({ path: shots + '/1440-settings.png' });
await $('#cardBed').screenshot({ path: shots + '/card-bed.png' });
ok('plan/place/verify');

// export / reset / import
await $('summary:has-text("Session")').click();
const [dl] = await Promise.all([page.waitForEvent('download'), $('#bExport').click()]);
const file = '/tmp/opencode/tape-export.json'; await dl.saveAs(file);
const before = await saved();
await $('#bReset').click();
assert.match(dialogs.at(-1), /3 screw\(s\)/);
assert.equal((await saved()).grids.length, 0);
assert.equal(await $('#screwTable input').count(), 0);
await $('#fImport').setInputFiles(file);
await page.waitForFunction(() => S.grids.length > 0);
assert.deepEqual(await saved(), before);
assert.equal(await $('#screwTable tbody tr').count(), 3);
ok('export/reset/import');

// old text-format settings migrate (localStorage and imported file)
const oldFmt = { settings: { screwText: 'FL, 30, 31\nFR, 200, 31\nbad line\nBR, 200, 200', BW: 235 }, grids: [], placed: [], planned: [], rounds: [] };
await page.evaluate(d => localStorage.setItem('tapeSession', JSON.stringify(d)), oldFmt);
await page.reload();
assert.equal(await $('#screwTable tbody tr').count(), 3); assert.equal(await cell(2, 'name').inputValue(), 'BR');
await page.evaluate(() => localStorage.setItem('tapeSession', JSON.stringify({ settings: { screws: 'A, 1, 2\nB, 3, 4', probeX: -40 }, grids: [], placed: [], planned: [], rounds: [] })));
await page.reload();
assert.equal(await $('#screwTable tbody tr').count(), 2);
fs.writeFileSync('/tmp/opencode/tape-old.json', JSON.stringify(oldFmt));
await $('summary:has-text("Session")').click();
await $('#fImport').setInputFiles('/tmp/opencode/tape-old.json');
await page.waitForFunction(() => S.settings.screws.length === 3);
ok('migration');

// badge + connected states, with status faked in page memory (no socket)
await page.evaluate(() => { session.set({ screws: [{ name: 'edge', x: 4, y: 100, probed: true }, { name: 'mid', x: 100, y: 100, probed: true }] }); render(); });
assert.equal(await $('#screwTable .badge').count(), 1);
const fake = (homed, job) => page.evaluate(([homed, job]) => { ws = { readyState: 1 }; status = { webhooks: { state: 'ready' }, toolhead: { homed_axes: homed, position: [0, 0, 10, 0] }, print_stats: { state: job }, heater_bed: { temperature: 60, target: 60 } }; render(); }, [homed, job]);
await fake('', 'standby');
assert.ok(await $('#bHome').isEnabled()); assert.ok(await $('#bGrid').isDisabled());
assert.match(await $('[data-why="bGrid bMesh"]').textContent(), /not homed/);
await fake('xyz', 'standby'); assert.ok(await $('#bGrid').isEnabled());
await fake('xyz', 'printing');
assert.ok(await $('#bHome').isDisabled()); assert.match(await $('#connText').textContent(), /printing · homed xyz · bed 60/);
assert.match(await $('[data-why="bGrid bMesh"]').textContent(), /print is active/);
await fake('xyz', 'standby'); await inject();
assert.ok(await $('#bLineBefore').isEnabled()); assert.ok(await $('#bLineAfter').isDisabled());
assert.match(await $('[data-why="bLineBefore bLineAfter"]').textContent(), /measure 'before' first/);
ok('connected states + badge');

// Read from Klipper (parsed config faked), busy state, log opens on error
await page.evaluate(() => { cfg = { screws_tilt_adjust: { screw1: [3, 3], screw1_name: 'a <x>', screw2: [100, 100], screw_thread: 'CCW-M4' } }; screwsFromKlipper(true); });
assert.equal(await $('#screwTable tbody tr').count(), 2); assert.equal(await $('#screwTable .badge').count(), 1);
assert.equal(await $('#thread').inputValue(), '0.7'); assert.equal(await $('#cwDir').inputValue(), '0');
await page.evaluate(() => { busy = true; render(); });
for (const id of ['bEdgeApply', 'bScrewsKlipper', 'bGrid', 'bReset', 'bImport', 'bPlan']) assert.ok(await $('#' + id).isDisabled(), id);
assert.ok(await $('#bEstop').isEnabled());
await page.evaluate(() => { busy = false; $('logBox').open = false; log('ERROR: x'); render(); });
assert.ok(await page.evaluate(() => $('logBox').open));
ok('klipper read + busy + log');

// mesh import with a faked Moonraker reply (no socket)
await page.evaluate(() => { ws = { readyState: 1, send: t => { const { id } = JSON.parse(t); setTimeout(() => { pending.get(id).res({ status: { bed_mesh: { profile_name: "t", mesh_min: [10, 10], mesh_max: [200, 200], probed_matrix: [[0, 0.1, 0], [0, 0.2, 0], [0, 0.1, 0]] } } }); pending.delete(id); }); } }; status = { webhooks: { state: "ready" }, print_stats: { state: "standby" } }; render(); });
const n = await page.evaluate(() => S.grids.length);
await $("#bMesh").click();
await page.waitForFunction(n => S.grids.length === n + 1, n);
assert.equal(await page.evaluate(() => S.grids.at(-1).pts.length), 9);
ok("mesh import");

// info tooltip and narrow layout
for (const [w, h, dpr, name] of [[800, 1000, 1, '800'], [800, 1000, 2, '800-hidpi']]) {
  const p = await open(w, h, dpr);
  await p.evaluate(() => { localStorage.clear(); });
  await p.reload();
  await p.locator('#fImport').setInputFiles(file);
  await p.waitForFunction(() => S.grids.length > 0);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: `${shots}/${name}.png` });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'horizontal overflow');
  if (dpr === 2) assert.equal(await p.evaluate(() => bed.width === Math.round(parseFloat(bed.style.width) * 2)), true);
  else {
    await p.locator('#cardBed > summary').click();
    await p.locator('#cardBed').screenshot({ path: shots + '/800-card-bed.png' });
    await p.screenshot({ path: shots + '/800-full.png', fullPage: true });
    await p.locator('header details.i > summary').click();
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: shots + '/800-help.png' });
  }
}
assert.deepEqual(outside, []); assert.deepEqual(sockets, []); assert.deepEqual(errors, []);
console.log('ALL OK; no outside requests, no websockets, no page errors');
await browser.close();
