/**
 * @module Draws the 3D bed with three.js and moves its camera. It paints only when something changes,
 * never in a loop. Text is not drawn here: the component puts HTML over the canvas.
 */
import {
	BufferGeometry,
	ColorManagement,
	DoubleSide,
	Float32BufferAttribute,
	Group,
	LinearSRGBColorSpace,
	Mesh,
	MeshBasicMaterial,
	type Object3D,
	PerspectiveCamera,
	Points,
	PointsMaterial,
	Raycaster,
	Scene,
	Spherical,
	TOUCH,
	Vector2,
	Vector3,
	WebGLRenderer
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import {
	START_VIEW,
	toWorld,
	type BedSize,
	type StripPatch,
	type Surface,
	type Triangles
} from '../view-model/bed-3d.ts';
import type { Point } from '../../domain/types.ts';

/** Everything in the scene. */
export interface SceneContent {
	bed: BedSize;
	surface: Surface | null;
	/** Height pairs at the measured corners, from the reference plane to the surface. */
	posts: number[][];
	strips: StripPatch[];
	selected: string | null;
	hovered: string | null;
}

/** Where the camera is. */
export interface CameraView {
	azimuth: number;
	polar: number;
	/** 1 is the starting distance; less is closer. */
	distance: number;
}

const FIELD_OF_VIEW = 30;
/** The camera stays above the bed: at most this far from straight down, in radians. */
const MAX_POLAR = 1.35;
const MIN_POLAR = 0.05;
const NEAREST = 0.5;
const FARTHEST = 1.5;
const MAX_PIXEL_RATIO = 2;
const FADED = 0.3;
const PLANE = '#c0c5c9';
/** How far outside the bed its edge names sit, in mm. */
export const EDGE_ROOM = 14;
/** Share of the canvas the bed fills at the start. */
const FILL = 0.9;

/**
 * @param canvas - Where to draw.
 * @param context - Its WebGL 2 context.
 * @param painted - Called after every paint, so that labels can follow.
 * @returns The scene.
 */
export function createBedScene(
	canvas: HTMLCanvasElement,
	context: WebGL2RenderingContext,
	painted: () => void
) {
	// Colours are passed through untouched, so that they are exactly the 2D map's.
	ColorManagement.enabled = false;
	const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
	renderer.outputColorSpace = LinearSRGBColorSpace;
	const scene = new Scene();
	const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 20_000);
	const controls = new OrbitControls(camera, canvas);
	controls.enablePan = false;
	controls.minPolarAngle = MIN_POLAR;
	controls.maxPolarAngle = MAX_POLAR;
	// One finger is left to the page, so that it scrolls; two turn and zoom.
	controls.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE };
	canvas.style.touchAction = 'pan-x pan-y';
	const holdTwoFingers = (event: TouchEvent) => {
		if (event.touches.length > 1 && event.cancelable) event.preventDefault();
	};
	canvas.addEventListener('touchmove', holdTwoFingers, { passive: false });

	let content = new Group();
	let targets: Mesh[] = [];
	let fit = 1;
	const size = new Vector2(1, 1);

	const paint = () => {
		renderer.render(scene, camera);
		painted();
	};
	controls.addEventListener('change', paint);

	const spherical = () => new Spherical().setFromVector3(camera.position);
	const look = (radius: number, polar: number, azimuth: number) => {
		camera.position.setFromSphericalCoords(radius, polar, azimuth);
		camera.lookAt(0, 0, 0);
		controls.update();
		paint();
	};

	/** The distance at which the whole bed and its edge names are in view from the start. */
	function fitted(bed: BedSize): number {
		const { bedWidth, bedDepth } = bed;
		const outline = [
			[0, 0],
			[bedWidth, 0],
			[0, bedDepth],
			[bedWidth, bedDepth],
			[bedWidth / 2, -EDGE_ROOM],
			[-2 * EDGE_ROOM, bedDepth / 2]
		] as const;
		const probe = camera.clone();
		let distance = 2 * Math.max(bedWidth, bedDepth);
		// Perspective makes this not quite linear; it settles in a few rounds.
		for (let round = 0; round < 4; round++) {
			probe.position.setFromSphericalCoords(distance, START_VIEW.polar, START_VIEW.azimuth);
			probe.lookAt(0, 0, 0);
			probe.updateMatrixWorld();
			const reach = outline.flatMap((point) => {
				const { x, y } = new Vector3(...toWorld(bed, point, 0, 0)).project(probe);
				return [Math.abs(x), Math.abs(y)];
			});
			distance *= Math.max(...reach) / FILL;
		}
		return distance;
	}

	let shown: BedSize | null = null;
	function refit(bed: BedSize, keep: boolean) {
		const { radius, phi, theta } = spherical();
		const zoom = keep ? radius / fit : 1;
		fit = fitted(bed);
		controls.minDistance = NEAREST * fit;
		controls.maxDistance = FARTHEST * fit;
		if (keep) look(zoom * fit, phi, theta);
		else look(fit, START_VIEW.polar, START_VIEW.azimuth);
	}

	return {
		/** Replaces what is drawn. */
		show(next: SceneContent): void {
			const old = content;
			scene.remove(old);
			({ group: content, targets } = build(next));
			scene.add(content);
			const changed = shown?.bedWidth !== next.bed.bedWidth || shown.bedDepth !== next.bed.bedDepth;
			shown = next.bed;
			if (changed) refit(next.bed, false);
			else paint();
			// Only now: freeing the last user of a shader first would compile it again.
			release(old);
		},
		resize(width: number, height: number): void {
			size.set(width, height);
			renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
			renderer.setSize(width, height);
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			if (shown) refit(shown, true);
		},
		turn(azimuth: number, polar: number): void {
			const { radius, phi, theta } = spherical();
			look(radius, Math.min(MAX_POLAR, Math.max(MIN_POLAR, phi + polar)), theta + azimuth);
		},
		zoom(factor: number): void {
			const { radius, phi, theta } = spherical();
			look(Math.min(FARTHEST * fit, Math.max(NEAREST * fit, radius * factor)), phi, theta);
		},
		reset(): void {
			if (shown) refit(shown, false);
		},
		view(): CameraView {
			const { radius, phi, theta } = spherical();
			return { azimuth: theta, polar: phi, distance: radius / fit };
		},
		/** @returns The canvas position of a scene point in CSS px. */
		project([x, y, z]: readonly number[]): Point {
			const at = new Vector3(x, y, z).project(camera);
			return [((at.x + 1) / 2) * size.x, ((1 - at.y) / 2) * size.y];
		},
		/** @returns The topmost strip under a canvas position. */
		pick([x, y]: Point): string | null {
			const ray = new Raycaster();
			ray.setFromCamera(new Vector2((2 * x) / size.x - 1, 1 - (2 * y) / size.y), camera);
			const hits = ray.intersectObjects(targets, false).map((hit) => hit.object);
			return targets.findLast((target) => hits.includes(target))?.userData.key ?? null;
		},
		dispose(): void {
			canvas.removeEventListener('touchmove', holdTwoFingers);
			controls.dispose();
			release(content);
			renderer.dispose();
			// Frees the context now; a lost one is gone already, and asking again only warns.
			if (!context.isContextLost()) renderer.forceContextLoss();
		}
	};
}

