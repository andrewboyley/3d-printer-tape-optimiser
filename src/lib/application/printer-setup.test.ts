import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../infrastructure/memory-storage.ts';
import { connectPrinter } from './connect-printer.ts';
import {
	applyEdgeCheck,
	emergencyStop,
	endTapingSession,
	homeAll,
	keepMotorsOn,
	moveToEdgeCheck,
	parkForTaping
} from './machine-actions.ts';
import { importScrews } from './read-printer-config.ts';
import { exportSession, importSession, resetSession, updateSettings } from './session-files.ts';
import { createHarness } from './testing/harness.ts';

const CONFIG = {
	bltouch: { x_offset: -40, y_offset: -10 },
	screws_tilt_adjust: {
		screw1: [70, 40],
		screw1_name: 'front <left>',
		screw2: [200, 200],
		screw_thread: 'CCW-M4'
	}
};

const configured = (config: object = CONFIG) => {
	const harness = createHarness();
	harness.printer.objects = { configfile: { settings: config } };
	return harness;
};

describe('connectPrinter', () => {
	it('reads probe offset, limits, screws and thread from the config', async () => {
		const { context, printer } = configured();
		await connectPrinter(context, ' printer.local ');
		expect(printer.sentScripts).toEqual([]);
		expect(context.store.state.settings).toMatchObject({
			host: 'printer.local',
			probeOffsetX: -40,
			probeOffsetY: -10,
			bedWidth: 235,
			bedDepth: 235,
			originX: 0,
			threadPitch: 0.7,
			clockwiseRaises: false,
			screws: [
				// screws_tilt_adjust lists nozzle positions: the probe offset is added.
				{ name: 'front left>', x: 30, y: 30, probed: true },
				{ name: 'Screw 2', x: 160, y: 190, probed: true }
			]
		});
	});

	it.each([
		['CW-M4', true],
		['CCW-M4', false]
	])('takes from a %s thread which way raises the bed', async (screw_thread, clockwiseRaises) => {
		const { context } = configured({
			...CONFIG,
			screws_tilt_adjust: { ...CONFIG.screws_tilt_adjust, screw_thread }
		});
		await connectPrinter(context, 'p');
		expect(context.store.state.settings).toMatchObject({ clockwiseRaises, threadPitch: 0.7 });
	});

	it('takes bed_screws positions as they are', async () => {
		const { context } = configured({
			probe: { x_offset: -40 },
			bed_screws: { screw1: [30, 35] }
		});
		await connectPrinter(context, 'p');
		expect(context.store.state.settings.screws).toEqual([{ name: 'Screw 1', x: 30, y: 35 }]);
	});

	it('does not overwrite what the user has set, until asked for the screws', async () => {
		const { context } = configured();
		updateSettings(context, { probeOffsetX: 1, bedWidth: 200, screws: [] });
		await connectPrinter(context, 'p');
		expect(context.store.state.settings).toMatchObject({
			probeOffsetX: 1,
			bedWidth: 200,
			screws: []
		});
		await importScrews(context);
		expect(context.store.state.settings.screws).toHaveLength(2);
	});

	it('takes the bed size from axis limits that start below zero', async () => {
		const { context, printer } = configured();
		printer.update({ axisMinimum: [-5, -3, 0], axisMaximum: [235, 235, 250] });
		await connectPrinter(context, 'p');
		expect(context.store.state.settings).toMatchObject({
			bedWidth: 240,
			bedDepth: 238,
			originX: -5,
			originY: -3
		});
	});

	it('stays connected and says so when the config cannot be read', async () => {
		const { context, printer, log } = createHarness();
		await connectPrinter(context, 'p');
		expect(printer.connectionState).toBe('connected');
		expect(log.join()).toContain('setup failed');
	});

	it('warns without a probe section and reports missing screws', async () => {
		const { context, log } = configured({});
		await connectPrinter(context, 'p');
		expect(log.join()).toContain('no probe section');
		await expect(importScrews(context)).rejects.toThrow('enter screws by hand');
	});
});

describe('machine actions', () => {
	it.each([
		['homes', homeAll, 'G28'],
		['parks for taping', parkForTaping, 'G90\nG1 Z60 F900\nG1 X117.5 Y223 F6000'],
		['keeps the motors on', keepMotorsOn, 'SET_IDLE_TIMEOUT TIMEOUT=3600'],
		['ends the session', endTapingSession, 'M140 S0\nSET_IDLE_TIMEOUT TIMEOUT=600'],
		['goes to the edge check', moveToEdgeCheck, 'G90\nG1 Z10 F900\nG1 X60 Y60 F6000']
	])('%s with the original commands', async (_, command, script) => {
		const { context, printer } = createHarness();
		await command(context);
		expect(printer.sentScripts).toEqual([script]);
	});

	it('applies the ruler check and needs both distances', () => {
		const { context } = createHarness();
		expect(() => applyEdgeCheck(context, 0, 60)).toThrow('Enter both distances');
		applyEdgeCheck(context, 62, 59);
		expect(context.store.state.settings).toMatchObject({
			originX: -2,
			originY: 1,
			geometryKnown: true
		});
	});

	it('stops in an emergency even while busy, and says when it could not', async () => {
		const { context, printer } = createHarness();
		await context.activity.run(() => emergencyStop(context));
		expect(printer.emergencyStops).toBe(1);
		printer.disconnect();
		await expect(emergencyStop(context)).rejects.toThrow('not sent');
	});
});

describe('session persistence', () => {
	it('saves every change and restores it', () => {
		const { context, storage } = createHarness();
		updateSettings(context, { tapeWidth: 25 });
		expect(createHarness(storage).context.store.state.settings.tapeWidth).toBe(25);
	});

	it('round-trips through export, reset and import', () => {
		const { context } = createHarness();
		updateSettings(context, { tapeWidth: 25 });
		const file = exportSession(context);
		resetSession(context);
		expect(context.store.state.settings.tapeWidth).toBe(48);
		importSession(context, file);
		expect(context.store.state.settings.tapeWidth).toBe(25);
		expect(() => importSession(context, '{}')).toThrow('Not a tape session');
		expect(context.store.state.settings.tapeWidth).toBe(25);
	});

	it('keeps an unreadable saved session instead of destroying it', () => {
		const storage = new MemoryStorage('garbage');
		const { log } = createHarness(storage);
		expect(storage.preserved).toEqual(['garbage']);
		expect(log.join()).toContain('saved session ignored');
	});
});
