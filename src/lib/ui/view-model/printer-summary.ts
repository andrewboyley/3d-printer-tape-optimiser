/** @module The connection badge, the printer status line and the hot bed warning. */
import { KLIPPER_DOWN } from '../../application/guards.ts';
import { needsRestart } from '../../application/prepare.ts';
import type { ConnectionState, PrinterStatus } from '../../application/ports/printer-port.ts';
import { formatPosition } from '../../domain/format.ts';

const SAFE_TO_LIFT_TEMPERATURE = 40;

/** What the header and the printer card show. */
export interface PrinterSummary {
	/** Class of the status dot. */
	tone: 'ready' | 'active' | 'error' | '';
	badge: string;
	detail: string;
	heatWarning: string;
	/** Why Klipper has stopped, or `''`. */
	klipperProblem: string;
}

function stateWord(connection: ConnectionState, status: PrinterStatus): string {
	if (connection !== 'connected')
		return connection === 'connecting' ? 'connecting…' : 'disconnected';
	const { printState, klippyState } = status;
	if (printState === 'printing' || printState === 'paused') return printState;
	if (klippyState === 'shutdown' || klippyState === 'error') return 'error';
	if (klippyState === 'disconnected') return 'Klipper not running';
	return klippyState || 'waiting';
}

const TONES: Record<string, PrinterSummary['tone']> = {
	ready: 'ready',
	printing: 'active',
	paused: 'active',
	error: 'error'
};

/**
 * @param connection - Connection state.
 * @param status - Printer status.
 * @returns The texts to show.
 */
export function printerSummary(connection: ConnectionState, status: PrinterStatus): PrinterSummary {
	const state = stateWord(connection, status);
	const tone = TONES[state] ?? '';
	if (connection !== 'connected')
		return { tone, badge: state, detail: 'Not connected.', heatWarning: '', klipperProblem: '' };
	const { homedAxes, bedTemperature, bedTarget, idleState, position, klippyState } = status;
	const bed =
		bedTemperature === undefined ? '?' : `${formatPosition(bedTemperature)} → ${bedTarget} °C`;
	const head = position ? position.slice(0, 3).map(formatPosition).join(', ') : '?';
	// A stopped Klipper gets its own paragraph, with its message.
	const stopped = needsRestart(klippyState) || klippyState === 'disconnected';
	const problem =
		klippyState && klippyState !== 'ready' && !stopped
			? ` · ${status.klippyMessage || klippyState}`
			: '';
	const problemText =
		klippyState === 'disconnected'
			? KLIPPER_DOWN
			: stopped
				? status.klippyMessage || `Klipper is in ${klippyState}`
				: '';
	const hot = bedTemperature !== undefined && bedTemperature > SAFE_TO_LIFT_TEMPERATURE;
	return {
		tone,
		klipperProblem: problemText,
		badge: `connected: ${state} · homed ${homedAxes || 'none'} · bed ${bed}`,
		detail: `Idle timer: ${idleState || '?'} · head ${head} mm${problem}`,
		heatWarning: hot
			? `Bed is ${formatPosition(bedTemperature)} °C: ${bedTarget ? 'press Bed off and ' : ''}wait until it is below ${SAFE_TO_LIFT_TEMPERATURE} °C before lifting the sheet.`
			: ''
	};
}
