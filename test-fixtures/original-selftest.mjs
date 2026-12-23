// Self-check for the maths and session logic in original-index.html (<script id="core"> and "session"). Run: node test-fixtures/original-selftest.mjs
import fs from 'fs';
import assert from 'assert/strict';

const html = fs.readFileSync(new URL('./original-index.html', import.meta.url), 'utf8');
const block = id => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const { Core, Session } = new Function(block('core') + block('session') + '; return { Core, Session };')();

// Step response: E(0)=1/2, E(-x)=1-E(x), E(inf)=1, derivative equals the beam-on-foundation Green's function.
const b = 0.03;
assert.ok(Math.abs(Core.E(0, b) - 0.5) < 1e-12);
assert.ok(Math.abs(Core.E(-20, b) + Core.E(20, b) - 1) < 1e-12);
assert.ok(Math.abs(Core.E(1e4, b) - 1) < 1e-9);
for (const x of [5, 40]) {
  const num = (Core.E(x + 1e-4, b) - Core.E(x - 1e-4, b)) / 2e-4, g = b / 2 * Math.exp(-b * x) * (Math.cos(b * x) + Math.sin(b * x));
  assert.ok(Math.abs(num - g) < 1e-6, `E' mismatch at ${x}`);
}
// A wide piece reaches about full height in its middle (beam-on-foundation response overshoots ~1-2% per edge);
// a narrow one does not (bridging).
const mid = Core.resp({ x0: 0, x1: 300, y0: 0, y1: 300 }, 150, 150, 30);
assert.ok(mid > 0.97 && mid < 1.08, `wide piece mid ${mid}`);
assert.ok(Math.abs(Core.resp({ x0: 0, x1: 3000, y0: 0, y1: 3000 }, 1500, 1500, 30) - 1) < 1e-9);
assert.ok(Core.resp({ x0: 140, x1: 160, y0: 140, y1: 160 }, 150, 150, 30) < 0.5);

// Synthetic bed: tilt + left-edge droop + one dip, probe noise 2 µm. True tape h=0.07, l=35.
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
const pts = []; for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) pts.push([10 + 255 * i / 11, 10 + 290 * j / 11]);
const surf = (x, y) => 0.0004 * x - 0.0003 * y - 0.2 * Math.exp(-(((x - 5) / 30) ** 2)) - 0.08 * Math.exp(-(((x - 150) ** 2 + (y - 200) ** 2) / 1600));
const truth = { h: 0.07, l: 35 };
const z0 = pts.map(([x, y]) => surf(x, y) + 0.002 * rnd());
const opts = { h: 0.05, l: 30, W: 48, BW: 315, BD: 310, maxLayers: 4, tilt: true, step: 10, maxPieces: 25, noise: 0.003, region: { x0: 10, x1: 265, y0: 10, y1: 300 } };

const t0 = Date.now();
const p1 = Core.plan(pts, z0, [], opts);
console.log(`plan: ${p1.pieces.length} pieces from ${p1.candidates} candidates in ${Date.now() - t0} ms; rms ${p1.before.rms.toFixed(4)} -> ${p1.after.rms.toFixed(4)} (predicted)`);
assert.ok(p1.pieces.length > 0 && p1.after.rms < 0.7 * p1.before.rms);
for (const p of p1.pieces) assert.ok(p.x0 >= 0 && p.y0 >= 0 && p.x1 <= 315 + 1e-9 && p.y1 <= 310 + 1e-9 && p.x1 > p.x0 && p.y1 > p.y0);
// Layer limit: no 10 mm cell covered by more than maxLayers pieces.
for (let cy = 5; cy < 310; cy += 10) for (let cx = 5; cx < 315; cx += 10) assert.ok(p1.pieces.filter(p => cx >= p.x0 && cx <= p.x1 && cy >= p.y0 && cy <= p.y1).length <= opts.maxLayers);

// Place them with the TRUE model, re-measure, fit: must recover h and l.
const z1 = z0.map((v, i) => v + p1.pieces.reduce((s, p) => s + truth.h * Core.resp(p, pts[i][0], pts[i][1], truth.l), 0) + 0.002 * rnd() + 0.01);
const fit = Core.fit([{ points: pts, dz: z1.map((v, i) => v - z0[i]), added: p1.pieces }]);
console.log(`fit: h=${fit.h.toFixed(4)} l=${fit.l} rms=${fit.rms.toFixed(4)}`);
assert.ok(Math.abs(fit.h - truth.h) < 0.01 && Math.abs(fit.l - truth.l) <= 7.5);

// Closed loop: re-plan from the new measurement with fitted parameters; actual result must keep improving.
const p2 = Core.plan(pts, z1, p1.pieces, { ...opts, h: fit.h, l: fit.l });
const z2 = z1.map((v, i) => v + p2.pieces.reduce((s, p) => s + truth.h * Core.resp(p, pts[i][0], pts[i][1], truth.l), 0));
const rms = z => Core.stats(Core.project(Core.basis(pts, true), z)).rms;
console.log(`actual rms: start ${rms(z0).toFixed(4)}, round 1 ${rms(z1).toFixed(4)}, round 2 ${rms(z2).toFixed(4)}`);
assert.ok(rms(z1) < 0.7 * rms(z0) && rms(z2) <= rms(z1) + 1e-4);

