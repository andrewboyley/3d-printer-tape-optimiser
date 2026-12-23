/** @module Use cases that fill settings from the printer's own configuration. */
import { geometryFromLimits, screwBedPosition, type ScrewSection } from '../domain/geometry.ts';
import { THREAD_PITCHES, type Screw } from '../domain/screws.ts';
import type { Settings } from '../domain/settings.ts';
import type { Point } from '../domain/types.ts';
import type { AppContext } from './context.ts';
import { MeasurementError } from './errors.ts';
import { requireIdle } from './guards.ts';
import { updateSettings } from './session-files.ts';

/** Klipper's parsed configuration: section name to options. */
type PrinterConfig = Record<string, Record<string, unknown> | undefined>;

const PROBE_SECTION =
	/^(probe|bltouch|smart_effector|probe_eddy_current|beacon|cartographer|scanner)\b/;

/**
 * On connect: takes the probe offset, the bed size (from the axis limits) and the levelling screws
 * from the printer, each only while the user has not set it.
 *
 * @param context - Dependencies, with a connected printer.
 */
export async function readPrinterConfig(context: AppContext): Promise<void> {
	const config = await queryConfig(context);
	adoptProbeOffset(context, config);
	adoptBedGeometry(context);
	if (!context.store.state.settings.screwsKnown) adoptScrews(context, config);
}

/**
 * On request: replaces the screws with the printer's, together with the thread when configured.
 *
 * @param context - Dependencies.
 * @throws {@link MeasurementError} If not connected or the config has no screw section.
 */
export async function importScrews(context: AppContext): Promise<void> {
	requireIdle(context);
	if (context.printer.connectionState !== 'connected') throw new MeasurementError('Connect first');
	if (!adoptScrews(context, await queryConfig(context)))
		throw new MeasurementError(
			'No [screws_tilt_adjust] or [bed_screws] section in the printer config: enter screws by hand'
		);
}

async function queryConfig({ printer }: AppContext): Promise<PrinterConfig> {
	const status = await printer.queryObjects({ configfile: ['settings'] });
	const config = (status.configfile as { settings?: PrinterConfig } | undefined)?.settings;
	if (!config) throw new MeasurementError('The printer did not report its configuration');
	return config;
}

function adoptProbeOffset(context: AppContext, config: PrinterConfig): void {
	const section = Object.keys(config).find((name) => PROBE_SECTION.test(name));
	const probe = (section && config[section]) || {};
	const x = Number(probe.x_offset) || 0;
	const y = Number(probe.y_offset) || 0;
	if (!section)
		context.notices.notify('no probe section found in the printer config: probing will fail');
	else if (!context.store.state.settings.probeOffsetKnown)
		updateSettings(context, { probeOffsetX: x, probeOffsetY: y });
	const { probeOffsetX, probeOffsetY } = context.store.state.settings;
	context.notices.notify(
		`probe [${section ?? '?'}] offset in Klipper: X ${x}, Y ${y}; using X ${probeOffsetX}, Y ${probeOffsetY}`
	);
}

function adoptBedGeometry(context: AppContext): void {
	const { axisMinimum, axisMaximum } = context.printer.status();
	if (context.store.state.settings.geometryKnown || !axisMinimum || !axisMaximum) return;
	const geometry = geometryFromLimits({ min: axisMinimum, max: axisMaximum });
	updateSettings(context, geometry);
	context.notices.notify(
		`bed size set from axis limits: ${geometry.bedWidth} × ${geometry.bedDepth} mm. Check it under Printer & bed.`
	);
}

/** Returns whether the config had a screw section. */
function adoptScrews(context: AppContext, config: PrinterConfig): boolean {
	const section: ScrewSection = config.screws_tilt_adjust ? 'screws_tilt_adjust' : 'bed_screws';
	const options = config[section];
	if (!options) return false;
	const screws = readScrews(context, section, options);
	const thread = section === 'screws_tilt_adjust' ? String(options.screw_thread ?? '') : '';
	updateSettings(context, { screws, ...threadSettings(thread) });
	const list = screws.map((screw) => `${screw.name} (${screw.x}, ${screw.y})`).join(', ');
	context.notices.notify(`screws from [${section}]: ${list}${thread ? `; thread ${thread}` : ''}`);
	return true;
}

function readScrews(
	{ store }: AppContext,
	section: ScrewSection,
	options: Record<string, unknown>
): Screw[] {
	const screws: Screw[] = [];
	for (let i = 1; options[`screw${i}`]; i++) {
		const position = options[`screw${i}`] as Point;
		const [x, y] = screwBedPosition(store.state.settings, section, position);
		if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
		const name = String(options[`screw${i}_name`] ?? '').replace(/</g, '');
		screws.push({
			name: name.trim() ? name : `Screw ${i}`,
			x,
			y,
			...(section === 'screws_tilt_adjust' && { probed: true })
		});
	}
	return screws;
}

/** `CW-M4` means: M4 thread, and Klipper turns that knob clockwise to raise a low screw. */
function threadSettings(thread: string): Partial<Settings> {
	if (!thread) return {};
	const [direction, size] = thread.split('-');
	const pitch = THREAD_PITCHES[size];
	return { clockwiseRaises: direction === 'CW', ...(pitch && { threadPitch: pitch }) };
}
