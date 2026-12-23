import { describe, expect, it } from 'vitest';
import { LocalStorageAdapter, SESSION_KEY, UNREADABLE_KEY } from './local-storage-adapter.ts';

const stubStorage = () => {
	const items = new Map<string, string>();
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value)
	};
};

describe('LocalStorageAdapter', () => {
	it('keeps the session under the original key', () => {
		const storage = stubStorage();
		const adapter = new LocalStorageAdapter(storage);
		expect(adapter.read()).toBeNull();
		adapter.write('{}');
		expect(storage.items.get(SESSION_KEY)).toBe('{}');
		expect(adapter.read()).toBe('{}');
	});

	it('sets unreadable text aside without replacing the session', () => {
		const storage = stubStorage();
		const adapter = new LocalStorageAdapter(storage);
		adapter.write('old');
		adapter.preserveUnreadable('broken');
		expect(storage.items.get(UNREADABLE_KEY)).toBe('broken');
		expect(adapter.read()).toBe('old');
	});
});
