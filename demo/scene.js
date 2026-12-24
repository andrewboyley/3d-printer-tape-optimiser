// Draws the frame at the time HyperFrames seeks to, from that time alone. Beat times are the
// `data-start` of the titles in index.html; data.js holds everything about the bed.
import {
	AmbientLight,
	BoxGeometry,
	BufferAttribute,
	BufferGeometry,
	CircleGeometry,
	ColorManagement,
	ConeGeometry,
	CylinderGeometry,
	DirectionalLight,
	DoubleSide,
	EdgesGeometry,
	Group,
	InstancedMesh,
	LinearSRGBColorSpace,
	LineBasicMaterial,
	LineSegments,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	MeshLambertMaterial,
	PerspectiveCamera,
	PlaneGeometry,
	Scene,
	ShaderMaterial,
	Vector3,
	WebGLRenderer
} from 'three';

const { bed, samples, points, columns, scale, surfaces, gaps, strips, placedColour } = window.DEMO;
/** How many times taller than real the heights are drawn. */
const EXAGGERATION = 250;
/** Drawn thickness of one layer of tape, of the sheet, and the gap between base and sheet, mm. */
const LAYER = 2;
const SHEET = 4;
/** How far the sheet slides to the right to come off. */
const AWAY = 620;
/** Where the sheet rests above the base: high enough that its deepest dip clears the tallest stack. */
const REST =
	EXAGGERATION * -Math.min(...surfaces.flat()) +
	LAYER * (1 + Math.max(...strips.flatMap((strip) => strip.levels))) +
	SHEET;
/** Colour steps on each side of zero: flat bands survive a GIF's palette. */
const BANDS = 6;

const $ = (id) => document.getElementById(id);
const starts = (id) => Number($(id).dataset.start);
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** 0 to 1 over `length` seconds from `from`, easing both ways. */
const ramp = (t, from, length) => {
	const p = clamp((t - from) / length);
	return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
};

ColorManagement.enabled = false;
const renderer = new WebGLRenderer({
	canvas: $('bed'),
	antialias: true,
	alpha: true,
	preserveDrawingBuffer: true
});
renderer.outputColorSpace = LinearSRGBColorSpace;
renderer.setSize(1920, 1080, false);
const scene = new Scene();
const camera = new PerspectiveCamera(18, 1920 / 1080, 10, 5000);
const [azimuth, elevation, distance] = [-0.24, 0.66, 1075];
camera.position.set(
	distance * Math.cos(elevation) * Math.sin(azimuth),
	distance * Math.sin(elevation),
	distance * Math.cos(elevation) * Math.cos(azimuth)
);
camera.lookAt(0, 30, 0);
scene.add(new AmbientLight(0xffffff, 2.2));
const sun = new DirectionalLight(0xffffff, 1.2);
sun.position.set(-1, 2, 1);
scene.add(sun);

/** Bed mm to scene: x to the right, the back of the bed away from the camera. */
const at = (x, y, height = 0) => new Vector3(x - bed.width / 2, height, bed.depth / 2 - y);
const lines = (geometry, color) =>
	new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color }));

// The base the sheet sits on; tape goes on it.
const base = new Mesh(
	new BoxGeometry(bed.width + 6, 14, bed.depth + 6),
	new MeshLambertMaterial({ color: '#4a5057' })
);
base.position.y = -7;
scene.add(base);

