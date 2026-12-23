<!--
	@component The calibration line plot under the map, shown once both line scans exist.
	Props: `width` in CSS px.
-->
<script lang="ts">
	import { formatHeight } from '../../domain/format.ts';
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
	<!-- Text outside the canvas, so that it wraps on a narrow screen. -->
	<p id="lineText">
		Line scan across piece ({plot.axis} in bed mm)<br />
		Blue = measured rise, red = fitted model (h={formatHeight(plot.height)} mm, ℓ={plot.bridgingLength}
		mm)<br />
		Range {formatHeight(plot.low)}..{formatHeight(plot.high)} mm
	</p>
	<canvas
		id="line"
		aria-label="Line scan plot"
		title="Heights along the calibration line, showing how much the tape raised the surface"
		bind:this={canvas}
	>
		Line scan plot
	</canvas>
{/if}

<style>
	p {
		margin: 4px 0 0;
		font-size: 0.6875rem;
		color: #000;
	}
</style>
