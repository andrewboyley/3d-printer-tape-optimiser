/**
 * @module Serves the published directory the way `netlify.toml` tells Netlify to: its headers and its
 * catch-all rewrite for paths without a file.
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

/** Takes the rules of `netlify.toml`; throws if the publish directory or a catch-all is gone. */
function rules(toml: string) {
	const { build, redirects, headers } = parse(toml) as NetlifyConfig;
	const rewrite = redirects?.find((rule) => rule.from === '/*' && rule.status === 200);
	const everywhere = headers?.find((rule) => rule.for === '/*');
	if (!build?.publish || !rewrite || !everywhere)
		throw new Error('netlify.toml: publish directory, catch-all rewrite or headers not found');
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
	const exact = new Map(redirects!.map((rule) => [rule.from, rule.to]));
	return {
		publish: build.publish,
		fallback: rewrite.to,
		exact,
		headers: everywhere.values,
		headersFor
	};
}

const { publish, fallback, exact, headers, headersFor } = rules(
	readFileSync('netlify.toml', 'utf8')
);

export { publish };

export async function serveLikeNetlify() {
	const server = createServer(async (request, response) => {
		const path = normalize(new URL(request.url!, 'http://localhost').pathname);
		let file = path;
		let body: Buffer;
		try {
			body = await readFile(join(publish, file));
		} catch {
			file = exact.get(path.replace(/(?<=.)\/$/, '')) ?? fallback;
			body = await readFile(join(publish, file));
		}
		response.writeHead(200, {
			...headersFor(path),
			'Content-Type': TYPES[extname(file)] ?? 'text/plain'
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
