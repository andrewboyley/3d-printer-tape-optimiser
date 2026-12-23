/** @module Sharp canvases on high-density screens. */
import { devicePixelRatio } from 'svelte/reactivity/window';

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
	// Reactive, so that an effect paints again when only the screen's density changes.
	const ratio = devicePixelRatio.current || 1;
	const context = canvas.getContext('2d')!;
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	return context;
}
