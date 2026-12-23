/** @module The view state shared by the components, passed down through Svelte context. */
import { createContext } from 'svelte';
import type { AppState } from './app-state.svelte.ts';
import type { MapState } from './map-state.svelte.ts';
import type { ScrewState } from './screw-state.svelte.ts';

/** Everything a component may use. */
export interface Ui {
	app: AppState;
	map: MapState;
	screws: ScrewState;
}

/** Read the context in a component, or provide it at the root. */
export const [useUi, provideUi] = createContext<Ui>();
