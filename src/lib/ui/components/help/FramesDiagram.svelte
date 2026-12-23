<!--
	@component Top view of the bed with the bed, nozzle and probe frames. No props.
-->
<figure>
	<svg
		viewBox="0 0 360 330"
		role="img"
		aria-label="Top view: the bed frame starts at the plate's left front corner, the nozzle frame at the printer's zero, and the probe sits at a fixed offset from the nozzle"
	>
		<rect x="20" y="10" width="320" height="300" rx="6" fill="#f3f3f1" stroke="#bbb" />
		<rect x="70" y="40" width="240" height="220" fill="#fff" stroke="#222" stroke-width="2" />
		<rect x="78" y="48" width="200" height="180" fill="none" stroke="#666" stroke-dasharray="6 4" />
		<text x="178" y="64" text-anchor="middle" fill="#666">probe reach</text>

		<g stroke="#555" stroke-width="1.5" fill="none">
			<path d="M34 296h46m-7-4l7 4l-7 4M34 296v-46m-4 7l4-7l4 7" />
		</g>
		<circle cx="34" cy="296" r="4" fill="#555" />
		<text x="86" y="300">nozzle frame: printer 0, 0</text>

		<g stroke="#1a6fd4" stroke-width="2.5" fill="none">
			<path d="M70 260h52m-8-5l8 5l-8 5M70 260v-52m-5 8l5-8l5 8" />
		</g>
		<circle cx="70" cy="260" r="5" fill="#1a6fd4" />
		<text x="128" y="253" fill="#1a6fd4">x</text>
		<text x="76" y="204" fill="#1a6fd4">y</text>
		<text x="130" y="279" fill="#1a6fd4">bed frame: plate corner</text>

		<path d="M227 162L178 138" stroke="#c25e00" stroke-width="2" />
		<circle cx="227" cy="162" r="9" fill="#fff" stroke="#222" stroke-width="2" />
		<text x="227" y="188" text-anchor="middle">nozzle</text>
		<circle cx="178" cy="138" r="7" fill="#c25e00" />
		<text x="178" y="122" text-anchor="middle" fill="#c25e00">probe</text>
		<text x="212" y="140" fill="#c25e00">offset</text>
	</svg>
	<figcaption>
		Seen from above, front of the printer at the bottom. The probe touches the bed, so the nozzle
		has to stand one probe offset away.
	</figcaption>
</figure>

<style>
	svg {
		display: block;
		width: 100%;
		max-width: 460px;
		margin: 0 auto;
		font-size: 13px;
		fill: #222;
	}
</style>
