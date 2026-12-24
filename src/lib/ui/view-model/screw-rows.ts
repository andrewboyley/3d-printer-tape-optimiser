/** @module The screw editor's rows: typed text, which becomes screws once every row is usable. */
import { isNumberText, screwNameError, type Screw } from '../../domain/screws.ts';
import { screwPlan, type SessionState } from '../../domain/session/state.ts';
import type { Point, Rect } from '../../domain/types.ts';

/** A screw as typed. */
export interface ScrewRow {
	name: string;
	x: string;
	y: string;
	probed?: boolean;
}

const EDGE_OF_REACH = 5;

/**
 * @returns The row of the screw to leave alone, or -1 while none is chosen or the typed rows no
 * longer line up with the saved screws it was chosen from.
 */
export function referenceRow(session: SessionState, rows: readonly ScrewRow[]): number {
	const index = screwPlan(session)?.findIndex((screw) => screw.reference) ?? -1;
	return rows[index]?.name.trim() === session.settings.screws[index]?.name.trim() ? index : -1;
}

/** @returns Editable rows for saved screws. */
export const toRows = (screws: readonly Screw[]): ScrewRow[] =>
	screws.map(({ name, x, y, probed }) => ({ name, x: String(x), y: String(y), probed }));

/** @returns The screws, or `null` while a name or number is unusable. */
export function toScrews(rows: readonly ScrewRow[]): Screw[] | null {
	const usable = (row: ScrewRow) =>
		!screwNameError(row.name) && isNumberText(row.x) && isNumberText(row.y);
	if (!rows.every(usable)) return null;
	return rows.map(({ name, x, y, probed }) => ({
		name: name.trim(),
		x: Number(x),
		y: Number(y),
		...(probed && { probed })
	}));
}

/** @returns Where a row's marker goes on the map, or `null` without numbers. */
export const markerPoint = ({ x, y }: ScrewRow): Point | null =>
	isNumberText(x) && isNumberText(y) ? [Number(x), Number(y)] : null;

/**
 * @param rows - Current rows.
 * @param x - Initial X text.
 * @param y - Initial Y text.
 * @returns The rows with one more, under an unused name.
 */
export function withNewRow(rows: readonly ScrewRow[], x = '', y = ''): ScrewRow[] {
	let n = rows.length + 1;
	while (rows.some((row) => row.name === `Screw ${n}`)) n++;
	return [...rows, { name: `Screw ${n}`, x, y }];
}

/**
 * @param row - A row.
 * @param reach - What the probe can reach.
 * @returns Whether a position read from Klipper may be short of the real screw.
 */
export function needsRulerCheck(row: ScrewRow, reach: Rect): boolean {
	const point = markerPoint(row);
	if (!row.probed || !point) return false;
	const [x, y] = point;
	return (
		x <= reach.x0 + EDGE_OF_REACH ||
		x >= reach.x1 - EDGE_OF_REACH ||
		y <= reach.y0 + EDGE_OF_REACH ||
		y >= reach.y1 - EDGE_OF_REACH
	);
}
