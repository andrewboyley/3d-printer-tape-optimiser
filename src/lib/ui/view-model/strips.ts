/** @module Strips as the user sees them: stacked layers grouped, numbered, coloured and described. */
import { formatPosition } from '../../domain/format.ts';
import { rectKey } from '../../domain/session/numbering.ts';
import { overlaps, piecesOnTop, unmarkablePieces } from '../../domain/session/pieces.ts';
import type { PlacedPiece, SessionState } from '../../domain/session/state.ts';
import type { Piece, Point, Rect } from '../../domain/types.ts';
import type { Box } from './map-geometry.ts';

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
/** How much of a strip's colour covers the bed under it. */
const PLACED_FILL = 0.3;
const PLANNED_FILL = 0.45;
const NEXT_FILL = 0.75;
/** What is left of the other strips while one is selected. */
const FADED = 0.3;

/** Identical rectangles, which are one stack of layers. */
export interface StripGroup {
	/** Identifies the rectangle and whether it is stuck on. */
	key: string;
	rect: Rect;
	items: (Piece | PlacedPiece)[];
	placed: boolean;
	/** The strip's number, `✓` once placed; `✓1,5` where a later plan added a layer. */
	label: string;
	colour: string;
}

/** All strips, grouped. */
export interface StripGroups {
	/** In the order to stick them. */
	planned: StripGroup[];
	/** In the order they were stuck: bottom first. */
	placed: StripGroup[];
	/** Planned, then placed by number: the stepping and listing order. */
	all: StripGroup[];
}

function stack<T extends Piece>(pieces: readonly T[]): Map<string, T[]> {
	const stacks = new Map<string, T[]>();
	for (const piece of pieces) {
		const key = rectKey(piece);
		stacks.set(key, [...(stacks.get(key) ?? []), piece]);
	}
	return stacks;
}

const numbersOf = (pieces: readonly Piece[]): number[] =>
	[...new Set(pieces.map((piece) => piece.number))].sort((a, b) => a - b);

/** @returns How many strips the pieces make: layers of one share its number. */
export const stripCount = (pieces: readonly { number: number }[]): number =>
	new Set(pieces.map((piece) => piece.number)).size;

/** @returns `3`, or `1,5` for layers from different plans. */
export const numberText = (pieces: readonly Piece[]): string => numbersOf(pieces).join(',');

/**
 * @param group - A placed strip.
 * @param piece - One of its layers.
 * @returns `✓3`, saying which layer where several share that number.
 */
export function pieceName({ items }: StripGroup, piece: Piece): string {
	const layers = items.filter((item) => item.number === piece.number);
	const layer = layers.length > 1 ? `, layer ${layers.indexOf(piece) + 1}` : '';
	return `✓${piece.number}${layer}`;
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
	const plannedGroups = [...stack(planned)].map(([key, items]) => ({
		key,
		items,
		rect: items[0],
		placed: false,
		label: numberText(items),
		colour: PALETTE[(numbersOf(items)[0] - 1) % PALETTE.length]
	}));
	const placedGroups = [...stack(placed)].map(([key, items]) => ({
		key: '✓' + key,
		items,
		rect: items[0],
		placed: true,
		label: '✓' + numberText(items),
		colour: PLACED_COLOUR
	}));
	const listed = placedGroups.toSorted((a, b) => numbersOf(a.items)[0] - numbersOf(b.items)[0]);
	return {
		planned: plannedGroups,
		placed: placedGroups,
		all: [...plannedGroups, ...listed]
	};
}

/**
 * @param groups - Strips.
 * @returns Whether any layer of a placed group has not been measured yet.
 */
export const isPending = ({ items }: StripGroup): boolean =>
	items.some((piece) => 'pending' in piece && piece.pending);

/**
 * @param state - Session; its placed pieces are in the order they were placed.
 * @param selected - The selected strip, if any.
 * @returns The ids that "Undo" takes back: those of the selected placed strip, else of the strip
 * placed last. Measured pieces and those under another strip are never among them.
 */
export function undoIds(state: SessionState, selected?: StripGroup): number[] {
	const { placed } = state;
	const last = placed.at(-1);
	const rect = selected?.placed ? selected.rect : last;
	if (!rect) return [];
	const stuck = unmarkablePieces(state).filter((piece) => rectKey(piece) === rectKey(rect));
	// One strip at a time: the newest of those stacked here.
	const number = selected?.placed ? Math.max(...stuck.map((piece) => piece.number)) : last!.number;
	const ids = stuck.filter((piece) => piece.number === number).map((piece) => piece.id);
	return ids.filter((id) => piecesOnTop(state, id).every((piece) => ids.includes(piece.id)));
}

/**
 * @param state - Session.
 * @param group - A placed strip.
 * @returns Its unmeasured layers with nothing on top, which can be peeled off now.
 */
export const peelable = (state: SessionState, { items }: StripGroup): Piece[] =>
	items.filter(
		(piece) => 'pending' in piece && piece.pending && !piecesOnTop(state, piece.id).length
	);