function release(root: Object3D): void {
	root.traverse((object) => {
		if (!('geometry' in object)) return;
		const { geometry, material } = object as Mesh;
		geometry.dispose();
		for (const each of [material].flat()) each.dispose();
	});
}

interface LineStyle {
	width: number;
	colour?: string;
	opacity?: number;
	dashed?: boolean;
}

function line(
	positions: number[],
	{ width, colour = '#000', opacity = 1, dashed = false }: LineStyle
): Line2 {
	const material = new LineMaterial({
		color: colour,
		linewidth: width,
		opacity,
		transparent: true,
		depthWrite: false,
		dashed,
		dashSize: 6,
		gapSize: 3
	});
	const object = new Line2(new LineGeometry().setPositions(positions), material);
	if (dashed) object.computeLineDistances();
	return object;
}

function triangles(
	{ positions, indices }: Triangles,
	material: MeshBasicMaterial,
	colours?: number[]
): Mesh {
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
	if (colours) geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
	geometry.setIndex(indices);
	return new Mesh(geometry, material);
}

/** The bed's outline, its thicker front edge and the reference plane at height 0. */
function frame(group: Group, bed: BedSize): void {
	const { bedWidth, bedDepth } = bed;
	const corner = (x: number, y: number) => toWorld(bed, [x, y], 0, 0);
	const [a, b, c, d] = [
		corner(0, 0),
		corner(bedWidth, 0),
		corner(bedWidth, bedDepth),
		corner(0, bedDepth)
	];
	// Painted first and hidden by everything drawn later, so that it never tints the surface.
	const plane = triangles(
		{ positions: [a, b, c, d].flat(), indices: [0, 1, 2, 0, 2, 3] },
		new MeshBasicMaterial({ color: PLANE, depthTest: false, depthWrite: false, side: DoubleSide })
	);
	plane.renderOrder = -1;
	group.add(plane, line([a, b, c, d, a].flat(), { width: 1.5 }), line([...a, ...b], { width: 5 }));
}

function build({ bed, surface, posts, strips, selected, hovered }: SceneContent) {
	const group = new Group();
	const targets: Mesh[] = [];
	frame(group, bed);
	if (surface) {
		const material = new MeshBasicMaterial({
			vertexColors: true,
			side: DoubleSide,
			// Pushed back a little, so that lines and flat strips stay on top.
			polygonOffset: true,
			polygonOffsetFactor: 2,
			polygonOffsetUnits: 2
		});
		group.add(triangles(surface, material, surface.colours));
		for (const each of surface.lines) group.add(line(each, { width: 1, opacity: 0.3 }));
		const dots = new BufferGeometry();
		dots.setAttribute('position', new Float32BufferAttribute(surface.points, 3));
		group.add(
			new Points(dots, new PointsMaterial({ color: '#000', size: 2.5, sizeAttenuation: false }))
		);
	}
	for (const post of posts) group.add(line(post, { width: 2, opacity: 0.8 }));
	const chosen = strips.some((strip) => strip.key === selected);
	strips.forEach((strip, order) => {
		const faded = chosen && strip.key !== selected;
		const marked = strip.key === selected || strip.key === hovered;
		const fill = strip.next ? 0.7 : strip.placed ? 0.3 : 0.45;
		for (const layer of strip.layers) {
			const material = new MeshBasicMaterial({
				color: strip.colour,
				opacity: fill * (faded ? FADED : 1),
				transparent: true,
				depthWrite: false,
				side: DoubleSide
			});
			const sheet = triangles(layer, material);
			sheet.renderOrder = order + 1;
			sheet.userData.key = strip.key;
			targets.push(sheet);
			const edge = line(layer.outline, {
				width: marked || strip.next ? 4 : 2,
				colour: marked || strip.next ? '#000' : strip.colour,
				opacity: faded ? FADED : 1,
				dashed: strip.placed && !marked
			});
			edge.renderOrder = marked ? strips.length + 1 : order + 1;
			group.add(sheet, edge);
		}
	});
	return { group, targets };
}
