/** Writes the problem matrices for the Python scripts: `node .../run.ts export <outDir>`. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CASES, loadCase, OPTIONS, Problem } from './problem.ts';

const [out] = process.argv.slice(3);
mkdirSync(out, { recursive: true });

function dump(name: string, caseName: string, step: number, widthOnly: boolean) {
	const data = loadCase(caseName);
	const p = new Problem(data.grid, data.heights, { ...OPTIONS, step });
	const keep = p.strips.map((s, j) => j).filter((j) => !widthOnly || p.strips[j].stripWidth === 48);
	writeFileSync(
		`${out}/${name}.json`,
		JSON.stringify({
			case: caseName,
			h: p.h,
			target: [...p.target],
			xs: p.xs.map((a) => [...a]),
			ys: p.ys.map((a) => [...a]),
			xi: keep.map((j) => p.xi[j]),
			yi: keep.map((j) => p.yi[j]),
			cost: keep.map((j) => p.cost[j]),
			cells: keep.map((j) => p.cells[j]),
			strips: keep.map((j) => p.strips[j])
		})
	);
}

for (const name of CASES) dump(`full-${name}`, name, 10, false);
// Coarse dictionaries that an exact solver has a chance with.
for (const name of CASES.filter((c) => c.endsWith('-1'))) {
	dump(`coarse60-${name}`, name, 60, true);
	dump(`coarse40-${name}`, name, 40, true);
	dump(`coarse20-${name}`, name, 20, true);
}
