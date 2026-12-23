/**
 * The solvers that would have to run on the phone, timed in Node on the short list:
 * peak-to-peak MILP with HiGHS (WebAssembly) and YALPS (plain JavaScript).
 * `NPM_DIR=<folder with highs@1.16.1 and yalps@0.6.4 installed> node browser.mjs <highs|yalps> <file>`
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(`${process.env.NPM_DIR}/index.js`);
const [solver, file] = process.argv.slice(2);
const { t, B, c, cells } = JSON.parse(readFileSync(file, 'utf8'));
const S = 1000;
const LIMIT = 60;
const range = (v) => Math.max(...v) - Math.min(...v);
// Same weight of the charges against peak to peak as packages.py, taken at the bare bed.
const weight = range(t) / t.reduce((a, v) => a + v * v, 0) / 2;
const byCell = new Map();
cells.forEach((list, j) => list.forEach((k) => byCell.set(k, [...(byCell.get(k) ?? []), j])));
const x = new Array(c.length).fill(0);
const started = performance.now();
let status;

if (solver === 'highs') {
	const highs = await require('highs')();
	const term = (a, name) => `${a < 0 ? '-' : '+'} ${Math.abs(a).toFixed(9)} ${name}`;
	const sum = (values, factor) =>
		values.map((v, j) => (v ? term(v * factor, `x${j}`) : '')).join('\n ');
	const rows = t.flatMap((target, i) => {
		const expression = sum(
			B.map((column) => column[i]),
			S
		);
		return [
			`a${i}: ${expression} - top <= ${(-S * target).toFixed(9)}`,
			`b${i}: ${expression} - bottom >= ${(-S * target).toFixed(9)}`
		];
	});
	for (const [cell, list] of byCell)
		rows.push(`l${cell}: ${list.map((j) => `+ x${j}`).join('\n ')} <= 4`);
	rows.push(`count: ${c.map((_, j) => `+ x${j}`).join('\n ')} <= 25`);
	const model = [
		'Minimize',
		` obj: top - bottom ${sum(c, S * weight)}`,
		'Subject To',
		...rows,
		'Bounds',
		' top free',
		' bottom free',
		...c.map((_, j) => ` 0 <= x${j} <= 4`),
		'General',
		...c.map((_, j) => ` x${j}`),
		'End'
	].join('\n');
	const result = highs.solve(model, { time_limit: LIMIT, output_flag: false });
	status = result.Status;
	c.forEach((_, j) => (x[j] = Math.round(result.Columns[`x${j}`]?.Primal ?? 0)));
} else {
	const { solve } = require('yalps');
	// YALPS variables are non-negative, so the two free ones are shifted by K.
	const K = 1000;
	const constraints = { count: { max: 25 } };
	const variables = { top: { cost: 1 }, bottom: { cost: -1 } };
	c.forEach((cost, j) => {
		variables[`x${j}`] = { cost: S * weight * cost, count: 1 };
		for (const cell of cells[j]) {
			constraints[`l${cell}`] = { max: 4 };
			variables[`x${j}`][`l${cell}`] = 1;
		}
	});
	t.forEach((target, i) => {
		constraints[`a${i}`] = { max: -S * target - K };
		constraints[`b${i}`] = { min: -S * target - K };
		variables.top[`a${i}`] = -1;
		variables.bottom[`b${i}`] = -1;
		c.forEach((_, j) => {
			variables[`x${j}`][`a${i}`] = S * B[j][i];
			variables[`x${j}`][`b${i}`] = S * B[j][i];
		});
	});
	const result = solve(
		{
			direction: 'minimize',
			objective: 'cost',
			constraints,
			variables,
			integers: c.map((_, j) => `x${j}`)
		},
		{ timeout: LIMIT * 1000, maxIterations: 1e7 }
	);
	status = result.status;
	for (const [name, value] of result.variables)
		if (name.startsWith('x')) x[Number(name.slice(1))] = Math.round(value);
}

const seconds = (performance.now() - started) / 1000;
const residual = t.map((target, i) => target + x.reduce((a, n, j) => a + n * B[j][i], 0));
console.log(
	JSON.stringify({
		file: file.split('/').at(-1),
		solver,
		status,
		seconds,
		strips: x.reduce((a, b) => a + b, 0),
		pv: range(residual),
		rms: Math.sqrt(residual.reduce((a, v) => a + v * v, 0) / residual.length),
		maxLayers: Math.max(...[...byCell.values()].map((list) => list.reduce((a, j) => a + x[j], 0))),
		heapMB: process.memoryUsage().rss / 1e6
	})
);
