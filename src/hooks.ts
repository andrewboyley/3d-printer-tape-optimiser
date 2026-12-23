/** @module Netlify serves the app for every path, so every path has to show its one page. */
import type { Reroute } from '@sveltejs/kit/hooks';

export const reroute: Reroute = () => '/';