// Plane helper and tilt basis: a pure plane has zero residual with tilt allowed.
const zp = pts.map(([x, y]) => 0.1 + 0.001 * x - 0.002 * y);
assert.ok(Core.stats(Core.project(Core.basis(pts, true), zp)).rms < 1e-12);
assert.ok(Math.abs(Core.plane(pts, zp)(100, 50) - (0.1 + 0.1 - 0.1)) < 1e-9);
// ----- Session -----
const box = { x0: 10, x1: 225, y0: 10, y1: 225 }, logs = [], ses = Session(null, m => logs.push(m)), S = ses.state;
ses.set({ tilt: true });
const g = ses.gridPoints(box);
const bed = () => g.pts.map(([x, y]) => surf(x, y) + S.placed.reduce((s, p) => s + truth.h * Core.resp(p, x, y, truth.l), 0));
const placeFirst = () => { const id = S.planned[0].id; ses.place(id); return id; };
const has = s => logs.some(m => m.includes(s));

// place -> measure -> refit
ses.addGrid('grid', g, bed(), 0);
assert.ok(S.planned.length > 1 && !S.rounds.length && !S.params);
const id1 = placeFirst();
ses.addGrid('grid', g, bed(), 0);
assert.ok(S.rounds.length === 1 && !S.placed[0].pending && Math.abs(S.params.h - truth.h) < 0.01, 'fitted from the round');

// Grid and mesh share one path: a temperature change is rejected and logged.
for (const kind of ['grid', 'mesh']) {
  logs.length = 0; placeFirst(); const n = S.rounds.length;
  ses.addGrid(kind, g, bed(), S.grids.at(-1).temp + 60);
  assert.ok(S.rounds.length === n && has('Temperature differs') && S.placed.every(p => !p.pending), kind);
}

// Editing: invalid input changes nothing; a correction of a piece in a round is announced.
const x0 = S.placed[0].x0;
assert.throws(() => ses.edit(id1, 'x0', 1e4), /Right must exceed/);
assert.equal(S.placed[0].x0, x0);
logs.length = 0; ses.edit(id1, 'x0', x0 + 1); assert.ok(has('position corrected')); ses.edit(id1, 'x0', x0);

// Removing a piece drops the rounds (and line plot) that measured it; measured pieces cannot be removed.
ses.remove(id1); assert.ok(S.placed.some(p => p.id === id1));
ses.plan();
ses.lineStart(g.pts, bed(), S.planned[0].id);
assert.throws(() => ses.lineAdded(), /placed first/);
const id2 = placeFirst(), before = S.rounds.length;
ses.lineFinish(bed()); assert.equal(S.rounds.length, before + 1);
ses.remove(id2);
assert.ok(S.rounds.length === before && !S.line && S.rounds.every(r => !r.added.includes(id2)));

// One point per axis: no NaN.
ses.set({ nx: 1, ny: 1 });
const g1 = ses.gridPoints(box);
assert.ok(g1.pts.length === 4 && g1.pts.flat().every(Number.isFinite));
ses.set({ nx: 12, ny: 12 });

// Export/import round trip; junk is rejected and leaves the session alone.
const saved = ses.export(), other = Session(null);
other.import(saved);
assert.equal(other.export(), saved);
for (const junk of ['nope', 'null', '[]', '{}', '{"settings":{}}']) assert.throws(() => ses.import(junk), junk);
const broken = f => { const d = JSON.parse(saved); f(d); return JSON.stringify(d); };
for (const f of [d => d.grids[0].z.pop(), d => d.placed[0].x1 = null, d => d.settings.step = 0, d => d.settings.screws = [{ name: '<img>', x: 1, y: 1 }], d => d.rounds[0].kind = 'x'])
  assert.throws(() => ses.import(broken(f)), /Not a tape session/);
assert.equal(ses.export(), saved);
// Stale ids left by the old delete are cleaned on import.
other.import(broken(d => d.rounds.push({ ...d.rounds[0], added: [9999] })));
assert.equal(other.state.rounds.length, S.rounds.length);
// Screws saved as "name, X, Y" text are converted to the list; bad lines are dropped.
const migrate = new Function(html.match(/^function migrate[\s\S]*?^}/m)[0] + '; return migrate;')();
for (const settings of [{ screws: 'A, 1, 2\nbad\nB, x, 4' }, { screwText: 'A, 1, 2\n<b>, 3, 4' }])
  assert.deepEqual(migrate({ settings }).settings, { screws: [{ name: 'A', x: 1, y: 2 }], screwsSet: true });
console.log('tape self-test: OK');
