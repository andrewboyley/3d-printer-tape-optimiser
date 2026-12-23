// Draws every frame from the time HyperFrames seeks to, so that any frame can be rendered alone.
const { start, total, duration, view, captions, shots, clicks, verified, before, after } =
	window.DEMO;
const WINDOW = { width: 1504, height: 940 };
const px = WINDOW.width / view.width;
const CAMERA_MOVE = 0.8;
const CURSOR_MOVE = 0.55;

const $ = (id) => document.getElementById(id);
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const mix = (a, b, p) => a.map((value, i) => value + (b[i] - value) * p);
const fade = (t, from, to, length = 0.35) => clamp(Math.min(t - from, to - t) / length);

/** Where the camera rests for a shot: scale and offset, never showing past the window's edges. */
function framing({ zoom, box }) {
	const centre = box
		? [(box.x + box.width / 2) * px, (box.y + box.height / 2) * px]
		: [WINDOW.width / 2, WINDOW.height / 2];
	return [
		zoom,
		clamp(WINDOW.width / 2 - centre[0] * zoom, WINDOW.width * (1 - zoom), 0),
		clamp(WINDOW.height / 2 - centre[1] * zoom, WINDOW.height * (1 - zoom), 0)
	];
}

function camera(t) {
	let now = framing({ zoom: 1 });
	for (const [i, shot] of shots.entries()) {
		if (t < shot.at) break;
		const next = shots[i + 1]?.at ?? Infinity;
		const length = Math.min(CAMERA_MOVE, next - shot.at);
		now = mix(now, framing(shot), ease(clamp((t - shot.at) / length)));
	}
	return now;
}

function cursor(t) {
	let at = [view.width * 0.6, view.height * 0.7];
	for (const [i, click] of clicks.entries()) {
		const from = Math.max(click.at - CURSOR_MOVE, clicks[i - 1]?.at ?? 0);
		if (t < from) break;
		at = mix(at, [click.x, click.y], ease(clamp((t - from) / (click.at - from))));
	}
	return at.map((value) => value * px);
}

function draw(time) {
	const t = time - start;
	const [zoom, x, y] = camera(t);
	$('camera').style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;

	const [cx, cy] = cursor(t);
	// Counter-scaled, so that the cursor keeps its size while zooming.
	$('cursor').style.transform = `scale(${1 / zoom})`;
	$('cursor').style.transformOrigin = '0 0';
	$('cursor').style.left = `${cx}px`;
	$('cursor').style.top = `${cy}px`;

	const click = clicks.findLast((each) => t >= each.at && t < each.at + 0.45);
	const ripple = $('ripple').style;
	ripple.opacity = click ? 1 - (t - click.at) / 0.45 : 0;
	if (click) {
		ripple.left = `${click.x * px}px`;
		ripple.top = `${click.y * px}px`;
		ripple.transform = `scale(${(0.2 + (t - click.at) * 2) / zoom})`;
	}

	const index = captions.findLastIndex((caption) => t >= caption.at);
	const caption = captions[index];
	$('caption').textContent = caption?.text ?? '';
	$('caption').style.opacity = caption
		? fade(t, caption.at, captions[index + 1]?.at ?? duration, 0.25)
		: 0;

	$('result').innerHTML =
		`Flatness, peak to valley<br>${before.peak} mm → <b>${after.peak} mm</b><br>` +
		`RMS ${before.rms} mm → <b>${after.rms} mm</b>`;
	$('result').style.opacity = fade(t, verified + 0.6, duration + 1);

	$('intro').style.opacity = clamp((start - time) / 0.4);
	$('outro').style.opacity = clamp((time - start - duration) / 0.4);
}

// HyperFrames seeks "timelines" registered by composition id. This is the part of a paused GSAP
// timeline it needs, without GSAP or a CDN.
let current = 0;
const seek = (time) => {
	if (time === undefined) return current;
	current = clamp(time, 0, total);
	draw(current);
	return timeline;
};
const timeline = {
	duration: () => total,
	totalDuration: () => total,
	time: seek,
	totalTime: seek,
	seek,
	pause: () => timeline,
	play: () => timeline,
	paused: () => true,
	timeScale: () => timeline,
	getChildren: () => []
};
window.__timelines = window.__timelines || {};
window.__timelines.demo = timeline;
draw(0);
