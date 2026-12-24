/** The line scan the app once had, kept so that these simulations still run. */
import { roundToTenth } from '../../src/lib/domain/format.ts';
import type { Point, Rect } from '../../src/lib/domain/types.ts';

const SCAN_OVERHANG = 70;
const SCAN_SPACING = 5;

/** Points every 5 mm across the short direction of a strip, through its middle and past both sides. */
export function lineScanPoints(strip: Rect, reach: Rect): Point[] {
	const runsAlongX = strip.x1 - strip.x0 >= strip.y1 - strip.y0;
	const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
	const centreX = clamp((strip.x0 + strip.x1) / 2, reach.x0, reach.x1);
	const centreY = clamp((strip.y0 + strip.y1) / 2, reach.y0, reach.y1);
	const [from, to, low, high] = runsAlongX
		? [strip.y0, strip.y1, reach.y0, reach.y1]
		: [strip.x0, strip.x1, reach.x0, reach.x1];
	const points: Point[] = [];
	for (let along = from - SCAN_OVERHANG; along <= to + SCAN_OVERHANG; along += SCAN_SPACING) {
		if (along < low || along > high) continue;
		const [x, y] = runsAlongX ? [centreX, along] : [along, centreY];
		points.push([roundToTenth(x), roundToTenth(y)]);
	}
	return points;
}
