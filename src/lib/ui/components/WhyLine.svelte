<!--
	@component Explains in words why buttons of a group are disabled.
	Props: `commands`, a list of `[button id, caption, reason]`.
-->
<script lang="ts">
	import { unavailableText } from '../view-model/blockers.ts';

	let { commands }: { commands: [string, string, string][] } = $props();
</script>

<span class="why" data-why={commands.map(([id]) => id).join(' ')}>
	{unavailableText(commands.map(([, caption, why]) => [caption, why]))}
</span>
