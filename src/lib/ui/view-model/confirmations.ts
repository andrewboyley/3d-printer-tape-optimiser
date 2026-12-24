/** @module The one question asked before the printer restarts, homes or moves. */
import { soakedText, soakLeft, type Preparation } from '../../application/prepare.ts';

const CLEAR = 'Is the bed clear and nothing under the nozzle?';

/**
 * @param preparation - What has to happen first.
 * @param action - What happens then, e.g. `probe 81 points`.
 * @returns Everything that will happen, in order, and the question.
 */
export function preparationQuestion(preparation: Preparation, action: string): string {
	const { restart, heat, temperature, soakSeconds, held, home, level } = preparation;
	const left = soakLeft(preparation);
	const steps = [
		restart && 'restart the firmware',
		heat === 'soak' &&
			`heat the bed to ${temperature} °C${left ? ` and soak ${left} s${held ? ' more' : ''}` : ''}`,
		home && 'home all axes',
		level === 'if-configured'
			? 'level the gantry and home Z again if the printer has levelling'
			: level && 'level the gantry, home Z again'
	].filter(Boolean);
	const list = steps.length ? `${steps.join(', ')}, then ${action}` : action;
	const soaked = heat === 'soaked' && soakSeconds ? `\nBed ${soakedText(preparation)}.` : '';
	return `${list[0].toUpperCase()}${list.slice(1)}.${soaked}\n\n${CLEAR}`;
}

export const RESTART_QUESTION = `Restart the firmware? The heaters switch off and homing is lost.\n\n${CLEAR}`;
