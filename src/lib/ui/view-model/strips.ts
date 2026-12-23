/** @module Strips as the user sees them: stacked layers grouped, numbered, coloured and described. */
import { formatPosition } from '../../domain/format.ts';
import type { PlacedPiece, Round } from '../../domain/session/state.ts';
import type { Piece, Point, Rect } from '../../domain/types.ts';

const PALETTE = [
	'#1f77b4',
	'#d62728',
	'#9467bd',
	'#ff7f0e',
	'#17becf',
	'#8c564b',
	'#e377c2',
	'#2ca02c',
	'#bcbd22',
	'#7f7f7f'
];
/** Colour of everything already stuck on the bed. */
export const PLACED_COLOUR = '#4a7';
/** Narrower than the roll by more than this means the strip is cut lengthwise. */
const HALF_WIDTH_SLACK = 1;

/** Identical rectangles, which are one stack of layers. */
export interface StripGroup {
	/** Identifies the rectangle, so a selection survives placing it. */
	key: string;
	rect: Rect;
	items: (Piece | PlacedPiece)[];
	placed: boolean;
	/** `1`, `2`, … for planned strips, `✓3,4` for placed ones. */
	label: string;
	colour: string;
}

/** All strips, grouped. */
export interface StripGroups {
	/** In the order to stick them. */
	planned: StripGroup[];
	placed: StripGroup[];
	/** Planned then placed: the stepping order. */
	all: StripGroup[];
}

function stack(pieces: readonly Piece[]): Map<string, Piece[]> {
	const stacks = new Map<string, Piece[]>();
	for (const piece of pieces) {
		const key = [piece.x0, piece.x1, piece.y0, piece.y1].join();
		stacks.set(key, [...(stacks.get(key) ?? []), piece]);
	}
	return stacks;
}

/**
 * @param placed - Pieces on the bed.
 * @param planned - Pieces still to stick.
 * @returns Both lists grouped, labelled and coloured.
 */
export function groupStrips(
	placed: readonly PlacedPiece[],
	planned: readonly Piece[]
): StripGroups {
	const plannedGroups = [...stack(planned)].map(([key, items], i) => ({
		key,
		items,
		rect: items[0],
		placed: false,
		label: String(i + 1),
		colour: PALETTE[i % PALETTE.length]
	}));
	const placedGroups = [...stack(placed)].map(([key, items]) => ({
		key,
		items,
		rect: items[0],
		placed: true,
		label: '✓' + items.map((piece) => piece.id).join(','),
		colour: PLACED_COLOUR
	}));
	return {
		planned: plannedGroups,
		placed: placedGroups,
		all: [...plannedGroups, ...placedGroups]
	};
}

/**
 * @param groups - Strips.
 * @returns Whether any layer of a placed group has not been measured yet.
 */
export const isPending = ({ items }: StripGroup): boolean =>
	items.some((piece) => 'pending' in piece && piece.pending);

/**
 * @param placed - Pieces on the bed, in the order they were placed.
 * @param selected - The selected strip, if any.
 * @param rounds - Fit rounds; a piece in one (a line scan included) has been measured.
 * @returns The ids that "Undo" takes back: the selected placed strip, else the strip placed last.
 * Measured pieces are never among them.
 */
export function undoIds(
	placed: readonly PlacedPiece[],
	rounds: readonly Round[],
	selected?: StripGroup
): number[] {
	const last = placed.at(-1);
	const rect = selected?.placed ? selected.rect : last;
	if (!rect) return [];
	const same = (piece: PlacedPiece) =>
		piece.x0 === rect.x0 && piece.x1 === rect.x1 && piece.y0 === rect.y0 && piece.y1 === rect.y1;
	const measured = new Set(rounds.flatMap((round) => round.addedIds));
	return placed
		.filter((piece) => piece.pending && !measured.has(piece.id) && same(piece))
		.map((piece) => piece.id);
}

/**
 * The z-order of the real bed, shared by drawing and hit testing: placed strips at the bottom, then
 * planned strips in plan order, each later one stuck on top of the earlier ones.
 *
 * @param groups - All strips.
 * @returns Bottom first.
 */
export const stackingOrder = ({ placed, planned }: StripGroups): StripGroup[] => [
	...placed,
	...planned
];

