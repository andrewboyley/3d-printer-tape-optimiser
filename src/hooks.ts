/** @module The server answers every path with the app, so every path has to show its one page. */
import type { Reroute } from '@sveltejs/kit/hooks';

export const reroute: Reroute = () => '/';
