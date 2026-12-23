/** @module Sharp canvases on high-density screens. */

/**
 * @param canvas - Canvas to resize.
 * @param width - CSS px.
 * @param height - CSS px.
 * @returns A context that draws in CSS px.
 */
export function sizeCanvas(
	canvas: HTMLCanvasElement,
	width: number,
	height: number
): CanvasRenderingContext2D {
	const ratio = window.devicePixelRatio || 1;
	const context = canvas.getContext('2d')!;
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	return context;
}
