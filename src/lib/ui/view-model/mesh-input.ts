/** @module What the mesh input shows about a pasted mesh. */
import type { SessionState } from '../../domain/session/state.ts';
import { roundToTenth } from '../../domain/format.ts';
import type { ParsedMesh } from '../../domain/mesh-text.ts';

/**
 * @param mesh - What was read.
 * @returns A line such as "Marlin bilinear grid, 5×5 points".
 */
export const detectedText = ({ format, profile, matrix }: ParsedMesh): string =>
	`${format}${profile ? ` "${profile}"` : ''}, ${matrix[0].length}×${matrix.length} points`;

/**
 * The area to start from when the text has no positions: that of the last mesh of the same size, so
 * that before and after meshes compare; else where the firmware probes; else the whole bed.
 *
 * @param mesh - What was read.
 * @param session - For earlier meshes and the bed.
 * @returns `[minX, minY, maxX, maxY]` in printer coordinates.
 */
export function areaOf(
	{ matrix, suggestedArea }: ParsedMesh,
	{ measurements, settings }: SessionState
): number[] {
	const { originX, originY, bedWidth, bedDepth } = settings;
	const last = measurements.at(-1);
	if (
		last?.source?.startsWith('mesh ') &&
		last.columns === matrix[0].length &&
		last.rows === matrix.length
	)
		return [last.x0 + originX, last.y0 + originY, last.x1 + originX, last.y1 + originY].map(
			roundToTenth
		);
	if (suggestedArea) return [...suggestedArea.meshMin, ...suggestedArea.meshMax];
	return [originX, originY, originX + bedWidth, originY + bedDepth];
}
