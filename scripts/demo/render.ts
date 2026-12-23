/**
 * @module Puts `demo/build/` (see record.ts) into the composition in `demo/`, lints it, renders it
 * locally with HyperFrames and makes the README's GIF from the result.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, readFile, stat, writeFile } from 'node:fs/promises';

const HYPERFRAMES = 'hyperframes@0.10.58';
const TITLE = 2.5;
const OUTRO = 3.5;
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

const events = JSON.parse(await readFile(`${BUILD}/events.json`, 'utf8'));
const total = TITLE + events.duration + OUTRO;
const html = (await readFile('demo/template.html', 'utf8'))
	.replaceAll('{{total}}', total.toFixed(2))
	.replaceAll('{{title}}', String(TITLE))
	.replaceAll('{{footage}}', events.duration.toFixed(2))
	.replace('{{events}}', JSON.stringify({ ...events, start: TITLE, total }));
await writeFile(`${BUILD}/index.html`, html);
await copyFile('demo/composition.js', `${BUILD}/composition.js`);

const hyperframes = (...args: string[]) => run('pnpm', ['dlx', HYPERFRAMES, ...args]);
hyperframes('lint', BUILD);
const began = Date.now();
hyperframes(
	'render',
	BUILD,
	'--output',
	`${process.cwd()}/${MP4}`,
	'--fps',
	'30',
	'--quality',
	'standard'
);
const seconds = (Date.now() - began) / 1000;

// The GIF is smaller and slower in frames than the video, and skips the title card.
run('ffmpeg', [
	...['-y', '-loglevel', 'error', '-ss', String(TITLE - 0.3), '-i', MP4],
	'-filter_complex',
	'fps=7,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
	GIF
]);
const size = async (path: string) => `${((await stat(path)).size / 1e6).toFixed(2)} MB`;
console.log(
	`${total.toFixed(1)} s video, rendered in ${seconds.toFixed(0)} s: ${MP4} ${await size(MP4)}, ${GIF} ${await size(GIF)}`
);
