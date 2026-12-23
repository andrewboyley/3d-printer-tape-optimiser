<!--
	@component The calibration line plot under the map, shown once both line scans exist.
	Props: `width` in CSS px.
-->
<script lang="ts">
	import { drawLine, LINE_PLOT_HEIGHT } from '../canvas/draw-line.ts';
	import { sizeCanvas } from '../canvas/size-canvas.ts';
	import { linePlot } from '../view-model/line-plot.ts';
	import { useUi } from '../state/ui.ts';

	let { width }: { width: number } = $props();
	const { app } = useUi();
	const plot = $derived(linePlot(app.session));
	let canvas: HTMLCanvasElement | undefined = $state();

	$effect(() => {
		if (canvas && plot && width) drawLine(sizeCanvas(canvas, width, LINE_PLOT_HEIGHT), width, plot);
	});
</script>

{#if plot}
	<canvas
		id="line"
		aria-label="Line scan plot"
		title="Heights along the line across piece #1, showing how much the tape raised the surface"
		bind:this={canvas}
	>
		Line scan plot
	</canvas>
{/if}