/** How a strip is drawn, on the flat map and in 3D alike. */
export interface StripLook {
	/** The number, and how many layers are stacked. */
	text: string;
	/** Opacity of the colour over the rectangle. */
	fill: number;
	/** Opacity of its edge and number. */
	opacity: number;
	dashed: boolean;
	/** A heavy black edge: the next strip to stick on, or the one pointed at. */
	marked: boolean;
	selected: boolean;
	pointed: boolean;
}

/**
 * Placed strips have dashed edges and the next one a heavy edge, so colour is not all that tells them
 * apart.
 *
 * @param group - A strip.
 * @param state - The selected and highlighted keys, and the strip to mark as next.
 * @returns How to draw it.
 */
export function stripLook(
	{ key, items, label, placed }: StripGroup,
	{
		selected,
		hovered,
		next
	}: { selected: string | null; hovered: string | null; next: string | null }
): StripLook {
	const chosen = key === selected;
	const pointed = key === hovered;
	const faded = !!selected && !chosen;
	const fill = key === next ? NEXT_FILL : placed ? PLACED_FILL : PLANNED_FILL;
	return {
		text: items.length > 1 ? `${label} ×${items.length}` : label,
		fill: fill * (faded ? FADED : 1),
		opacity: faded && !pointed ? FADED : 1,
		dashed: placed,
		marked: pointed || key === next,
		selected: chosen,
		pointed
	};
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
 * @param order - Strips bottom first.
 * @param selected - The selected key, if any.
 * @param hovered - The highlighted key, if any.
 * @returns The order their numbers are painted in: the selected and then the highlighted one last.
 */
export function paintOrder<T extends { key: string }>(
	order: readonly T[],
	selected: string | null,
	hovered: string | null
): T[] {
	const rank = ({ key }: T) => (key === hovered ? 2 : key === selected ? 1 : 0);
	return order.toSorted((a, b) => rank(a) - rank(b));
}

/**
 * @param groups - All strips.
 * @param badges - The strips' painted numbers in paint order, in canvas px.
 * @param at - Pointer position in canvas px.
 * @param point - The same position on the bed.
 * @returns The strip whose number is there, the one painted on top first; else the topmost strip.
 */
export function stripUnder(
	groups: StripGroups,
	badges: readonly (Box & { key: string })[],
	[x, y]: Point,
	point: Point
): StripGroup | undefined {
	const badge = badges.findLast(
		({ left, top, width, height }) =>
			x >= left && x <= left + width && y >= top && y <= top + height
	);
	return badge ? groups.all.find((group) => group.key === badge.key) : stripAt(groups, point);
}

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
 * @param group - A strip.
 * @param toPlace - How many strips are still to be stuck on.
 * @returns Its name in the stepper and the tooltip.
 */
export const stripTitle = ({ placed, label }: StripGroup, toPlace: number): string =>
	placed ? `Placed ${label}` : `Strip ${label} · ${toPlace} left to place`;

/**
 * @param groups - All strips.
 * @param selected - The selected one, if any.
 * @returns The text between the stepping arrows.
 */
export function stepperText(groups: StripGroups, selected: StripGroup | undefined): string {
	const toPlace = groups.planned.length;
	if (selected) return stripTitle(selected, toPlace);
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
	notes: Note[];
}

/** A remark about a strip: text, and the other strips it names in the middle of it. */
export interface Note {
	before: string;
	strips: StripGroup[];
	after: string;
}

/**
 * @param group - A strip.
 * @param groups - All strips.
 * @returns What it sticks on top of, and what goes on top of it later.
 */
export function stackingNotes(group: StripGroup, groups: StripGroups): Note[] {
	const order = stackingOrder(groups);
	const at = order.findIndex((other) => other.key === group.key);
	const overlapping = (others: StripGroup[]) =>
		others.filter((other) => other.key !== group.key && overlaps(group.rect, other.rect));
	const under = overlapping(order.slice(0, at));
	const over = overlapping(order.slice(at + 1));
	const on = over.filter((other) => other.placed);
	const later = over.filter((other) => !other.placed);
	return [
		...(under.length ? [{ before: 'sticks on top of ', strips: under, after: '' }] : []),
		...(on.length ? [{ before: 'under ', strips: on, after: '' }] : []),
		...(later.length
			? [{ before: '', strips: later, after: ` ${later.length > 1 ? 'go' : 'goes'} on top later` }]
			: [])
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
	const remarks = [
		shape.halfWidth && 'half width: cut the roll lengthwise',
		group.items.length > 1 && `${group.items.length} layers stacked exactly on top of each other`
	];
	const notes = remarks
		.filter((text) => text !== false)
		.map((before): Note => ({ before, strips: [], after: '' }));
	return {
		size: `${shape.length} × ${shape.width} mm, runs ${shape.direction}`,
		left: formatPosition(group.rect.x0),
		front: formatPosition(group.rect.y0),
		notes: [...notes, ...stackingNotes(group, groups)]
	};
}
