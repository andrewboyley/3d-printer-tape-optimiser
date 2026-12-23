/**
 * @module Serves `build-hosted` as a static host does, with the SPA fallback. `vite preview` cannot:
 * it serves the last build in `.svelte-kit`, whichever that was.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const root = 'build-hosted';
const types: Record<string, string> = {
	'.css': 'text/css',
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.json': 'application/json',
	'.png': 'image/png',
	'.svg': 'image/svg+xml'
};

createServer(async (request, response) => {
	// URL parsing removes any `..` segments.
	const path = new URL(request.url!, 'http://localhost').pathname.replace(/(?<=.)\/$/, '');
	let file = join(root, path);
	if (!extname(file)) file = existsSync(`${file}.html`) ? `${file}.html` : join(root, 'index.html');
	try {
		const body = await readFile(file);
		const type = types[extname(file)] ?? 'application/octet-stream';
		response.writeHead(200, { 'content-type': type }).end(body);
	} catch {
		response.writeHead(404).end();
	}
}).listen(Number(process.argv[2]), '127.0.0.1');