/**
 * @param groups - All strips.
 * @param point - A bed position.
 * @returns The topmost strip there.
 */
export const stripAt = (groups: StripGroups, [x, y]: Point): StripGroup | undefined =>
	stackingOrder(groups).findLast(
		({ rect }) => x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1
	);

/**
 * @param groups - In stepping order.
 * @param selected - Currently selected key.
 * @param direction - Forwards or backwards.
 * @returns The key to select next, wrapping around; `null` without strips.
 */
export function steppedKey(
	groups: readonly StripGroup[],
	selected: string | null,
	direction: 1 | -1
): string | null {
	if (!groups.length) return null;
	const current = groups.findIndex((group) => group.key === selected);
	const next =
		current < 0
			? direction > 0
				? 0
				: groups.length - 1
			: (current + direction + groups.length) % groups.length;
	return groups[next].key;
}

/**
 * @param groups - All strips.
 * @param selected - The selected one, if any.
 * @returns The text between the stepping arrows.
 */
export function stepperText(groups: StripGroups, selected: StripGroup | undefined): string {
	const toPlace = groups.planned.length;
	if (selected)
		return selected.placed ? `Placed ${selected.label}` : `Strip ${selected.label} of ${toPlace}`;
	return toPlace ? `${toPlace} strip(s) to place` : `${groups.all.length} placed`;
}

/**
 * @param group - A planned strip.
 * @returns The caption of its "Mark placed" button.
 */
export const placeButtonText = ({ items }: StripGroup): string =>
	items.length > 1 ? `Mark all ${items.length} placed` : 'Mark placed';

/** Size and direction of a strip. */
export interface StripShape {
	length: number;
	width: number;
	direction: 'left ↔ right' | 'front ↔ back';
	halfWidth: boolean;
}

/**
 * @param rect - The strip.
 * @param rollWidth - Full tape width.
 * @returns How it is cut and laid.
 */
export function stripShape({ x0, x1, y0, y1 }: Rect, rollWidth: number): StripShape {
	const [across, deep] = [x1 - x0, y1 - y0];
	const width = Math.min(across, deep);
	return {
		length: Math.round(Math.max(across, deep)),
		width: Math.round(width),
		direction: across >= deep ? 'left ↔ right' : 'front ↔ back',
		halfWidth: width < rollWidth - HALF_WIDTH_SLACK
	};
}

/** The contents of a place card. */
export interface StripDescription {
	size: string;
	/** Left side from the LEFT edge. */
	left: string;
	/** Front side from the FRONT edge. */
	front: string;
	notes: string[];
}

const overlaps = (a: Rect, b: Rect): boolean =>
	a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * @param group - A strip.
 * @param groups - All strips.
 * @returns What it sticks on top of, and what goes on top of it later.
 */
export function stackingNotes(group: StripGroup, groups: StripGroups): string[] {
	const order = stackingOrder(groups);
	const at = order.findIndex((other) => other.key === group.key);
	const overlapping = (others: StripGroup[]) =>
		others
			.filter((other) => other.key !== group.key && overlaps(group.rect, other.rect))
			.map((other) => other.label);
	const under = overlapping(order.slice(0, at));
	const over = overlapping(order.slice(at + 1));
	return [
		...(under.length ? [`sticks on top of ${under.join(', ')}`] : []),
		...(over.length ? [`${over.join(', ')} ${over.length > 1 ? 'go' : 'goes'} on top later`] : [])
	];
}

/**
 * @param group - Strip to describe.
 * @param groups - All strips, to report what overlaps it.
 * @param rollWidth - Full tape width.
 * @returns What the user needs to cut and stick it.
 */
export function describeStrip(
	group: StripGroup,
	groups: StripGroups,
	rollWidth: number
): StripDescription {
	const shape = stripShape(group.rect, rollWidth);
	const notes = [
		shape.halfWidth && 'half width: cut the roll lengthwise',
		group.items.length > 1 && `${group.items.length} layers stacked exactly on top of each other`,
		...stackingNotes(group, groups)
	];
	return {
		size: `${shape.length} × ${shape.width} mm, runs ${shape.direction}`,
		left: formatPosition(group.rect.x0),
		front: formatPosition(group.rect.y0),
		notes: notes.filter((note) => note !== false)
	};
}
