/**
 * @module Serves `build/` the way `netlify.toml` tells Netlify to: its headers on every response and
 * its catch-all rewrite for paths without a file.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { parse } from 'smol-toml';

const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json'
};

interface NetlifyConfig {
	redirects?: { from: string; to: string; status?: number }[];
	headers?: { for: string; values: Record<string, string> }[];
}

/** Takes the catch-all rules of `netlify.toml`; throws if either is no longer there. */
function rules(toml: string) {
	const { redirects, headers } = parse(toml) as NetlifyConfig;
	const rewrite = redirects?.find((rule) => rule.from === '/*' && rule.status === 200);
	const everywhere = headers?.find((rule) => rule.for === '/*');
	if (!rewrite || !everywhere)
		throw new Error('netlify.toml: catch-all rewrite or headers not found');
	return { fallback: rewrite.to, headers: everywhere.values };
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
