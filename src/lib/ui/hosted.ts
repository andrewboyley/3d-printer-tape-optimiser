/** @module Whether this is the public hosted build, which cannot reach a printer. */
export const HOSTED = import.meta.env.VITE_HOSTED === '1';
