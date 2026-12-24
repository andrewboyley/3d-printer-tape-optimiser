<!--
	@component Interactive cross-section of one long strip: sliders for width, h and ℓ. No props.
-->
<script lang="ts">
	import { stripProfile, stripShare } from '../../view-model/strip-rise.ts';

	const HALF_SPAN = 120;
	const TOP = 0.17;
	const BOTTOM = -0.03;

	let width = $state(24);
	let height = $state(0.07);
	let bridging = $state(35);

	const px = (offset: number) => 40 + ((offset + HALF_SPAN) / (2 * HALF_SPAN)) * 310;
	const py = (mm: number) => 12 + ((TOP - mm) / (TOP - BOTTOM)) * 180;

	const share = $derived(stripShare(0, width, bridging));
	const curve = $derived(
		stripProfile(width, bridging, HALF_SPAN, 121)
			.map(([offset, part]) => `${px(offset).toFixed(1)},${py(part * height).toFixed(1)}`)
			.join(' ')
	);
</script>

<figure class="plot">
	<div class="controls">
		<label for="w">Strip width <output for="w">{width} mm</output></label>
		<input id="w" type="range" min="6" max="200" step="2" bind:value={width} />
		<label for="h">Effective height h <output for="h">{height.toFixed(3)} mm</output></label>
		<input id="h" type="range" min="0.02" max="0.15" step="0.005" bind:value={height} />
		<label for="l">Bridging length ℓ <output for="l">{bridging} mm</output></label>
		<input id="l" type="range" min="5" max="100" step="2.5" bind:value={bridging} />
	</div>
	<svg
		viewBox="0 0 360 232"
		role="img"
		aria-label="Rise of the plate across the strip: {(share * height).toFixed(3)} mm in the middle"
	>
		{#each [0, 0.05, 0.1, 0.15] as tick (tick)}
			<line x1="40" x2="350" y1={py(tick)} y2={py(tick)} stroke={tick ? '#e2e2de' : '#888'} />
			<text x="35" y={py(tick) + 3} text-anchor="end">{tick.toFixed(2)}</text>
		{/each}
		<rect
			x={px(-width / 2)}
			y="194"
			width={px(width / 2) - px(-width / 2)}
			height="8"
			fill="#ff7f0e"
		/>
		<line
			x1={px(-width / 2)}
			x2={px(width / 2)}
			y1={py(height)}
			y2={py(height)}
			stroke="#c25e00"
			stroke-width="2"
			stroke-dasharray="5 4"
		/>
		<polyline id="rise" points={curve} fill="none" stroke="#1f77b4" stroke-width="2.5" />
		{#each [-100, -50, 0, 50, 100] as tick (tick)}
			<text x={px(tick)} y="214" text-anchor="middle">{tick}</text>
		{/each}
		<text x="195" y="228" text-anchor="middle">mm from the middle of the strip</text>
	</svg>
	<p class="readout" aria-live="polite">
		In the middle the plate rises <b>{(share * height).toFixed(3)} mm</b>:
		<b>{Math.round(share * 100)}&nbsp;%</b> of h.
	</p>
	<figcaption>
		Blue: the plate. Dashed: full height h over the strip. Orange: where the tape is. The strip is
		taken to be very long, so only its width matters.
	</figcaption>
</figure>

<style>
	figure {
		max-width: 32rem;
	}
	.controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
		margin-bottom: 8px;
	}
	label {
		display: flex;
		justify-content: space-between;
		margin: 6px 0 0;
	}
	output {
		font-weight: bold;
		font-variant-numeric: tabular-nums;
	}
	input {
		width: 100%;
		margin: 0;
	}
	svg {
		display: block;
		width: 100%;
		font-size: 11px;
		fill: #555;
	}
	/* The plot is scaled down on a phone, its text with it. */
	@media (max-width: 420px) {
		svg {
			font-size: 13.5px;
		}
	}
	.readout {
		margin: 8px 0;
		text-align: center;
	}
</style>
