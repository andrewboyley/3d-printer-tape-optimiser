/** @module Runs at build time (and in `vite dev`): keeps the planner's tags off the help page. */
import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		transformPageChunk: ({ html }) =>
			event.route.id === '/help' ? html.replace(/<!--home-->[\s\S]*?<!--\/home-->/g, '') : html
	});
