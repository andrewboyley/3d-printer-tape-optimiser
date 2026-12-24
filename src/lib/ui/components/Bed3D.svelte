<!--
	@component The bed in three dimensions, loaded only when first opened (it brings three.js). Shows
	what the 2D map shows, with heights drawn many times taller. Props: `onback`, returns to 2D.

	The canvas's `data-*` attributes mirror what is painted, for the browser test: WebGL cannot be
	queried.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { devicePixelRatio } from 'svelte/reactivity/window';
	import type { Point } from '../../domain/types.ts';
	import { createBedScene, EDGE_ROOM } from '../canvas/bed-scene.ts';
	import {
		badgeAt,
		exaggeration,
		extremesOf,
		spreadLabels,
		stripPatches,
		surfaceOf,
		toWorld
	} from '../view-model/bed-3d.ts';
	import { heightMapOf, signedHeight } from '../view-model/height-map.ts';
	import { mapLayout } from '../view-model/map-geometry.ts';
	import { paintOrder, stackingOrder } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';
	import MapLegend from './MapLegend.svelte';
	import StripTip from './StripTip.svelte';

	let { onback }: { onback: () => void } = $props();

	const { app, map } = useUi();
	/** How far a click may wander before it counts as a drag. */
	const CLICK_SLOP = 5;
	const TURN = Math.PI / 12;
	const TILT = Math.PI / 18;
	const ZOOM = 1.2;
	/** Half the extra width of a height or edge label, in px. */
	const WIDE = 24;
	/** Middle of the exaggeration note, from the top, in px. */
	const FACTOR_ROW = 16;
	/** Below this width in px the card counts as narrow. */
	const NARROW = 500;

	let scene = $state.raw<ReturnType<typeof createBedScene> | null>(null);
	let failure = $state<'missing' | 'lost' | null>(null);
	let attempt = $state(0);
	/** Counts paints; labels are placed again after each. */
	let frame = $state(0);
	let boxWidth = $state(0);
	let windowWidth = $state(0);
	let windowHeight = $state(0);
	let pointer = $state.raw<Point | null>(null);
	let showStrips = $state(true);
	let pressed: Point | null = null;

	const bed = $derived(app.session.settings);
	const heights = $derived(map.heights);
	// From the last measurement alone, so that placed and planned tape are seen to flatten the bed.
	const factor = $derived(
		exaggeration(heightMapOf(app.session, 'measured')?.scale ?? 0, app.session.settings)
	);
	const surface = $derived(heights && surfaceOf(heights, bed, factor));
	const patches = $derived(stripPatches(map.shown, heights, bed, factor, map.next));
	const pending = $derived(app.session.placed.some((piece) => piece.pending));
	// Hidden strips still show while selected or pointed at in the list.
	const strips = $derived(
		patches.filter(
			(strip) => showStrips || strip.key === map.selected?.key || strip.key === map.hovered
		)
	);
	const extremes = $derived(heights && extremesOf(heights));
	// No taller than the 2D map, and wide rather than square: the bed is seen at a slant.
	const height = $derived(
		Math.round(
			Math.min(
				mapLayout(bed, boxWidth, { width: windowWidth, height: windowHeight }).height,
				boxWidth * (boxWidth < NARROW ? 0.85 : 0.7)
			)
		)
	);
	const selected = $derived(map.selected?.key ?? null);
	const posts = $derived.by(() => {
		if (!heights) return [];
		const { x0, x1, y0, y1, columns, rows } = heights.grid;
		return [
			[x0, y0, 0],
			[x1, y0, columns - 1],
			[x0, y1, (rows - 1) * columns],
			[x1, y1, rows * columns - 1]
		].map(([x, y, i]) => [
			...toWorld(bed, [x, y], 0, factor),
			...toWorld(bed, [x, y], heights.values[i], factor)
		]);
	});

	/** Where the HTML over the canvas goes. */
	const overlay = $derived.by(() => {
		if (!scene || !frame) return null;
		const at = (x: number, y: number, z = 0) => scene!.project(toWorld(bed, [x, y], z, factor));
		const stage = { width: boxWidth, height };
		// A label whose spot is out of the picture would point somewhere else if it were kept in.
		const seen = ([x, y]: Point) => x >= 0 && y >= 0 && x <= stage.width && y <= stage.height;
		const edges = [
			{
				name: 'front',
				text: 'FRONT (you)',
				at: at(bed.bedWidth / 2, -EDGE_ROOM),
				from: at(bed.bedWidth / 2, 0)
			},
			{
				name: 'left',
				text: 'LEFT',
				at: at(-EDGE_ROOM, bed.bedDepth / 2),
				from: at(0, bed.bedDepth / 2)
			}
		].filter((edge) => seen(edge.from));
		const spots = extremes?.spots;
		const corners = extremes?.spots
			? extremes.corners.map((corner) => ({ ...corner, name: 'corner' }))
			: [];
		// A lowest or highest spot in a corner already has that corner's number.
		const inside = (['low', 'high'] as const).flatMap((name) => {
			const spot = spots?.[name];
			return spot && !corners.some((corner) => corner.value === spot.value)
				? [{ ...spot, name }]
				: [];
		});
		const marks = [...corners, ...inside]
			.map(({ name, value, at: [x, y] }) => ({
				key: `${name} ${x} ${y}`,
				name,
				low: value < 0,
				text: (name === 'corner' ? '' : `${name} `) + signedHeight(value),
				at: at(x, y, value)
			}))
			.filter((mark) => seen(mark.at));
		// Where numbers overlap too much to read, a selection leaves only its own and the pointed one.
		const only = boxWidth < NARROW && selected;
		const shown = strips
			.map((strip) => ({ ...strip, from: scene!.project(strip.label) }))
			.filter(
				(strip) =>
					seen(strip.from) && (!only || strip.key === selected || strip.key === map.hovered)
			);
		// The names and heights matter most: the strip numbers move out of their way. These labels are
		// wider than a number, so their ends are kept clear too.
		const wide = ([x, y]: Point, reach = WIDE): Point[] => [
			[x - reach, y],
			[x, y],
			[x + reach, y]
		];
		const numbers = spreadLabels(
			shown.map((strip) => strip.from),
			[
				// The front edge has the longest name; the factor sits in the top left corner.
				...edges.flatMap((edge) => wide(edge.at, edge.name === 'front' ? 2 * WIDE : WIDE)),
				...marks.flatMap((mark) => wide(mark.at)),
				...wide([2 * WIDE, FACTOR_ROW]),
				...wide([5 * WIDE, FACTOR_ROW])
			],
			stage
		);
		const placed = new Map(shown.map((strip, i) => [strip.key, { ...strip, at: numbers[i] }]));
		// The selected and then the highlighted number on top, as on the 2D map.
		const badges = paintOrder(stackingOrder(map.shown), selected, map.hovered).flatMap(
			({ key }) => placed.get(key) ?? []
		);
		return {
			edges,
			strips: badges,
			spots: marks,
			view: scene.view()
		};
	});
	const hovered = $derived(app.groups.all.find((group) => group.key === map.hovered));
	const tip = $derived(pointer && hovered ? map.figures(hovered) : null);

	const start = (canvas: HTMLCanvasElement) => {
		const context = canvas.getContext('webgl2', { antialias: true });
		if (!context) {
			failure = 'missing';
			return;
		}
		const lost = () => (failure = 'lost');
		canvas.addEventListener('webglcontextlost', lost);
		let made: ReturnType<typeof createBedScene>;
		try {
			made = createBedScene(canvas, context, () => {
				// Painting happens inside effects, which must not come to depend on the counter.
				frame = untrack(() => frame) + 1;
			});
		} catch {
			failure = 'missing';
			return;
		}
		scene = made;
		return () => {
			canvas.removeEventListener('webglcontextlost', lost);
			scene = null;
			map.hovered = null;
			made.dispose();
		};
	};

	$effect(() => {
		if (scene && boxWidth) scene.resize(boxWidth, height, devicePixelRatio.current);
	});

	$effect(() => {
		scene?.show({
			bed: { bedWidth: bed.bedWidth, bedDepth: bed.bedDepth },
			surface,
			posts,
			strips,
			selected,
			hovered: map.hovered
		});
	});

	const position = (event: MouseEvent): Point => {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top];
	};

	const stripUnder = (at: Point) => badgeAt(overlay?.strips ?? [], at) ?? scene?.pick(at) ?? null;

	function move(event: PointerEvent) {
		if (event.pointerType !== 'mouse' || !scene) return;
		pointer = position(event);
		map.hovered = event.buttons ? null : stripUnder(pointer);
	}

	function leave() {
		pointer = null;
		map.hovered = null;
	}

	/** The end of a drag is a click too; only a still one selects. */
	function click(event: MouseEvent) {
		const at = position(event);
		if (!scene || (pressed && Math.hypot(at[0] - pressed[0], at[1] - pressed[1]) > CLICK_SLOP))
			return;
		map.toggle(stripUnder(at));
	}

	const BUTTONS = [
		['⟲', 'Turn left', () => scene?.turn(-TURN, 0)],
		['⟳', 'Turn right', () => scene?.turn(TURN, 0)],
		['▲', 'Tilt: look from higher up', () => scene?.turn(0, -TILT)],
		['▼', 'Tilt: look from lower down', () => scene?.turn(0, TILT)],
		['+', 'Zoom in', () => scene?.zoom(1 / ZOOM)],
		['−', 'Zoom out', () => scene?.zoom(ZOOM)]
	] as const;

	/** Centres a label on a point, but never lets it stick out of the stage. */
	const place = ([x, y]: Point) =>
		`translate(clamp(0px, calc(${x}px - 50%), calc(${boxWidth}px - 100%)), ` +
		`clamp(0px, calc(${y}px - 50%), calc(${height}px - 100%)))`;
