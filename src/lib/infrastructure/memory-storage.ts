/** @module In-memory {@link StoragePort}. */
import type { StoragePort } from '../application/ports/storage-port.ts';

/** Storage that lasts as long as the object. */
export class MemoryStorage implements StoragePort {
	/** Unreadable texts that were set aside. */
	readonly preserved: string[] = [];

	/** @param text - Initially saved session. */
	constructor(private text: string | null = null) {}

	read(): string | null {
		return this.text;
	}

	write(text: string): void {
		this.text = text;
	}

	preserveUnreadable(text: string): void {
		this.preserved.push(text);
	}
}
