import { describe, expect, it } from 'vitest';
import { ValidationError } from './errors.ts';
import { changeSettings, DEFAULT_SETTINGS, LIMITS } from './settings.ts';

describe('changeSettings', () => {
	it('remembers which values the user has taken over from the printer', () => {
		const changed = changeSettings(DEFAULT_SETTINGS, { originX: 2, probeOffsetY: 3, screws: [] });
		expect(changed).toMatchObject({
			geometryKnown: true,
			probeOffsetKnown: true,
			screwsKnown: true
		});
	});

	it('accepts large beds and negative origins and probe offsets', () => {
		const patch = {
			bedWidth: 1000,
			bedDepth: 1000,
			originX: -110,
			probeOffsetY: -45,
			maxLayers: 8
		};
		expect(changeSettings(DEFAULT_SETTINGS, patch)).toMatchObject(patch);
	});

	it('says what is allowed', () => {
		expect(() => changeSettings(DEFAULT_SETTINGS, { maxLayers: 0 })).toThrow(
			'Max layers must be a whole number from 1 to 8'
		);
	});

	it('has defaults within the limits', () => {
		const numbers = Object.fromEntries(
			Object.keys(LIMITS).map((key) => [key, DEFAULT_SETTINGS[key as keyof typeof LIMITS]])
		);
		expect(() => changeSettings(DEFAULT_SETTINGS, numbers)).not.toThrow();
	});

	it('allows a tape cost of zero', () => {
		expect(changeSettings(DEFAULT_SETTINGS, { tapeCost: 0 }).tapeCost).toBe(0);
	});

	it.each([
		{ bedWidth: 0 },
		{ placementStep: -1 },
		{ tapeCost: -1 },
		{ pieceCost: -1 },
		{ maxLayers: 0 },
		{ maxLayers: 2.5 },
		{ tapeHeight: -1 },
		{ tapeHeight: 5 },
		{ bedWidth: 23500 },
		{ originX: NaN },
		{ screws: [{ name: '<img>', x: 1, y: 1 }] }
	])('refuses %o', (patch) => {
		expect(() => changeSettings(DEFAULT_SETTINGS, patch)).toThrow(ValidationError);
	});
});