</script>

<svelte:window bind:innerWidth={windowWidth} bind:innerHeight={windowHeight} />

<div class="bed3d" bind:clientWidth={boxWidth}>
	{#if failure}
		<div class="failure" role="alert">
			<p>
				{failure === 'missing'
					? 'This browser cannot show the 3D view: WebGL is switched off or not available.'
					: 'The 3D view stopped: the browser took back the graphics memory.'}
				The 2D map shows the same heights and strips.
			</p>
			{#if failure === 'lost'}
				<button
					title="Draws the 3D view again"
					onclick={() => {
						failure = null;
						attempt++;
					}}
				>
					Try again
				</button>
			{/if}
			<button title="Shows the flat map again" onclick={onback}>Back to 2D</button>
		</div>
	{:else}
		<div class="stage" style:height="{height}px">
			{#key attempt}
				<!-- Turned with the buttons below; arrow keys step through strips for the whole page. -->
				<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
				<canvas
					id="bed3d"
					role="img"
					aria-label="3D view of the bed. {extremes?.text ??
						'No heights yet.'} The 2D map and the strip list have the same information."
					title={hovered
						? undefined
						: 'Drag to turn, scroll to zoom, click a strip to select it; arrow keys step through strips'}
					data-ready={overlay ? '' : undefined}
					data-view={overlay &&
						[overlay.view.azimuth, overlay.view.polar, overlay.view.distance]
							.map((value) => value.toFixed(2))
							.join()}
					data-mode={map.mode}
					data-factor={factor}
					data-surface={surface ? surface.positions.length / 3 : 0}
					data-selected={selected}
					data-hovered={map.hovered}
					data-next={strips.find((strip) => strip.next)?.text}
					data-levels={strips.map((strip) => `${strip.text}:${strip.levels.join('+')}`).join()}
					style:cursor={hovered && pointer ? 'pointer' : 'grab'}
					{@attach start}
					onpointerdown={(event) => (pressed = position(event))}
					onpointermove={move}
					onpointerleave={leave}
					onclick={click}
				></canvas>
			{/key}
			{#if overlay}
				<div class="over">
					<!-- Ties a number that had to move aside to its strip. -->
					<svg width="100%" height="100%">
						{#each overlay.strips as { key, at, from } (key)}
							{#if at !== from && Math.hypot(at[0] - from[0], at[1] - from[1]) > 1}
								<line x1={from[0]} y1={from[1]} x2={at[0]} y2={at[1]} />
								<circle cx={from[0]} cy={from[1]} r="2.5" />
							{/if}
						{/each}
					</svg>
					{#each overlay.edges as edge (edge.name)}
						<span class="edge {edge.name}" style:transform={place(edge.at)}>{edge.text}</span>
					{/each}
					{#each overlay.spots as spot (spot.key)}
						<span
							class={['spot', spot.low ? 'low' : 'high', spot.name === 'corner' && 'corner']}
							style:transform={place(spot.at)}
						>
							{spot.text}
						</span>
					{/each}
					{#each overlay.strips as strip (strip.key)}
						<span
							class={[
								'number',
								strip.placed && 'placed',
								strip.key === selected && 'chosen',
								strip.key === map.hovered && 'hi',
								selected && strip.key !== selected && 'faded'
							]}
							style:--c={strip.colour}
							style:transform={place(strip.at)}
						>
							{strip.text}
						</span>
					{/each}
				</div>
			{/if}
			{#if heights}
				<span class="factor">Heights shown {factor}× taller</span>
			{:else}
				<p class="empty">{app.tracker.emptyMap}</p>
			{/if}
			{#if tip && hovered && pointer}
				<StripTip
					{tip}
					colour={hovered.colour}
					x={pointer[0]}
					y={pointer[1]}
					width={boxWidth}
					{height}
				/>
			{/if}
		</div>
		<div class="camera" role="group" aria-label="3D camera">
			{#each BUTTONS as [text, title, act] (title)}
				<button {title} aria-label={title} onclick={act}>{text}</button>
			{/each}
			<button title="Back to the view from the front" onclick={() => scene?.reset()}>
				Reset view
			</button>
			{#if app.groups.all.length}
				<label title="Hide the strips to see the bed's shape; a selected strip stays visible">
					<input
						type="checkbox"
						checked={showStrips}
						onchange={(event) => (showStrips = event.currentTarget.checked)}
					/>
					Strips
				</label>
			{/if}
		</div>
		<p class="hint muted">
			<span class="mouse">Drag to turn, scroll to zoom.</span>
			<span class="touch">Two fingers turn and zoom; one finger scrolls the page.</span>
		</p>
		{#if extremes}<p id="extremes">{extremes.text}</p>{/if}
		{#if app.groups.all.length && showStrips}
			<p class="hint muted">
				{#if app.groups.planned.length}
					{#if heights?.planned}
						Planned strips lie flat: these predicted heights already include them.
					{:else if map.mode === 'placed'}
						The next strip floats just above the bed; the other planned strips are hidden.
					{:else}
						Planned strips float just above the bed, one step per layer (gaps not to scale).
					{/if}
				{/if}
				{#if app.groups.placed.length && heights}
					{#if !pending}
						Placed strips lie flat: the surface already includes them.
					{:else if map.mode === 'measured'}
						Placed strips lie flat. The heights are as measured, without the tape placed since.
					{:else}
						Placed strips lie flat: the surface already includes them (estimated until you measure
						again).
					{/if}
				{/if}
			</p>
		{/if}
		<MapLegend scale={heights?.scale ?? null} />
	{/if}
</div>

<style>
	.stage {
		position: relative;
		overflow: hidden;
		border-radius: 6px;
		background: #d5dadd;
	}
	canvas {
		display: block;
	}
	/* Its own layer: the raised labels in it stay below the message and the tooltip. */
	.over {
		position: absolute;
		z-index: 0;
		inset: 0;
		pointer-events: none;
	}
	.over > * {
		position: absolute;
		top: 0;
		left: 0;
		white-space: nowrap;
	}
	line {
		stroke: #000;
		stroke-width: 1;
	}
	.spot {
		z-index: 2;
	}
	.edge {
		font-weight: bold;
		font-size: 12px;
		letter-spacing: 0.05em;
		background: #d5dadd;
		border-radius: 3px;
		padding: 0 3px;
		z-index: 2;
	}
	.spot {
		font-size: 12px;
		font-weight: bold;
		color: #fff;
		border: 1px solid #fff;
		border-radius: 4px;
		padding: 0 5px;
	}
	.spot.low {
		background: #00c;
	}
	.spot.high {
		background: #b00;
	}
	.spot.corner {
		font-size: 11px;
		border-radius: 8px;
	}
	.number {
		min-width: 22px;
		height: 22px;
		padding: 0 5px;
		border: 2px solid #fff;
		border-radius: 11px;
		background: var(--c);
		color: #fff;
		font-weight: bold;
		font-size: 13px;
		line-height: 18px;
		text-align: center;
	}
	.number.placed {
		border-color: var(--c);
		background: #fff;
		color: #264;
	}
	.number.chosen,
	.number.hi {
		outline: 3px solid #000;
	}
	.number.faded {
		opacity: 0.45;
	}
	.factor {
		position: absolute;
		top: 6px;
		left: 8px;
		font-size: 12px;
		background: #fff;
		border-radius: 4px;
		padding: 1px 7px;
		pointer-events: none;
	}
	.empty {
		position: absolute;
		inset: 40% 12% auto;
		text-align: center;
		background: #fff;
		border-radius: 6px;
		padding: 8px;
		pointer-events: none;
	}
	.camera {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 4px;
		margin-top: 6px;
	}
	.camera label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin: 0 0 0 8px;
	}
	.camera button {
		margin: 0;
		min-width: 34px;
	}
	@media (pointer: coarse) {
		.camera button {
			min-width: 44px;
		}
	}
	p {
		margin: 4px 0;
		text-align: center;
	}
	.hint {
		font-size: 0.75rem;
	}
	.touch {
		display: none;
	}
	@media (pointer: coarse) {
		.mouse {
			display: none;
		}
		.touch {
			display: inline;
		}
	}
	.failure {
		padding: 24px 8px;
		text-align: center;
	}
	/* The 3D view has no screws and no probe reach to explain. */
	.bed3d :global(#legend li:has(.reach)),
	.bed3d :global(#legend li:has(.screw)) {
		display: none;
	}
</style>
