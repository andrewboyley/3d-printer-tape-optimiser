/** @module Upgrades data written by older versions of the planner. */

/**
 * Screws used to be saved as `name, X, Y` text lines. They are converted to the list; lines that are
 * incomplete, not numeric or contain `<` in the name are dropped.
 *
 * @param data - Parsed session data of any shape.
 * @returns The same data, with `settings` upgraded when needed.
 */
export function migrateLegacyScrews(data: unknown): unknown {
	const settings = (data as { settings?: Record<string, unknown> } | null)?.settings;
	const text = typeof settings?.screws === 'string' ? settings.screws : settings?.screwText;
	if (!settings || typeof text !== 'string') return data;
	const screws = text
		.split('\n')
		.map((line) => line.split(',').map((field) => field.trim()))
		.filter(isScrewLine)
		.map(([name, x, y]) => ({ name, x: Number(x), y: Number(y) }));
	const upgraded: Record<string, unknown> = { ...settings, screws, screwsSet: screws.length > 0 };
	delete upgraded.screwText;
	return { ...(data as object), settings: upgraded };
}

function isScrewLine(fields: string[]): boolean {
	const [name, x, y] = fields;
	const numeric = (field: string) => field !== '' && Number.isFinite(Number(field));
	return fields.length === 3 && name !== '' && !name.includes('<') && numeric(x) && numeric(y);
}
