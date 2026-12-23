/**
 * @module Serves `build/` the way `netlify.toml` tells Netlify to: its headers on every response and
 * its catch-all rewrite for paths without a file.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json'
};

/** Reads only what this project's `netlify.toml` uses; throws if that is no longer there. */
function rules(toml: string) {
	const rewrite = toml.match(/from = "\/\*"\s+to = "([^"]+)"\s+status = 200/);
	const values = toml.match(/for = "\/\*"\s+\[headers\.values\]\n((?:\s+[\w-]+ = ".*"\n?)+)/);
	if (!rewrite || !values) throw new Error('netlify.toml: catch-all rewrite or headers not found');
	const headers = Object.fromEntries(
		[...values[1].matchAll(/([\w-]+) = "(.*)"/g)].map(([, name, value]) => [name, value])
	);
	return { fallback: rewrite[1], headers };
}

export async function serveLikeNetlify() {
	const { fallback, headers } = rules(await readFile('netlify.toml', 'utf8'));
	const server = createServer(async (request, response) => {
		const path = normalize(new URL(request.url!, 'http://localhost').pathname);
		let file = path;
		let body: Buffer;
		try {
			body = await readFile(join('build', file));
		} catch {
			file = fallback;
			body = await readFile(join('build', file));
		}
		response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'text/plain' });
		response.end(body);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		headers,
		close: () => {
			server.closeAllConnections();
			server.close();
		}
	};
}
