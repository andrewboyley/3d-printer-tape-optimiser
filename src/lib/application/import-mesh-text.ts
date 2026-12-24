/** @module Use cases: take a bed mesh from pasted text or a file, with or without a printer. */
import { MeshFileError } from '../domain/errors.ts';
import { isExampleMesh } from '../domain/example-mesh.ts';
import { roundToTenth } from '../domain/format.ts';
import { parseMeshText, type ParsedMesh } from '../domain/mesh-text.ts';
import type { SessionState } from '../domain/session/state.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { requireIdle } from './guards.ts';
import {
	recordMesh,
	requireNewMesh,
	suggestedBedTemperature,
	temperatureBlocker
} from './record-mesh.ts';

/** Printer coordinates of the first and last points of a mesh. */
export interface MeshArea {
	meshMin: Point;
	meshMax: Point;
}

/** What was read from a text, and what it does not say. */
export interface MeshPreview {
	mesh: ParsedMesh;
	/** Such as "Marlin bilinear grid, 5×5 points". */
	detected: string;
	/** Where to start from, only when the text has no positions. */
	defaultArea?: MeshArea;
	/** Where the temperature starts from, if an earlier measurement tells. */
	defaultBedTemperature?: number;
	/** What has to be answered before importing. */
	missing: ('area' | 'rowOrder' | 'bedTemperature')[];
}

/** What the text may not say itself. */
export interface MeshAnswers {
	/** Used if the text has no positions. */
	meshMin?: Point;
	/** Used if the text has no positions. */
	meshMax?: Point;
	/** Required for a plain grid of numbers. */
	frontRowFirst?: boolean;
	/** How hot the bed was while probing, 0 for cold; not asked of the example. */
	bedTemperature?: number;
	/** Where the text came from, such as a file name. */
	source?: string;
}

/**
 * @param context - Dependencies, for earlier meshes and the bed.
 * @param text - A mesh as any supported firmware prints or saves it.
 * @returns The mesh, what it was recognised as and what is missing. Nothing changes.
 * @throws {@link MeshFileError} If there is no readable mesh in the text.
 */
export function previewMesh({ store }: AppContext, text: string): MeshPreview {
	const mesh = parseMeshText(text);
	const { format, profile, matrix } = mesh;
	const missing: MeshPreview['missing'] = [];
	if (!mesh.meshMin) missing.push('area');
	if (mesh.rowOrderUnknown) missing.push('rowOrder');
	if (!isExampleMesh(matrix.flat())) missing.push('bedTemperature');
	return {
		mesh,
		detected: `${format}${profile ? ` "${profile}"` : ''}, ${matrix[0].length}×${matrix.length} points`,
		defaultArea: mesh.meshMin ? undefined : defaultArea(mesh, store.state),
		defaultBedTemperature: suggestedBedTemperature(store.state),
		missing
	};
}

/**
 * The area to start from when the text has no positions: that of the last mesh of the same size, so
 * that before and after meshes compare; else where the firmware probes; else the whole bed.
 */
function defaultArea(
	{ matrix, suggestedArea }: ParsedMesh,
	{ measurements, settings }: SessionState
): MeshArea {
	const { originX, originY, bedWidth, bedDepth } = settings;
	const last = measurements.at(-1);
	// Only meshes have a source: grids probed by this app are recorded without one.
	if (
		last?.source &&
		!isExampleMesh(last.heights) &&
		last.columns === matrix[0].length &&
		last.rows === matrix.length
	)
		return {
			meshMin: [roundToTenth(last.x0 + originX), roundToTenth(last.y0 + originY)],
			meshMax: [roundToTenth(last.x1 + originX), roundToTenth(last.y1 + originY)]
		};
	return (
		suggestedArea ?? {
			meshMin: [originX, originY],
			meshMax: [originX + bedWidth, originY + bedDepth]
		}
	);
}

/**
 * @param preview - What was read.
 * @param answers - What the user has said so far.
 * @returns Why importing cannot be offered yet, or `''`. A wrong area is only refused by
 * {@link importMesh}, which says what is wrong with it.
 */
export function missingAnswers({ missing }: MeshPreview, answers: MeshAnswers): string {
	if (missing.includes('rowOrder') && answers.frontRowFirst === undefined)
		return 'say which row is the front';
	return missing.includes('bedTemperature') ? temperatureBlocker(answers.bedTemperature) : '';
}

/**
 * @param context - Dependencies.
 * @param preview - From {@link previewMesh}.
 * @param answers - Area, row order, bed temperature and source.
 * @throws {@link NotReadyError} While busy.
 * @throws {@link MeshFileError} If the area, row order or temperature is unknown; nothing changes.
 * @throws {@link MeasurementError} For a mesh smaller than 3×3.
 */
export function importMesh(
	context: AppContext,
	preview: MeshPreview,
	answers: MeshAnswers = {}
): void {
	requireIdle(context);
	const { mesh } = preview;
	const meshMin = mesh.meshMin ?? answers.meshMin;
	const meshMax = mesh.meshMax ?? answers.meshMax;
	if (!meshMin || !meshMax || !isArea(meshMin, meshMax))
		throw new MeshFileError(
			'Enter where the mesh points are: each maximum must be above its minimum'
		);
	if (preview.missing.includes('rowOrder') && answers.frontRowFirst === undefined)
		throw new MeshFileError('Choose whether the first row is the front or the back of the bed');
	const unanswered = missingAnswers(preview, answers);
	if (unanswered) throw new MeshFileError(unanswered[0].toUpperCase() + unanswered.slice(1));
	const name = mesh.profile ?? mesh.format;
	const reading = {
		profile: name,
		meshMin,
		meshMax,
		matrix:
			mesh.rowOrderUnknown && !answers.frontRowFirst ? [...mesh.matrix].reverse() : mesh.matrix,
		bedTemperature: preview.missing.includes('bedTemperature') ? answers.bedTemperature! : 0,
		source: `mesh ${name}${answers.source ? ` (file ${answers.source})` : ''}`
	};
	requireNewMesh(context, reading, 'the text holds');
	recordMesh(context, reading);
}

const isArea = (min: Point, max: Point): boolean =>
	[...min, ...max].every(Number.isFinite) && max[0] > min[0] && max[1] > min[1];
