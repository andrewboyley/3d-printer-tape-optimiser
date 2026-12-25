/**
 * @module Serves the published directory the way `netlify.toml` tells Netlify to: its headers, its
 * rewrites and its 404 page for paths without a file.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { parse } from 'smol-toml';

const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webmanifest': 'application/manifest+json'
};

interface NetlifyConfig {
	build?: { publish?: string };
	redirects?: { from: string; to: string; status?: number }[];
	headers?: { for: string; values: Record<string, string> }[];
}

/** Takes the rules of `netlify.toml`; throws if the publish directory or the headers are gone. */
function rules(toml: string) {
	const { build, redirects, headers } = parse(toml) as NetlifyConfig;
	const everywhere = headers?.find((rule) => rule.for === '/*');
	if (!build?.publish || !everywhere)
		throw new Error('netlify.toml: publish directory or headers not found');
	/** Headers of every rule that matches; `for` is a path, possibly ending in `*`. */
	const headersFor = (path: string): Record<string, string> =>
		Object.assign(
			{},
			...headers!
				.filter((rule) =>
					rule.for.endsWith('*') ? path.startsWith(rule.for.slice(0, -1)) : path === rule.for
				)
				.map((rule) => rule.values)
		);
	/** Rewrites of single paths, which Netlify matches with or without a trailing slash. */
	const exact = new Map(redirects?.map((rule) => [rule.from, rule.to]));
	return {
		publish: build.publish,
		exact,
		headers: everywhere.values,
		headersFor
	};
}

const { publish, exact, headers, headersFor } = rules(readFileSync('netlify.toml', 'utf8'));

export { publish };

export async function serveLikeNetlify() {
	const server = createServer(async (request, response) => {
		const path = normalize(new URL(request.url!, 'http://localhost').pathname);
		let file = path;
		let body: Buffer;
		let status = 200;
		try {
			body = await readFile(join(publish, file));
		} catch {
			const to = path === '/' ? '/index.html' : exact.get(path.replace(/(?<=.)\/$/, ''));
			if (!to) status = 404;
			file = to ?? '/404.html';
			body = await readFile(join(publish, file));
		}
		response.writeHead(status, {
			'Content-Type': TYPES[extname(file)] ?? 'text/plain',
			...headersFor(path)
		});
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
