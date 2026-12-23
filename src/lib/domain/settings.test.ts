import { describe, expect, it } from 'vitest';
import { ValidationError } from './errors.ts';
import { changeSettings, DEFAULT_SETTINGS } from './settings.ts';

describe('changeSettings', () => {
	it('remembers which values the user has taken over from the printer', () => {
		const changed = changeSettings(DEFAULT_SETTINGS, { originX: 2, probeOffsetY: 3, screws: [] });
		expect(changed).toMatchObject({
			geometryKnown: true,
			probeOffsetKnown: true,
			screwsKnown: true
		});
	});

	it('allows a tape cost of zero', () => {
		expect(changeSettings(DEFAULT_SETTINGS, { tapeCost: 0 }).tapeCost).toBe(0);
	});

	it.each([
		{ bedWidth: 0 },
		{ placementStep: -1 },
		{ tapeCost: -1 },
		{ originX: NaN },
		{ screws: [{ name: '<img>', x: 1, y: 1 }] }
	])('refuses %o', (patch) => {
		expect(() => changeSettings(DEFAULT_SETTINGS, patch)).toThrow(ValidationError);
	});
});
