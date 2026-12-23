/**
 * @module Geometric value types shared by the whole domain. All lengths are millimetres.
 */

/** An `[x, y]` position. The coordinate frame depends on the context (see GLOSSARY.md). */
export type Point = readonly [x: number, y: number];

/** An axis-aligned rectangle: `x0` left, `x1` right, `y0` front, `y1` back. */
export interface Rect {
	x0: number;
	x1: number;
	y0: number;
	y1: number;
}

/** A rectangle of tape, one layer thick. */
export interface Strip extends Rect {
	/** Width it is cut to: the roll width or half of it. Absent in some older session files. */
	stripWidth?: number;
}

/** A strip with a session-wide identity. */
export interface Piece extends Strip {
	id: number;
	/** What the user calls the strip. Stacked layers of one plan share it. */
	number: number;
}

/** The two numbers that describe how tape raises the surface. */
export interface TapeModel {
	/** Effective height of one layer of tape. */
	height: number;
	/** Bridging length ℓ: how far the build plate spreads a step. */
	bridgingLength: number;
}
