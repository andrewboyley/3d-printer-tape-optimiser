/** @module The one question asked before the printer restarts, homes or moves. */
import type { Preparation } from '../../application/prepare.ts';

const CLEAR = 'Is the bed clear and nothing under the nozzle?';

/**
 * @param preparation - What has to happen first.
 * @param action - What happens then, e.g. `probe 81 points`.
 * @returns Everything that will happen, in order, and the question.
 */
export function preparationQuestion(
	{ restart, heat, temperature, soakSeconds, home, level }: Preparation,
	action: string
): string {
	const steps = [
		restart && 'restart the firmware',
		heat === 'soak' &&
			`heat the bed to ${temperature} °C${soakSeconds ? ` and soak ${soakSeconds} s` : ''}`,
		home && 'home all axes',
		level === 'if-configured'
			? 'level the gantry and home Z again if the printer has levelling'
			: level && 'level the gantry, home Z again'
	].filter(Boolean);
	const list = steps.length ? `${steps.join(', ')}, then ${action}` : action;
	const soaked =
		heat === 'soaked' ? `\nBed already soaked at ${temperature} °C, no soak needed.` : '';
	return `${list[0].toUpperCase()}${list.slice(1)}.${soaked}\n\n${CLEAR}`;
}

export const RESTART_QUESTION = `Restart the firmware? The heaters switch off and homing is lost.\n\n${CLEAR}`;
