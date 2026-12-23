<!--
	@component Sticky top bar: connection badge, printer address, emergency stop and the run bar. On narrow
	screens it is one row: the badge shrinks to its dot and the address opens from a button. The hosted
	build shows only an "Offline" badge instead of everything that talks to a printer.
	Props: `height` (bindable), the bar's height in px.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { connectPrinter } from '../../application/connect-printer.ts';
	import { emergencyStop } from '../../application/machine-actions.ts';
	import { printerSummary } from '../view-model/printer-summary.ts';
	import { HOSTED } from '../hosted.ts';
	import { useUi } from '../state/ui.ts';
	import InfoTip from './InfoTip.svelte';

	let { height = $bindable(0) }: { height?: number } = $props();
	const { app } = useUi();
	const summary = $derived(printerSummary(app.connection, app.status));
	const saved = $derived(app.session.settings.host);
	let host = $derived(saved);
	/** Only matters on narrow screens. */
	let showAddress = $state(false);
	const why = $derived(host.trim() ? '' : 'enter the printer address');

	// The adapter explains a failed connection in the log, so no alert.
	const connect = () =>
		connectPrinter(app.live, host).catch((error: Error) =>
			app.log.notify(`ERROR: ${error.message}`)
		);
	const stop = () =>
		emergencyStop(app.live).catch((error: Error) => app.log.notify(`ERROR: ${error.message}`));

	onMount(() => {
		if (HOSTED) app.log.notify('Paste your bed mesh in step 1.');
		else if (saved) void connect();
		else app.log.notify('Enter the printer address and press Connect.');
	});
</script>

<header bind:offsetHeight={height}>
	<div class="bar">
		<h1>Bed tape planner</h1>
		{#if HOSTED}
			<div id="offline">
				<span title="This copy cannot reach a printer; meshes are pasted in step 1.">
					Offline: paste mesh
				</span>
				<InfoTip label="About offline mode" right>
					This hosted copy never talks to a printer. Paste a bed mesh from Klipper, Marlin, Prusa or
					RepRapFirmware and it plans the tape. Probing, homing, line-scan calibration and reading
					screws from Klipper need the app
					<a href="https://github.com/andrewboyley/3d-printer-tape-optimiser#readme">
						run locally next to the printer
					</a>.
				</InfoTip>
			</div>
		{:else}
			<div
				id="conn"
				role="status"
				title="{summary.badge} (printer state, homed axes, bed temperature now → target)"
			>
				<span id="dot" class={summary.tone}></span><span id="connText">{summary.badge}</span>
			</div>
			<button
				id="bHostToggle"
				type="button"
				aria-label="Printer address"
				title="Show or hide the printer address"
				aria-expanded={showAddress}
				aria-controls="connForm"
				onclick={() => (showAddress = !showAddress)}
			>
				⚙
			</button>
			<form
				id="connForm"
				class={[showAddress && 'open']}
				onsubmit={(event) => {
					event.preventDefault();
					if (!why) void connect();
				}}
			>
				<label for="host" title="Address of the printer's Moonraker server">Moonraker host</label>
				<input
					id="host"
					size="18"
					placeholder="printer address"
					title="Address of the printer, as you use it for Mainsail or Fluidd"
					bind:value={host}
				/>
				<button
					id="bConnect"
					disabled={!!why}
					title={why || 'Connect to the printer at this address'}
				>
					Connect
				</button>
				<InfoTip label="Connection help" right>
					Works with any Klipper printer that has a Z probe and Moonraker. Enter the address you use
					for Mainsail or Fluidd, e.g. <code>192.168.1.50</code> or <code>printer.local</code>.<br
					/>Browsers only connect if Moonraker trusts this page's origin (CORS): run the app
					locally, or add its origin to <code>cors_domains</code> in <code>moonraker.conf</code>.
				</InfoTip>
			</form>
			<button
				class="danger"
				id="bEstop"
				title="Halts the printer at once (M112); Klipper needs a firmware restart afterwards"
				onclick={stop}
			>
				EMERGENCY STOP
			</button>
		{/if}
	</div>
	<div id="runBar" hidden={!app.progress}>
		<span id="progress" role="status" title="What the app is doing now">{app.progress}</span>
		<button
			id="bStop"
			hidden={!app.measuring}
			title="Finishes the point being probed, then stops measuring"
			onclick={() => app.stopMeasuring()}
		>
			Stop after current point
		</button>
	</div>
</header>
