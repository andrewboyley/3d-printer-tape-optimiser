<!--
	@component The map canvas: hover readout and tooltip, strip selection by click and arrow keys,
	screw markers that can be dragged or added. Hovering is for mice only, so that touch devices get no
	sticky tooltips. No props.

	`data-labels` holds the boxes of the painted strip numbers, ruler distances and strip dimensions.
	A canvas cannot be queried, so this is how the browser test checks that they do not overlap. It is
	written only when they move.
-->
<script lang="ts">
	import { on } from 'svelte/events';
	import type { Point } from '../../domain/types.ts';
	import { drawBed, type PaintedLabels } from '../canvas/draw-bed.ts';
	import { sizeCanvas } from '../canvas/size-canvas.ts';
	import { interpolate, signedHeight } from '../view-model/height-map.ts';
	import {
		isOnBed,
		MAP_MARGIN,
		mapLayout,
		markerAt,
		snapToBed,
		toBed
	} from '../view-model/map-geometry.ts';
	import { markerPoint, referenceRow } from '../view-model/screw-rows.ts';
	import { stripUnder } from '../view-model/strips.ts';
	import { useUi } from '../state/ui.ts';
	import MapLegend from './MapLegend.svelte';
	import StripTip from './StripTip.svelte';

	const DRAG_THRESHOLD = 3;
	const { app, map, screws } = useUi();
	let canvas = $state.raw() as HTMLCanvasElement;
	let boxWidth = $state(0);
	let boxHeight = $state(0);
	let windowWidth = $state(0);
	let windowHeight = $state(0);
	/** Pointer position in canvas px while over the map. */
	let pointer = $state.raw<Point | null>(null);
	let drag = $state.raw<{ index: number; from: Point; moved: boolean } | null>(null);

	const layout = $derived(
		mapLayout(app.session.settings, boxWidth, { width: windowWidth, height: windowHeight })
	);
	const heights = $derived(map.heights);
	const markers = $derived(screws.rows.map(markerPoint));
	const reference = $derived(referenceRow(app.session, screws.rows));
	const bedPoint = $derived(pointer && toBed(layout, pointer));
	const over = $derived(bedPoint && isOnBed(layout, bedPoint) ? bedPoint : null);
	const onMarker = $derived(!!pointer && markerAt(layout, markers, pointer) >= 0);
	/** Where the strips' numbers were painted. */
	let badges = $state.raw<PaintedLabels['strips']>([]);
	const hit = $derived(
		pointer && bedPoint && !drag && !screws.adding
			? stripUnder(map.shown, onMarker ? [] : badges, pointer, bedPoint)
			: undefined
	);
	const tip = $derived(hit && map.figures(hit));
	const readout = $derived.by(() => {
		if (!over) return '';
		const at = `X ${over[0].toFixed(0)}  Y ${over[1].toFixed(0)} mm`;
		if (!heights) return at;
		const value = interpolate(heights, ...over);
		return `${at}  · ${value === null ? 'not measured' : `${heights.what} ${signedHeight(value)} mm`}`;
	});

	$effect(() => {
		const painted = drawBed(sizeCanvas(canvas, layout.width, layout.height), {
			layout,
			next: map.next,
			map: heights,
			reach: app.reach,
			groups: map.shown,
			selected: map.selected?.key ?? null,
			hovered: map.hovered,
			markers,
			reference
		});
		badges = painted.strips;
		const labels = JSON.stringify(painted);
		if (canvas.dataset.labels !== labels) canvas.dataset.labels = labels;
	});

	const position = (event: { clientX: number; clientY: number }): Point => {
		const box = canvas.getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top];
	};

	function press(event: PointerEvent) {
		if (event.button) return;
		const at = position(event);
		const index = markerAt(layout, markers, at);
		if (index < 0) return;
		drag = { index, from: at, moved: false };
		canvas.setPointerCapture(event.pointerId);
	}

	/** A click or tap: a touch that scrolls the page never gets here. */
	function click(event: MouseEvent) {
		const at = position(event);
		if (markerAt(layout, markers, at) >= 0) return;
		const point = toBed(layout, at);
		if (screws.adding && isOnBed(layout, point)) {
			const [x, y] = snapToBed(layout, point);
			screws.add(String(x), String(y));
		} else map.toggle(stripUnder(map.shown, badges, at, point)?.key ?? null);
	}

	function move(event: PointerEvent) {
		const at = position(event);
		pointer = event.pointerType === 'mouse' ? at : null;
		map.hovered = hit?.key ?? null;
		if (!drag) return;
		const [x, y] = at;
		// A plain click must not nudge the screw.
		if (!drag.moved && Math.hypot(x - drag.from[0], y - drag.from[1]) < DRAG_THRESHOLD) return;
		drag = { ...drag, moved: true };
		const [bedX, bedY] = snapToBed(layout, toBed(layout, at));
		const row = screws.rows[drag.index];
		row.x = String(bedX);
		row.y = String(bedY);
		delete row.probed;
	}

	function release() {
		if (drag?.moved) screws.commit();
		drag = null;
	}

	function leave() {
		pointer = null;
		map.hovered = null;
	}

	/** Dragging a marker must not scroll a touch screen; needs a non-passive listener. */
	const holdMarkers = (node: HTMLCanvasElement) =>
		on(
			node,
			'touchstart',
			(event) => {
				if (markerAt(layout, markers, position(event.touches[0])) >= 0) event.preventDefault();
			},
			{ passive: false }
		);
</script>

<svelte:window bind:innerWidth={windowWidth} bind:innerHeight={windowHeight} />

<div id="mapBox" bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
	<!-- Keyboard users step with the arrow keys, handled for the whole page. -->
	<!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
	<canvas
		id="bed"
		role="img"
		aria-label="Bed map"
		title={hit
			? undefined
			: onMarker
				? 'Drag to move this screw'
				: `Bed seen from above, rulers in mm; ${map.tape ? 'click a strip to select it, ' : ''}arrow keys step through the strips`}
		tabindex="0"
		class={[screws.adding && 'adding']}
		style:cursor={onMarker ? 'move' : hit ? 'pointer' : null}
		data-scale={layout.scale}
		data-margin={MAP_MARGIN}
		bind:this={canvas}
		{@attach holdMarkers}
		onpointerdown={press}
		onpointermove={move}
		onpointerup={release}
		onpointercancel={release}
		onpointerleave={leave}
		onclick={click}
	></canvas>
	{#if !heights}
		<p class="empty">{app.tracker.emptyMap}</p>
	{/if}
	{#if tip && hit && pointer}
		<StripTip
			{tip}
			colour={hit.colour}
			x={canvas.offsetLeft + pointer[0]}
			y={canvas.offsetTop + pointer[1]}
			width={boxWidth}
			height={boxHeight}
		/>
	{/if}
</div>
<div id="readout" title="Position under the mouse in bed mm, and the map's height there">
	{readout}
</div>
<MapLegend starred={reference >= 0} scale={map.heights?.scale ?? null} />
