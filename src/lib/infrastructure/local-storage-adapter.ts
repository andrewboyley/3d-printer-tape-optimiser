/** @module {@link StoragePort} on the browser's `localStorage`. */
import type { StoragePort } from '../application/ports/storage-port.ts';

/** The key the original planner saves under, so its sessions are picked up. */
export const SESSION_KEY = 'tapeSession';
/** Where an unreadable session is set aside. */
export const UNREADABLE_KEY = `${SESSION_KEY}.unreadable`;

/** The session kept in web storage. */
export class LocalStorageAdapter implements StoragePort {
	/** @param storage - A web storage area. */
	constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>) {}

	read(): string | null {
		return this.storage.getItem(SESSION_KEY);
	}

	write(text: string): void {
		this.storage.setItem(SESSION_KEY, text);
	}

	preserveUnreadable(text: string): void {
		this.storage.setItem(UNREADABLE_KEY, text);
	}
}
