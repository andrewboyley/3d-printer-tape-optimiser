<!--
	@component The measure, plan, tape, verify loop as a flowchart. No props.
-->
<script lang="ts">
	const STEPS = [
		['Measure', 'probe a grid, or paste a mesh'],
		['Remove the reference plane', 'keep only what tape must fix'],
		['Plan strips', 'best strip first, then swap'],
		['Calibrate', 'optional line scan'],
		['Place the tape', 'largest strip first'],
		['Verify', 'measure the same points again']
	];
</script>

<figure>
	<svg
		viewBox="0 0 340 410"
		role="img"
		aria-label="Loop: measure, remove the reference plane, plan strips, optionally scan a line, place the tape, verify; then fit h and ℓ and plan again"
	>
		<defs>
			<marker
				id="head"
				viewBox="0 0 8 8"
				refX="7"
				refY="4"
				markerWidth="7"
				markerHeight="7"
				orient="auto"
			>
				<path d="M0 0L8 4L0 8z" fill="#555" />
			</marker>
		</defs>
		{#each STEPS as [title, detail], i (title)}
			<g transform="translate(8 {6 + i * 70})">
				<rect width="260" height="48" rx="8" fill="#fff" stroke="#1a6fd4" stroke-width="1.5" />
				<text x="130" y="20" text-anchor="middle" font-weight="700">{i + 1}. {title}</text>
				<text x="130" y="37" text-anchor="middle" font-size="12" fill="#555">{detail}</text>
			</g>
			{#if i < STEPS.length - 1}
				<path d="M138 {54 + i * 70}v20" stroke="#555" stroke-width="1.5" marker-end="url(#head)" />
			{/if}
		{/each}
		<path
			d="M268 380H300V100H270"
			fill="none"
			stroke="#555"
			stroke-width="1.5"
			stroke-dasharray="5 4"
			marker-end="url(#head)"
		/>
		<text transform="translate(318 240) rotate(-90)" text-anchor="middle" font-size="12">
			fit h and ℓ, plan again
		</text>
	</svg>
	<figcaption>
		The loop. The line scan is optional and needs a connected printer; verifying fits the model
		without it.
	</figcaption>
</figure>

<style>
	svg {
		display: block;
		width: 100%;
		max-width: 420px;
		margin: 0 auto;
		font-size: 14px;
		fill: #222;
	}
</style>
