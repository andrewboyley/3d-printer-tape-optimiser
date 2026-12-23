/** @module Use cases on pieces of tape: place, remove, correct, plan. */
import {
	movePieceSide,
	placePiece,
	removePiece,
	unplaceAll,
	unplacePiece
} from '../domain/session/pieces.ts';
import { replan } from '../domain/session/fitting.ts';
import type { Rect } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { NotReadyError } from './errors.ts';
import { measurementBlocker, requireIdle } from './guards.ts';

/**
 * @param context - Dependencies.
 * @param id - Planned piece that has been stuck on.
 * @throws {@link NotReadyError} While busy.
 */
export function placeStrip(context: AppContext, id: number): void {
	requireIdle(context);
	context.store.replace(placePiece(context.store.state, id));
}

/**
 * @param context - Dependencies.
 * @param id - Not yet measured piece that has been peeled off.
 * @throws {@link NotReadyError} While busy.
 */
export function removeStrip(context: AppContext, id: number): void {
	requireIdle(context);
	context.store.apply(removePiece(context.store.state, id));
}

/**
 * @param context - Dependencies.
 * @param id - Not yet measured piece that was marked placed by mistake.
 * @throws {@link NotReadyError} While busy.
 */
export function unplaceStrip(context: AppContext, id: number): void {
	requireIdle(context);
	context.store.apply(unplacePiece(context.store.state, id));
}

/**
 * Takes back every unmeasured "placed" mark, saving once.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While busy.
 */
export function unplaceAllStrips(context: AppContext): void {
	requireIdle(context);
	context.store.apply(unplaceAll(context.store.state));
}

/**
 * @param context - Dependencies.
 * @param id - Placed piece.
 * @param side - Side to correct.
 * @param position - Where it really is, in bed mm.
 * @throws {@link ValidationError} If the piece would have no area.
 */
export function correctStripPosition(
	context: AppContext,
	id: number,
	side: keyof Rect,
	position: number
): void {
	context.store.apply(movePieceSide(context.store.state, id, side, position));
}

/**
 * Plans again from the latest measurement.
 *
 * @param context - Dependencies.
 * @throws {@link NotReadyError} While busy or before the bed has been measured.
 */
export function planTape(context: AppContext): void {
	requireIdle(context);
	const why = measurementBlocker(context.store.state);
	if (why) throw new NotReadyError(why[0].toUpperCase() + why.slice(1));
	context.store.replace(replan(context.store.state));
}
