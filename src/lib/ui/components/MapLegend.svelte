<!--
	@component What the map's symbols and colours mean. Props: `scale`, the height of full colour, or
	`null` before the first measurement; `starred`, whether a screw is marked to be left alone;
	`stripsHidden`, whether only a selected strip is drawn.
-->
<script lang="ts">
	import { formatHeight } from '../../domain/format.ts';
	import { TERMS } from '../hints.ts';
	import { useUi } from '../state/ui.ts';
	import InfoTip from './InfoTip.svelte';

	let {
		scale,
		starred = false,
		stripsHidden = false
	}: { scale: number | null; starred?: boolean; stripsHidden?: boolean } = $props();
	const { map } = useUi();
	// Not for a strip only pointed at: the legend would jump under the mouse.
	const planned = $derived(
		map.tape && ((!stripsHidden && !map.onlyPlaced) || map.selected?.placed === false)
	);
	const placed = $derived(map.tape && (!stripsHidden || map.selected?.placed === true));
</script>

<ul id="legend" class="key" aria-label="Map legend">
	<li>
		<span class="swatch reach"></span><InfoTip
			term="probe reach"
			text="The dashed box is the area the probe can touch; nothing outside it is measured by probing."
		/>
	</li>
	<li title="Levelling screws, numbered as in the screw table">
		<span class="swatch screw">1</span>screw {#if starred}
			(★ <InfoTip
				term="reference"
				text="{TERMS.leaveScrew}. They are adjusted to match it."
			/>){/if}
	</li>
	{#if planned}
		<li title="A strip still to be stuck on, numbered in the order to place them">
			<span class="swatch planned">1</span>planned strip
		</li>
	{/if}
	{#if placed}
		<li title="A strip you have marked as stuck on"><span class="swatch placed"></span>placed</li>
	{/if}
</ul>
<div id="scale" hidden={scale === null}>
	<div class="grad"></div>
	<div class="ticks">
		<span id="scaleLo" title="Blue: below the reference plane">
			−{formatHeight(scale ?? 0)} low
		</span>
		<span title="The best flat plane through the measurement; heights are counted from it">
			0 mm (reference plane)
		</span>
		<span id="scaleHi" title="Red: above the reference plane">
			+{formatHeight(scale ?? 0)} high
		</span>
	</div>
</div>
