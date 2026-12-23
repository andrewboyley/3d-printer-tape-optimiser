/** @module The server answers every path but the help page with the app, so they all show it. */
import type { Reroute } from '@sveltejs/kit/hooks';

export const reroute: Reroute = ({ url }) => {
	// `vite dev` serves `/_app/env.js`, which the help page loads, through this hook too.
	if (url.pathname.startsWith('/_app/')) return;
	return /^\/help(\/|\.html)?$/.test(url.pathname) ? '/help' : '/';
};
