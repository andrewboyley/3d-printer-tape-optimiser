/** @module Transitions on the pieces of tape. */
import { ValidationError } from '../errors.ts';
import type { Piece, Rect } from '../types.ts';
import { preserveStaleRounds, refit } from './fitting.ts';
import type { PlacedPiece, SessionState, Transition } from './state.ts';

/**
 * @param state - Session.
 * @param id - A planned piece; other ids are ignored.
 * @returns The session with the piece placed and not yet measured.
 */
export function placePiece(state: SessionState, id: number): SessionState {
	const piece = state.planned.find((planned) => planned.id === id);
	if (!piece) return state;
	return {
		...state,
		rounds: state.rounds.map((round) =>
			round.addedIds.includes(id) ? { ...round, retired: true } : round
		),
		planned: state.planned.filter((planned) => planned !== piece),
		placed: [...state.placed, { ...piece, pending: true }]
	};
}

/**
 * Removes a piece that has not been measured yet; measured pieces stay.
 *
 * @param state - Session.
 * @param id - A placed piece.
 * @returns The session without the piece and without anything that was measured on top of it.
 */
export function removePiece(state: SessionState, id: number): Transition {
	if (!state.placed.some((piece) => piece.id === id && piece.pending))
		return { state, notices: [] };
	return preserveStaleRounds({
		...state,
		placed: state.placed.filter((piece) => piece.id !== id)
	});
}

/**
 * @param a - A rectangle.
 * @param b - Another one.
 * @returns Whether they share some area; touching sides do not count.
 */
export const overlaps = (a: Rect, b: Rect): boolean =>
	a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * @param state - Session; its placed pieces are in the order they were placed.
 * @param id - A placed piece.
 * @returns The pieces stuck over it, which have to come off first.
 */
export function piecesOnTop({ placed }: SessionState, id: number): PlacedPiece[] {
	const at = placed.findIndex((piece) => piece.id === id);
	return at < 0 ? [] : placed.slice(at + 1).filter((other) => overlaps(placed[at], other));
}

/**
 * Takes back a "placed" mark: the piece returns to its place in the plan, which is in id order.
 *
 * @param state - Session.
 * @param id - A placed piece that has not been measured yet; others are ignored.
 * @returns The session with the piece planned again.
 * @throws {@link ValidationError} If other tape is stuck over it.
 */
export function unplacePiece(state: SessionState, id: number): Transition {
	const piece = state.placed.find((placed) => placed.id === id && placed.pending);
	if (!piece) return { state, notices: [] };
	const [onTop] = piecesOnTop(state, id);
	if (onTop) throw new ValidationError(`Peel off ✓${onTop.number} first: it is on top`);
	const removed = removePiece(state, id);
	const strip: Piece & { pending?: boolean } = { ...piece };
	delete strip.pending;
	const planned = [...removed.state.planned, strip].sort((a, b) => a.id - b.id);
	return { ...removed, state: { ...removed.state, planned } };
}

/**
 * @param state - Session.
 * @returns The placed pieces no measurement has included, nor any piece on top of them, whose marks
 * can be taken back. A round holds a still pending piece only when an older version probed a single
 * line across it.
 */
export function unmarkablePieces(state: SessionState): PlacedPiece[] {
	const measured = new Set(state.rounds.flatMap((round) => round.addedIds));
	const free = ({ id, pending }: PlacedPiece) => pending && !measured.has(id);
	return state.placed.filter((piece) => free(piece) && piecesOnTop(state, piece.id).every(free));
}

/**
 * @param state - Session.
 * @returns The session with every unmeasured "placed" mark taken back.
 */
export function unplaceAll(state: SessionState): Transition {
	return unmarkablePieces(state).reduceRight<Transition>(
		({ state: next, notices }, { id }) => {
			const undone = unplacePiece(next, id);
			return { state: undone.state, notices: [...notices, ...undone.notices] };
		},
		{ state, notices: [] }
	);
}

/**
 * Corrects the record of where a piece has been all along, so earlier rounds are refitted with it.
 *
 * @param state - Session.
 * @param id - A placed piece; other ids are ignored.
 * @param side - Which side to change.
 * @param position - New position of that side in bed mm.
 * @returns The corrected session.
 * @throws {@link ValidationError} If the piece would have no area.
 */
export function movePieceSide(
	state: SessionState,
	id: number,
	side: keyof Rect,
	position: number
): Transition {
	const piece = state.placed.find((placed) => placed.id === id);
	if (!piece) return { state, notices: [] };
	const moved = { ...piece, [side]: position };
	if (!(moved.x1 > moved.x0 && moved.y1 > moved.y0))
		throw new ValidationError('Right must exceed left and back must exceed front');
	const next = { ...state, placed: state.placed.map((p) => (p === piece ? moved : p)) };
	const affected = state.rounds.filter((round) => round.addedIds.includes(id)).length;
	if (!affected) return { state: next, notices: [] };
	const refitted = refit(next);
	return {
		state: refitted.state,
		notices: [
			`✓${piece.number} position corrected: refitting ${affected} earlier round(s) with the new position`,
			...refitted.notices
		]
	};
}
