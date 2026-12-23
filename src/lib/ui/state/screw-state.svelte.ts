/** @module The screw editor's typed rows, shared by the table and the map markers. */
import { updateSettings } from '../../application/session-files.ts';
import type { Screw } from '../../domain/screws.ts';
import { toRows, toScrews, withNewRow, type ScrewRow } from '../view-model/screw-rows.ts';
import type { AppState } from './app-state.svelte.ts';

/** Rows are kept as typed until every row is usable; only then are they saved. */
export class ScrewState {
	rows = $state<ScrewRow[]>([]);
	/** Whether a click on the map adds a screw. */
	adding = $state(false);
	/** The user chose to type the thread pitch. */
	customThread = $state(false);
	/** Whether the rows cannot be saved yet. */
	unsaved = $state(false);
	private synced = '';

	/** @param app - Source of the saved screws. */
	constructor(private readonly app: AppState) {
		this.reload();
		app.live.store.subscribe(() => {
			if (this.signature() !== this.synced) this.reload();
		});
	}

	/** Discards the typed rows in favour of the saved screws. */
	reload(): void {
		this.synced = this.signature();
		this.rows = toRows(this.app.live.store.state.settings.screws);
		this.unsaved = false;
	}

	/** Saves the rows if all of them are usable. */
	commit(): void {
		const screws = toScrews(this.rows);
		this.unsaved = !screws;
		if (!screws) return;
		this.synced = JSON.stringify(screws);
		void this.app.run((context) => updateSettings(context, { screws }));
	}

	/**
	 * @param x - Initial X text.
	 * @param y - Initial Y text.
	 */
	add(x = '', y = ''): void {
		this.rows = withNewRow(this.rows, x, y);
		this.commit();
	}

	/** @param index - Row to delete. */
	remove(index: number): void {
		this.rows.splice(index, 1);
		this.commit();
	}

	/**
	 * @param from - Row to move.
	 * @param to - Its new position; position 0 is the reference screw.
	 */
	move(from: number, to: number): void {
		this.rows.splice(to, 0, ...this.rows.splice(from, 1));
		this.commit();
	}

	private signature(): string {
		const screws: readonly Screw[] = this.app.live.store.state.settings.screws;
		return JSON.stringify(screws);
	}
}
