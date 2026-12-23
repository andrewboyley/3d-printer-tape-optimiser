/**
 * @module The three coordinate frames. Bed mm are measured from the plate's left and front edges,
 * nozzle positions are printer coordinates, and the probe sits at a fixed offset from the nozzle.
 */
import { OutOfReachError } from './errors.ts';
import { formatPosition, roundToTenth } from './format.ts';
import type { Point, Rect } from './types.ts';

/** Where the plate sits in printer coordinates and where the probe sits relative to the nozzle. */
export interface BedGeometry {
	bedWidth: number;
	bedDepth: number;
	/** Printer X of the plate's left edge. */
	originX: number;
	/** Printer Y of the plate's front edge. */
	originY: number;
	probeOffsetX: number;
	probeOffsetY: number;
}

/** Axis travel limits in printer coordinates, `[x, y, z]`. */
export interface TravelLimits {
	min: readonly number[];
	max: readonly number[];
}

const BED_MARGIN = 3;
const TRAVEL_MARGIN = 0.5;
const ASSUMED_Z_TRAVEL = 200;
/** Bed position the nozzle is sent to for the ruler check of the plate edges. */
export const EDGE_CHECK_POINT: Point = [60, 60];

/**
 * @param geometry - Bed size and position.
 * @returns Limits to assume while the printer has not reported its own.
 */
export const assumedTravelLimits = (geometry: BedGeometry): TravelLimits => ({
	min: [geometry.originX, geometry.originY, 0],
	max: [
		geometry.bedWidth + geometry.originX,
		geometry.bedDepth + geometry.originY,
		ASSUMED_Z_TRAVEL
	]
});

/**
 * @param geometry - Bed size, position and probe offset.
 * @param limits - Printer travel limits.
 * @returns The box, in bed mm, the probe can reach, kept 3 mm inside the bed edges.
 */
export function probeReach(geometry: BedGeometry, limits: TravelLimits): Rect {
	const { originX, originY, probeOffsetX, probeOffsetY } = geometry;
	const { min, max } = limits;
	return {
		x0: Math.max(BED_MARGIN, min[0] + TRAVEL_MARGIN + probeOffsetX - originX),
		x1: Math.min(geometry.bedWidth - BED_MARGIN, max[0] - TRAVEL_MARGIN + probeOffsetX - originX),
		y0: Math.max(BED_MARGIN, min[1] + TRAVEL_MARGIN + probeOffsetY - originY),
		y1: Math.min(geometry.bedDepth - BED_MARGIN, max[1] - TRAVEL_MARGIN + probeOffsetY - originY)
	};
}

/**
 * @param geometry - Bed position and probe offset.
 * @param limits - Printer travel limits.
 * @param bedPoint - Where the probe should touch, in bed mm.
 * @returns The nozzle position that puts the probe over `bedPoint`.
 * @throws {@link OutOfReachError} If that position is outside the travel limits.
 */
export function nozzlePositionFor(
	geometry: BedGeometry,
	limits: TravelLimits,
	[x, y]: Point
): Point {
	const nozzleX = x + geometry.originX - geometry.probeOffsetX;
	const nozzleY = y + geometry.originY - geometry.probeOffsetY;
	const { min, max } = limits;
	if (nozzleX < min[0] || nozzleX > max[0] || nozzleY < min[1] || nozzleY > max[1])
		throw new OutOfReachError(
			`Point (${formatPosition(x)}, ${formatPosition(y)}) is outside the printer's reach`
		);
	return [nozzleX, nozzleY];
}

/**
 * @param geometry - Bed position.
 * @param printerPoint - A position in printer coordinates.
 * @returns The same position in bed mm.
 */
export const toBedPoint = (geometry: BedGeometry, [x, y]: Point): Point => [
	roundToTenth(x - geometry.originX),
	roundToTenth(y - geometry.originY)
];

/** Which Klipper section a screw position comes from. */
export type ScrewSection = 'screws_tilt_adjust' | 'bed_screws';

/**
 * `[screws_tilt_adjust]` lists nozzle positions that put the probe over each screw, `[bed_screws]`
 * lists nozzle positions over the screw itself.
 *
 * @param geometry - Bed position and probe offset.
 * @param section - Source of the position.
 * @param position - Position as written in the printer config.
 * @returns The screw position in bed mm.
 */
export function screwBedPosition(
	geometry: BedGeometry,
	section: ScrewSection,
	[x, y]: Point
): Point {
	const probed = section === 'screws_tilt_adjust';
	return toBedPoint(geometry, [
		x + (probed ? geometry.probeOffsetX : 0),
		y + (probed ? geometry.probeOffsetY : 0)
	]);
}

/**
 * @param limits - Printer travel limits.
 * @returns Bed size and edge positions to start from before the user has measured them.
 */
export function geometryFromLimits({
	min,
	max
}: TravelLimits): Pick<BedGeometry, 'bedWidth' | 'bedDepth' | 'originX' | 'originY'> {
	return {
		bedWidth: Math.round(max[0] - min[0]),
		bedDepth: Math.round(max[1] - min[1]),
		originX: Math.round(min[0] * 2) / 2,
		originY: Math.round(min[1] * 2) / 2
	};
}

/**
 * Corrects the edge positions from a ruler measurement taken with the nozzle at
 * {@link EDGE_CHECK_POINT}.
 *
 * @param geometry - Current bed position.
 * @param fromLeft - Measured distance from the left edge to the nozzle.
 * @param fromFront - Measured distance from the front edge to the nozzle.
 * @returns The corrected edge positions.
 */
export function correctedOrigin(
	geometry: BedGeometry,
	fromLeft: number,
	fromFront: number
): Pick<BedGeometry, 'originX' | 'originY'> {
	return {
		originX: roundToTenth(EDGE_CHECK_POINT[0] + geometry.originX - fromLeft),
		originY: roundToTenth(EDGE_CHECK_POINT[1] + geometry.originY - fromFront)
	};
}