// The sheet: a height field drawn with the app's blue, white and red, and the probe grid on it.
const uniforms = { showGrid: { value: 0 } };
const surface = new PlaneGeometry(bed.width, bed.depth, samples - 1, samples - 1);
const [px0, px1] = [points[0][0], points.at(-1)[0]];
const [py0, py1] = [points[0][1], points.at(-1)[1]];
const heights = new Float32Array(samples * samples);
const spots = surface.getAttribute('position');
const bedAt = new Float32Array(samples * samples * 2);
for (let i = 0; i < samples * samples; i++) {
	const x = ((i % samples) / (samples - 1)) * bed.width;
	const y = (Math.floor(i / samples) / (samples - 1)) * bed.depth;
	spots.setXYZ(i, x - bed.width / 2, 0, bed.depth / 2 - y);
	bedAt.set([x, y], i * 2);
}
// PlaneGeometry winds for a front-to-back row order; ours is flipped, hence DoubleSide.
surface.setAttribute('height', new BufferAttribute(heights, 1));
surface.setAttribute('bed', new BufferAttribute(bedAt, 2));
const heat = new ShaderMaterial({
	side: DoubleSide,
	uniforms,
	vertexShader: `
		attribute float height;
		attribute vec2 bed;
		varying float vHeight;
		varying vec2 vBed;
		varying vec3 vView;
		void main() {
			vHeight = height;
			vBed = bed;
			vec4 view = modelViewMatrix * vec4(position, 1.0);
			vView = view.xyz;
			gl_Position = projectionMatrix * view;
		}`,
	fragmentShader: `
		uniform float showGrid;
		varying float vHeight;
		varying vec2 vBed;
		varying vec3 vView;
		void main() {
			float t = clamp(vHeight / ${scale.toFixed(6)}, -1.0, 1.0);
			float band = floor(abs(t) * ${BANDS}.0 + 0.5) / ${BANDS}.0;
			vec3 colour = mix(vec3(0.93, 0.93, 0.92), t < 0.0 ? vec3(0.13, 0.32, 0.86) : vec3(0.86, 0.16, 0.14), band);
			vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
			if (normal.z < 0.0) normal = -normal;
			float light = dot(normal, normalize(vec3(-0.45, 0.6, 0.65)));
			colour *= 0.68 + 0.4 * clamp(light, 0.0, 1.0);
			vec2 cell = (vBed - vec2(${px0.toFixed(1)}, ${py0.toFixed(1)})) / vec2(${((px1 - px0) / (columns - 1)).toFixed(4)}, ${((py1 - py0) / (points.length / columns - 1)).toFixed(4)});
			vec2 off = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
			float line = 1.0 - clamp(min(off.x, off.y) - 0.3, 0.0, 1.0);
			colour = mix(colour, vec3(0.11, 0.12, 0.13), line * (0.16 + 0.3 * showGrid));
			gl_FragColor = vec4(colour, 1.0);
		}`
});
const sheet = new Group();
sheet.add(new Mesh(surface, heat));
// The sheet's four edges, as a wall of its thickness.
const edge = [];
for (let i = 0; i < samples; i++) edge.push(i);
for (let j = 1; j < samples; j++) edge.push(j * samples + samples - 1);
for (let i = samples - 2; i >= 0; i--) edge.push((samples - 1) * samples + i);
for (let j = samples - 2; j >= 0; j--) edge.push(j * samples);
const wall = new BufferGeometry();
const wallSpots = new Float32Array(edge.length * 6);
wall.setAttribute('position', new BufferAttribute(wallSpots, 3));
wall.setIndex(
	edge.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2])
);
sheet.add(new Mesh(wall, new MeshBasicMaterial({ color: '#2b2f34', side: DoubleSide })));
scene.add(sheet);

// The points the probe touches, and the probe itself.
const dots = new InstancedMesh(
	new CircleGeometry(2.1, 16).rotateX(-Math.PI / 2),
	new MeshBasicMaterial({ color: '#111315' }),
	points.length
);
dots.frustumCulled = false;
sheet.add(dots);
const probe = new Group();
const steel = new MeshLambertMaterial({ color: '#8d949c' });
const tip = new Mesh(new ConeGeometry(6, 14, 24).rotateX(Math.PI), steel);
tip.position.y = 7;
const body = new Mesh(new CylinderGeometry(9, 9, 34, 24), steel);
body.position.y = 31;
probe.add(tip, body);
sheet.add(probe);
// Back and forth, row by row, as a printer does.
const route = points.map((_, i) => {
	const row = Math.floor(i / columns);
	return row % 2 ? row * columns + columns - 1 - (i % columns) : i;
});

