/** @module Just enough SVG drawing for the figures: themes, text, bed maps and line charts. */
import { heatColour, interpolate } from '../../src/lib/ui/view-model/height-map.ts';
import type { Grid } from '../../src/lib/domain/sampling.ts';
import type { Rect } from '../../src/lib/domain/types.ts';

export const THEMES = {
	light: { background: '#f3f3f1', ink: '#1d1f21', muted: '#555b61', grid: '#cdd0d4' },
	dark: { background: '#161b22', ink: '#f0f3f6', muted: '#9da7b3', grid: '#3a424c' }
};
export type Theme = typeof THEMES.light;

export const BLUE = '#1f77b4';
export const ORANGE = '#ff7f0e';
export const GREEN = '#2ca02c';
export const RED = '#d62728';
export const PURPLE = '#9467bd';

const n = (value: number) => Number(value.toFixed(1));

export const text = (
	x: number,
	y: number,
	content: string,
	fill: string,
	{ size = 14, anchor = 'start', bold = false } = {}
) =>
	`<text x="${n(x)}" y="${n(y)}" fill="${fill}" font-size="${size}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ''}>${content}</text>`;

export const line = ([x1, y1]: number[], [x2, y2]: number[], stroke: string, extra = ''): string =>
	`<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" stroke="${stroke}" fill="none" ${extra}/>`;

export const polyline = (points: number[][], stroke: string, extra = 'stroke-width="2.5"') =>
	`<path d="M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}" stroke="${stroke}" fill="none" ${extra}/>`;

export const dot = ([x, y]: number[], fill: string, r = 3) =>
	`<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${fill}"/>`;

export const document = (
	theme: Theme,
	width: number,
	height: number,
	title: string,
	body: string
) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}" font-family="system-ui, sans-serif">
<rect width="${width}" height="${height}" rx="12" fill="${theme.background}"/>
${body}
</svg>
`;

/** A top view of the bed at `(left, top)`, `size` px wide, front edge at the bottom. */
export function bedView(left: number, top: number, size: number, bed = 235) {
	const scale = size / bed;
	const at = ([x, y]: readonly number[]) => [left + x * scale, top + (bed - y) * scale];
	const rect = ({ x0, x1, y0, y1 }: Rect, extra: string) =>
		`<rect x="${n(left + x0 * scale)}" y="${n(top + (bed - y1) * scale)}" width="${n((x1 - x0) * scale)}" height="${n((y1 - y0) * scale)}" ${extra}/>`;
	/** Heat map of values on a grid, in the app's colours; one path per colour keeps the file small. */
	const heat = (grid: Grid, values: ArrayLike<number>, limit: number, cell = 5) => {
		const paths = new Map<string, string>();
		for (let y = grid.y0; y < grid.y1; y += cell)
			for (let x = grid.x0; x < grid.x1; x += cell) {
				const [w, h] = [Math.min(cell, grid.x1 - x), Math.min(cell, grid.y1 - y)];
				const value = interpolate({ grid, values: Array.from(values) }, x + w / 2, y + h / 2)!;
				// Coarser steps than the app's, so that neighbouring cells share a colour.
				const colour = heatColour(Math.round((value / limit) * 24) / 24, 1);
				const [px, py] = at([x, y + h]);
				paths.set(
					colour,
					(paths.get(colour) ?? '') +
						`M${n(px)} ${n(py)}h${n(w * scale + 0.4)}v${n(h * scale + 0.4)}h${-n(w * scale + 0.4)}z`
				);
			}
		return [...paths].map(([fill, d]) => `<path d="${d}" fill="${fill}"/>`).join('');
	};
	const outline = (theme: Theme) =>
		rect(
			{ x0: 0, x1: bed, y0: 0, y1: bed },
			`fill="none" stroke="${theme.ink}" stroke-width="1.5"`
		);
	return { at, rect, heat, outline, scale };
}

/** Axes of an x/y chart in the box `left, top, width, height`. */
export function chart(
	theme: Theme,
	box: { left: number; top: number; width: number; height: number },
	x: { min: number; max: number; ticks: number[]; label: string },
	y: { min: number; max: number; ticks: number[]; label: string; digits?: number }
) {
	const at = (px: number, py: number) => [
		box.left + ((px - x.min) / (x.max - x.min)) * box.width,
		box.top + box.height - ((py - y.min) / (y.max - y.min)) * box.height
	];
	const axes = [
		...y.ticks.map(
			(tick) =>
				line(at(x.min, tick), at(x.max, tick), theme.grid) +
				text(box.left - 8, at(x.min, tick)[1] + 4, tick.toFixed(y.digits ?? 2), theme.muted, {
					size: 12,
					anchor: 'end'
				})
		),
		...x.ticks.map((tick) =>
			text(at(tick, y.min)[0], box.top + box.height + 18, String(tick), theme.muted, {
				size: 12,
				anchor: 'middle'
			})
		),
		text(box.left + box.width / 2, box.top + box.height + 38, x.label, theme.muted, {
			size: 13,
			anchor: 'middle'
		}),
		text(box.left - 40, box.top - 12, y.label, theme.muted, { size: 13 })
	].join('');
	return { at, axes };
}
