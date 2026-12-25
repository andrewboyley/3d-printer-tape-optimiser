/**
 * @module Serves `build-hosted` as a static host does, with its 404 page. `vite preview` cannot:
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
	let file = join(root, path === '/' ? 'index.html' : path);
	if (!extname(file) && existsSync(`${file}.html`)) file = `${file}.html`;
	try {
		const body = await readFile(file);
		const type = types[extname(file)] ?? 'application/octet-stream';
		response.writeHead(200, { 'content-type': type }).end(body);
	} catch {
		const body = await readFile(join(root, '404.html')).catch(() => '');
		response.writeHead(404, { 'content-type': 'text/html' }).end(body);
	}
}).listen(Number(process.argv[2]), '127.0.0.1');