/** One object per strip: a tape slab per layer, a planned outline, and its number. */
const tape = strips.map((strip) => {
	const size = [strip.x1 - strip.x0, strip.y1 - strip.y0];
	const centre = [(strip.x0 + strip.x1) / 2, (strip.y0 + strip.y1) / 2];
	const layers = strip.levels.map((level) => {
		const geometry = new BoxGeometry(size[0], LAYER, size[1]);
		const material = new MeshLambertMaterial({ color: strip.colour });
		const mesh = new Mesh(geometry, material);
		mesh.add(lines(geometry, '#ffffff'));
		mesh.position.copy(at(...centre, level * LAYER + LAYER / 2));
		scene.add(mesh);
		return mesh;
	});
	const top = Math.max(...strip.levels) * LAYER + LAYER + 0.6;
	const outline = lines(new PlaneGeometry(...size).rotateX(-Math.PI / 2), strip.colour);
	outline.position.copy(at(...centre, top));
	const ghost = new Mesh(
		new PlaneGeometry(...size).rotateX(-Math.PI / 2),
		new MeshBasicMaterial({
			color: strip.colour,
			transparent: true,
			opacity: 0.55,
			depthWrite: false
		})
	);
	outline.add(ghost);
	scene.add(outline);
	const badge = document.createElement('div');
	badge.className = 'badge';
	badge.style.background = strip.colour;
	// Dark numbers on the palette's light colours, where white would not read.
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(strip.colour.slice(i, i + 2), 16));
	if (0.299 * r + 0.587 * g + 0.114 * b > 140) badge.style.color = '#1d1f21';
	$('badges').append(badge);
	return { ...strip, layers, outline, badge, top };
});

const toScreen = (vector) => {
	const p = vector.clone().project(camera);
	return [((p.x + 1) / 2) * 1920, ((1 - p.y) / 2) * 1080];
};
camera.updateMatrixWorld();
// Each number sits where its strip can be seen and is furthest from the others of its round.
const FRACTIONS = [0.5, 0.3, 0.7, 0.1, 0.9];
for (const [index, strip] of tape.entries()) {
	const taken = tape.slice(0, index).filter((each) => each.round === strip.round);
	const covering = tape.slice(index + 1).filter((each) => each.round === strip.round);
	const score = ([x, y]) => {
		const [p, q] = toScreen(at(x, y, strip.top));
		const room = Math.min(
			150,
			...taken.map(({ spot }) => Math.hypot((p - spot[0]) / 1.3, q - spot[1]))
		);
		const seen = !covering.some((o) => x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1);
		return room + (seen && room > 90 ? 1000 : 0);
	};
	const places = FRACTIONS.flatMap((u) =>
		FRACTIONS.map((v) => [
			strip.x0 + u * (strip.x1 - strip.x0),
			strip.y0 + v * (strip.y1 - strip.y0)
		])
	);
	const best = places.reduce((found, place) => (score(place) > score(found) ? place : found));
	strip.spot = toScreen(at(...best, strip.top));
}

const matrix = new Matrix4();
function drawSheet(from, to, mix, lift) {
	for (let i = 0; i < heights.length; i++) {
		heights[i] = surfaces[from][i] + (surfaces[to][i] - surfaces[from][i]) * mix;
		spots.setY(i, heights[i] * EXAGGERATION);
	}
	surface.attributes.height.needsUpdate = true;
	spots.needsUpdate = true;
	edge.forEach((vertex, i) => {
		const [x, y, z] = [spots.getX(vertex), spots.getY(vertex), spots.getZ(vertex)];
		wallSpots.set([x, y, z, x, y - SHEET, z], i * 6);
	});
	wall.attributes.position.needsUpdate = true;
	// Up off the tape first, then out of the picture: never across the titles.
	sheet.position.set(clamp((lift - 0.15) / 0.85) * AWAY, REST + Math.min(lift / 0.3, 1) * 40, 0);
	sheet.visible = lift < 0.999;
}

/** Height of the drawn surface at a bed position, from the nearest sample. */
const heightAt = ([x, y]) =>
	heights[
		Math.round((y / bed.depth) * (samples - 1)) * samples +
			Math.round((x / bed.width) * (samples - 1))
	] * EXAGGERATION;

function drawProbe(t) {
	const [measure, verify] = [starts('measure'), starts('verify')];
	// The full sweep the first time, a quick one to verify.
	const sweeping = t < verify ? [measure + 0.2, 2.5] : [verify + 1.7, 1.1];
	const done = clamp((t - sweeping[0]) / sweeping[1]) * points.length;
	const shown =
		(t >= measure && t < starts('plan')) || (t >= verify + 1.7 && t < starts('more'))
			? Math.ceil(done)
			: 0;
	route.forEach((index, i) => {
		const point = points[index];
		matrix.makeTranslation(at(...point, heightAt(point) + 0.8));
		if (i >= shown) matrix.scale(new Vector3(0, 0, 0));
		dots.setMatrixAt(i, matrix);
	});
	dots.instanceMatrix.needsUpdate = true;
	probe.visible = done > 0 && done < points.length;
	if (probe.visible) {
		const point = points[route[Math.floor(done)]];
		probe.position.copy(at(...point, heightAt(point) + 3 + 14 * Math.abs((done % 1) - 0.5)));
	}
}

