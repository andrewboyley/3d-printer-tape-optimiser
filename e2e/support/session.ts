/** @module Session files with hand-picked strips, so that specs do not depend on the planner. */

const AT = [3, 117.5, 232];

const piece = (id: number, x0: number, y0: number, width: number, depth: number) => ({
	id,
	x0,
	x1: x0 + width,
	y0,
	y1: y0 + depth
});

/**
 * Strip 2 overlaps strip 1 where x is 100–140 and y is 80–108; the placed one lies under strip 1
 * where x is 40–60.
 */
export const OVERLAPPING = sessionFile({
	placed: [piece(1, 10, 60, 50, 48)],
	planned: [piece(2, 40, 60, 100, 48), piece(3, 100, 80, 48, 100), piece(4, 170, 20, 48, 100)]
});

/** The ruler guide to strip 2's left side runs straight through the middle of strip 1's number. */
export const CROSSED_GUIDE = sessionFile({
	placed: [],
	planned: [piece(1, 40, 60, 100, 48), piece(2, 180, 60, 48, 48)]
});

function sessionFile(pieces: { placed: object[]; planned: object[] }): string {
	const points = AT.flatMap((y) => AT.map((x) => [x, y]));
	return JSON.stringify({
		settings: { BW: 235, BD: 235, geomSet: true },
		grids: [
			{
				t: 0,
				pts: points,
				nx: 3,
				ny: 3,
				x0: 3,
				x1: 232,
				y0: 3,
				y1: 232,
				z: [0, 0.1, 0, 0, 0.2, 0, 0, 0.1, 0],
				temp: 0
			}
		],
		rounds: [],
		nextId: 5,
		...pieces
	});
}
