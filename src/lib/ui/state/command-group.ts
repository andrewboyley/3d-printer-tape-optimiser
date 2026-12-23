/** @module How a command button tells the group around it about itself, through Svelte context. */
import { getContext, onDestroy, setContext } from 'svelte';

/** A button as its group explains it; `why` is `''` when it can work. */
export interface Command {
	readonly id: string;
	readonly caption: string;
	readonly why: string;
}

/** Adds a command; the returned function takes it out again. */
type Register = (command: Command) => () => void;

// Not `createContext`: its getter throws, and buttons outside any group are fine.
const KEY = Symbol('command group');

/** @param register - Called by every captioned button below this component. */
export const provideCommandGroup = (register: Register): void => void setContext(KEY, register);

/** @param command - Joins the surrounding group, if any, for as long as the caller lives. */
export function joinCommandGroup(command: Command): void {
	const register = getContext<Register | undefined>(KEY);
	if (register) onDestroy(register(command));
}
