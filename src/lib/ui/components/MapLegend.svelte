<!--
	@component What the map's symbols and colours mean. Props: `scale`, the height of full colour, or
	`null` before the first measurement.
-->
<script lang="ts">
	import { formatHeight } from '../../domain/format.ts';

	let { scale }: { scale: number | null } = $props();
</script>

<ul id="legend" class="key" aria-label="Map legend">
	<li><span class="swatch reach"></span>probe reach</li>
	<li><span class="swatch screw">1</span>screw (★ reference)</li>
	<li><span class="swatch planned">1</span>planned strip</li>
	<li><span class="swatch placed"></span>placed</li>
</ul>
<div id="scale" hidden={scale === null}>
	<div class="grad"></div>
	<div class="ticks">
		<span id="scaleLo">−{formatHeight(scale ?? 0)} low</span>
		<span>0 mm (reference plane)</span>
		<span id="scaleHi">+{formatHeight(scale ?? 0)} high</span>
	</div>
</div>
