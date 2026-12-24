/**
 * @module Puts the composition in `demo/` and the bed data (see data.ts) into `demo/build/`, lints
 * it, renders it locally with HyperFrames and encodes the video and the README's GIF.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, rm, stat } from 'node:fs/promises';
import { build } from 'vite';

const HYPERFRAMES = 'hyperframes@0.10.66';
const BUILD = 'demo/build';
const MP4 = 'docs/assets/demo.mp4';
const GIF = 'docs/assets/demo.gif';
const system = '/usr/bin/chromium';

// Local rendering only: no telemetry, update checks, agent skills or installs on the side.
const env = {
	...process.env,
	HYPERFRAMES_NO_TELEMETRY: '1',
	DO_NOT_TRACK: '1',
	HYPERFRAMES_NO_UPDATE_CHECK: '1',
	HYPERFRAMES_NO_AUTO_INSTALL: '1',
	HYPERFRAMES_SKIP_SKILLS: '1',
	...(existsSync(system) && { HYPERFRAMES_BROWSER_PATH: system })
};
const run = (command: string, args: string[]) =>
	execFileSync(command, args, { env, stdio: 'inherit' });
const hyperframes = (...args: string[]) => run('pnpm', ['dlx', HYPERFRAMES, ...args]);

await copyFile('demo/index.html', `${BUILD}/index.html`);
// One file with three.js inside; `.min.js`, so that the linter does not judge the library.
await build({
	configFile: false,
	logLevel: 'warn',
	build: {
		outDir: BUILD,
		emptyOutDir: false,
		copyPublicDir: false,
		lib: {
			entry: 'demo/scene.js',
			formats: ['iife'],
			name: 'scene',
			fileName: () => 'scene.min.js'
		}
	}
});
hyperframes('lint', BUILD);

/**
 * Renders lossless frames, so that nothing is made from a compressed video. Software WebGL draws the
 * same pixels on every machine.
 * @returns FFmpeg's arguments to read them.
 */
async function frames(fps: number): Promise<string[]> {
	const directory = `${BUILD}/frames-${fps}`;
	await rm(directory, { recursive: true, force: true });
	hyperframes(
		'render',
		BUILD,
		...['--format', 'png-sequence', '--output', `${process.cwd()}/${directory}`, '--fps', `${fps}`],
		...['--workers', '2', '--no-browser-gpu', '--strict']
	);
	return [
		...['-y', '-loglevel', 'error', '-framerate', `${fps}`],
		...['-pattern_type', 'glob', '-i', `${directory}/*.png`]
	];
}

run('ffmpeg', [
	...(await frames(30)),
	...['-c:v', 'libx264', '-preset', 'veryslow', '-crf', '18', '-pix_fmt', 'yuv420p'],
	// Without the encoder's own note, which carries a web address.
	...['-bsf:v', 'filter_units=remove_types=6', '-movflags', '+faststart', '-an', MP4]
]);
// A GIF times frames in hundredths of a second, so it gets its own at 20 per second. Flat colours and
// a still camera: one palette, no dithering, only the changed pixels per frame.
run('ffmpeg', [
	...(await frames(20)),
	'-filter_complex',
	'scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=192:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
	...['-loop', '0', GIF]
]);

const size = async (path: string) => `${((await stat(path)).size / 1e6).toFixed(2)} MB`;
console.log(`${MP4} ${await size(MP4)}, ${GIF} ${await size(GIF)}`);
