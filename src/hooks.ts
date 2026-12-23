/** @module The server answers every path but the help page with the app, so they all show it. */
import type { Reroute } from '@sveltejs/kit/hooks';

export const reroute: Reroute = ({ url }) =>
	/^\/help(\/|\.html)?$/.test(url.pathname) ? '/help' : '/';
