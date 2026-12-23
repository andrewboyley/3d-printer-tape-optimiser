/** @module Paints the calibration line plot. */
import { formatHeight, formatPosition } from '../../domain/format.ts';
import type { LinePlot } from '../view-model/line-plot.ts';

/** Height of the plot in CSS px. */
export const LINE_PLOT_HEIGHT = 190;
const SIDE = 20;
const HEADER = 46;

/**
 * @param context - Canvas `width` × {@link LINE_PLOT_HEIGHT}.
 * @param width - CSS px.
 * @param plot - Data.
 */
export function drawLine(context: CanvasRenderingContext2D, width: number, plot: LinePlot): void {
	const { positions, predicted, measured, low, high } = plot;
	const [first, last] = [positions[0], positions.at(-1)!];
	const x = (value: number) => SIDE + ((value - first) / (last - first)) * (width - 2 * SIDE);
	const y = (value: number) =>
		LINE_PLOT_HEIGHT - SIDE - ((value - low) / (high - low)) * (LINE_PLOT_HEIGHT - SIDE - HEADER);
	context.strokeStyle = '#c00';
	context.beginPath();
	positions.forEach((position, i) => {
		if (i) context.lineTo(x(position), y(predicted[i]));
		else context.moveTo(x(position), y(predicted[i]));
	});
	context.stroke();
	context.fillStyle = '#00c';
	positions.forEach((position, i) => context.fillRect(x(position) - 2, y(measured[i]) - 2, 4, 4));
	context.fillStyle = '#000';
	context.font = '11px system-ui,sans-serif';
	context.fillText(`Line scan across piece (${plot.axis} in bed mm)`, 5, 12);
	context.fillText(
		`Blue = measured rise, red = fitted model (h=${formatHeight(plot.height)} mm, ℓ=${plot.bridgingLength} mm)`,
		5,
		26
	);
	context.fillText(`Range ${formatHeight(low)}..${formatHeight(high)} mm`, 5, 40);
	context.fillText(formatPosition(first), 10, LINE_PLOT_HEIGHT - 4);
	context.fillText(formatPosition(last), width - 40, LINE_PLOT_HEIGHT - 4);
}
