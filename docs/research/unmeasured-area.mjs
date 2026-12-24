/**
 * Runs unmeasured-area.ts through Vite, rewriting two lines of the planner in memory so that the
 * script can filter candidates and change what tape costs. No shipped file changes.
 */
import { runnerImport } from 'vite';

const swap = (code, from, to, times) => {
	const parts = code.split(from);
	if (parts.length - 1 !== times) throw new Error(`planner changed: ${from}`);
	return parts.join(to);
};

await runnerImport('./docs/research/unmeasured-area.ts', {
	plugins: [
		{
			name: 'planner-hooks',
			enforce: 'pre',
			transform(code, id) {
				if (!id.endsWith('/src/lib/domain/planner.ts')) return;
				code = swap(
					code,
					'buildStripCandidates(options).map(',
					'buildStripCandidates(options).filter((s) => globalThis.rule?.keep?.(s) ?? true).map(',
					1
				);
				code = swap(
					code,
					'this.price * area(strip)',
					'this.price * (globalThis.rule?.priced ?? area)(strip)',
					1
				);
				return swap(
					code,
					'this.price * area(current.candidate.strip)',
					'this.price * (globalThis.rule?.priced ?? area)(current.candidate.strip)',
					1
				);
			}
		}
	]
});