/** When a strip is planned (outline) and when it is stuck (slab). */
function times(strip) {
	const i = tape.filter((each) => each.round === strip.round).indexOf(strip);
	return strip.round === 0
		? [starts('plan') + 0.8 + i * 0.22, starts('place') + 0.2 + i * 0.65]
		: [starts('more') + 0.6 + i * 0.12, starts('more') + 1.4 + i * 0.42];
}

function drawTape(t, lift, warp) {
	for (const strip of tape) {
		const [planned, stuck] = times(strip);
		const down = ramp(t, stuck, 0.35);
		// Earlier strips turn the app's "placed" green once the next round starts.
		const old = strip.round === 0 && t >= starts('more');
		strip.layers.forEach((layer, i) => {
			layer.visible = t >= stuck && warp < 1;
			layer.material.color.set(old ? placedColour : strip.colour);
			const rest = strip.levels[i] * LAYER + LAYER / 2;
			// Sinking into the base takes the tape away again, for the loop.
			layer.position.y = rest + (1 - down) * (45 + i * 12) - warp * (rest + LAYER);
		});
		strip.outline.visible = t >= planned && t < stuck + 0.3;
		const listed = strip.round === 0 ? t < starts('more') : true;
		const { badge } = strip;
		badge.style.display = t >= planned && listed && lift > 0.97 ? 'block' : 'none';
		const layered = strip.levels.length > 1 ? ` ×${strip.levels.length}` : '';
		badge.textContent = `${strip.number}${layered}`;
		const pop = 0.6 + 0.4 * ramp(t, planned, 0.2);
		badge.style.transform = `translate(${strip.spot[0]}px, ${strip.spot[1]}px) translate(-50%, -50%) scale(${pop})`;
	}
}

function draw(t) {
	const [plan, verify, more, result, end] = ['plan', 'verify', 'more', 'result', 'end'].map(starts);
	// The sheet comes off to be taped, goes back, and settles onto the tape.
	const lift =
		ramp(t, plan, 0.8) - ramp(t, verify, 0.8) + ramp(t, more, 0.6) - ramp(t, result, 0.8);
	const warp = ramp(t, starts('again'), 0.8);
	if (warp > 0) drawSheet(2, 0, warp, 0);
	else if (t < result) drawSheet(0, 1, ramp(t, verify + 0.8, 0.8), lift);
	else drawSheet(1, 2, ramp(t, result + 0.8, 0.8), lift);
	uniforms.showGrid.value = ramp(t, starts('measure'), 0.3) - ramp(t, plan, 0.3);
	drawProbe(t);
	drawTape(t, lift, warp);
	renderer.render(scene, camera);

	// The bed makes room for the end card's three lines, and takes it back for the loop.
	const card = ramp(t, end - 0.5, 0.6) - ramp(t, starts('again'), 0.8);
	$('stage').style.transform = `translateY(${card * 190}px) scale(${1 - card * 0.34})`;

	// Titles rise into place; the first is already there.
	for (const title of document.querySelectorAll('.title')) {
		const p = title.id === 'hook' ? 1 : ramp(t, Number(title.dataset.start), 0.25);
		title.style.translate = `0 ${(1 - p) * 30}px`;
		title.style.opacity = p;
	}

	const measured = t >= result + 1.2 ? 2 : t >= verify + 2.8 ? 1 : 0;
	const shown = t >= starts('measure') + 2.7 && t < end - 0.5;
	$('gap').style.opacity = shown ? 1 : 0;
	$('gap').querySelector('b').textContent = `${gaps[measured]} mm`;
}

$('note').textContent = `Heights ×${EXAGGERATION}, simulated`;
window.addEventListener('hf-seek', (event) => draw(event.detail.time));
draw(0);
