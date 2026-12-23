/** @module Use case: take a bed mesh from pasted text or a file, with or without a printer. */
import { MeshFileError } from '../domain/errors.ts';
import { parseMeshText } from '../domain/mesh-text.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { requireIdle } from './guards.ts';
import { recordMesh } from './record-mesh.ts';

/** What the text may not say itself. */
export interface MeshTextOptions {
	/** Printer coordinates of the first point, used if the text has no positions. */
	meshMin?: Point;
	/** Printer coordinates of the last point, used if the text has no positions. */
	meshMax?: Point;
	/** Required for a plain grid of numbers. */
	frontRowFirst?: boolean;
	/** Where the text came from, such as a file name. */
	source?: string;
}

/**
 * @param context - Dependencies.
 * @param text - A mesh as any supported firmware prints or saves it.
 * @param options - Area, row order and source.
 * @throws {@link NotReadyError} While busy.
 * @throws {@link MeshFileError} If there is no readable mesh, or its area or row order is unknown;
 * nothing changes.
 * @throws {@link MeasurementError} For a mesh smaller than 3×3.
 */
export function importMeshText(
	context: AppContext,
	text: string,
	options: MeshTextOptions = {}
): void {
	requireIdle(context);
	const mesh = parseMeshText(text);
	const meshMin = mesh.meshMin ?? options.meshMin;
	const meshMax = mesh.meshMax ?? options.meshMax;
	if (!meshMin || !meshMax || !(meshMax[0] > meshMin[0] && meshMax[1] > meshMin[1]))
		throw new MeshFileError(
			'Enter where the mesh points are: each maximum must be above its minimum'
		);
	if (mesh.rowOrderUnknown && options.frontRowFirst === undefined)
		throw new MeshFileError('Choose whether the first row is the front or the back of the bed');
	const { printer } = context;
	const name = mesh.profile ?? mesh.format;
	recordMesh(context, {
		profile: name,
		meshMin,
		meshMax,
		matrix:
			mesh.rowOrderUnknown && !options.frontRowFirst ? [...mesh.matrix].reverse() : mesh.matrix,
		bedTemperature: printer.connectionState === 'connected' ? printer.status().bedTarget || 0 : 0,
		source: `mesh ${name}${options.source ? ` (file ${options.source})` : ''}`
	});
}
