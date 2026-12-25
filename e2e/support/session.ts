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

/** A screw right where the first strip's length would be written. */
export const DIMENSION_SCREW = { name: 'Screw 1', x: 27, y: 36 };

/** Short and long strips in both directions, in a corner and against the back and right edges. */
export const DIMENSION_STRIPS = sessionFile(
	{
		placed: [],
		planned: [
			piece(1, 3, 3, 48, 24),
			piece(2, 100, 100, 24, 48),
			piece(3, 15, 187, 220, 48),
			piece(4, 187, 0, 48, 180),
			// Its number sits where the back length of strip 2 goes.
			piece(5, 88, 133, 48, 48),
			// So small that its two lengths compete for room on a narrow map.
			piece(6, 40, 100, 24, 24)
		]
	},
	[DIMENSION_SCREW]
);

/** The number of strip 2 sits where the line beside strip 1 runs. */
export const CROSSED_DIMENSION = sessionFile({
	placed: [],
	planned: [piece(1, 60, 60, 48, 100), piece(2, 87, 82, 48, 24)]
});

function sessionFile(pieces: { placed: object[]; planned: object[] }, screws?: object[]): string {
	const points = AT.flatMap((y) => AT.map((x) => [x, y]));
	return JSON.stringify({
		settings: { BW: 235, BD: 235, geomSet: true, screws },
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
		nextId: 7,
		...pieces
	});
}
