<!--
	@component Page footer. Props: `helpInNewTab`, set while the printer is busy so that reading the
	help does not leave the running page.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	let { helpInNewTab = false }: { helpInNewTab?: boolean } = $props();
</script>

<footer>
	<a href={resolve('/help')} data-sveltekit-reload target={helpInNewTab ? '_blank' : undefined}>
		How it works
	</a>
	· Made by
	<a href="https://www.andrewboyley.co.za" target="_blank" rel="noopener">Andrew Boyley</a>
</footer>
