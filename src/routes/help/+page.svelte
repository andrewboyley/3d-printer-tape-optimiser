<!--
	@component The help page: how the planner works, with figures, maths and sources. Prerendered.
-->
<script lang="ts">
	import 'katex/dist/katex-swap.min.css';
	import '#lib/ui/styles.css';
	import { resolve } from '$app/paths';
	import Footer from '#lib/ui/components/Footer.svelte';
	import GitHubLink from '#lib/ui/components/GitHubLink.svelte';
	import FramesDiagram from '#lib/ui/components/help/FramesDiagram.svelte';
	import LoopDiagram from '#lib/ui/components/help/LoopDiagram.svelte';
	import StripRisePlot from '#lib/ui/components/help/StripRisePlot.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const m = $derived(data.m);
	const eq = $derived(data.eq);

	// `pnpm figures` draws these from the domain code.
	const figures = import.meta.glob<string>('../../../docs/assets/figures/*-light.svg', {
		eager: true,
		query: '?url&no-inline',
		import: 'default'
	});

	const figureUrl = (name: string) => figures[`../../../docs/assets/figures/${name}-light.svg`];

	const TITLE = 'How the bed tape planner works';
	const DESCRIPTION =
		'How tape under the build plate flattens a warped 3D printer bed: measuring, the tape model, the strip planner, calibration and screws, with diagrams and maths.';
	const URL = 'https://bed-tape-planner.netlify.app/help';

	const SECTIONS = [
		['problem', 'What problem it solves'],
		['loop', 'The loop'],
		['mesh', 'Getting a mesh'],
		['frames', 'Coordinate frames'],
		['plane', 'Reference plane and flatness'],
		['model', 'The tape model'],
		['candidates', 'Candidates and layer limit'],
		['planner', 'The planner'],
		['calibrate', 'Fitting'],
		['verify', 'Verification'],
		['screws', 'Screws'],
		['limits', 'Limits and tips'],
		['glossary', 'Glossary'],
		['sources', 'Sources']
	];
</script>

<svelte:head>
	<title>{TITLE}</title>
	<meta name="description" content={DESCRIPTION} />
	<link rel="canonical" href={URL} />
	<meta property="og:url" content={URL} />
	<meta property="og:title" content={TITLE} />
	<meta property="og:description" content={DESCRIPTION} />
	<meta name="twitter:title" content={TITLE} />
	<meta name="twitter:description" content={DESCRIPTION} />
</svelte:head>

<!-- eslint-disable svelte/no-at-html-tags -- KaTeX output of fixed strings, see +page.server.ts -->
{#snippet formula(html: string, meaning: string)}
	<div class="formula">
		{@html html}
		<p>{meaning}</p>
	</div>
{/snippet}

{#snippet figure(name: string, alt: string, caption: string, width: number, height: number)}
	<figure>
		<a href={figureUrl(name)} rel="external" target="_blank" title="Open the figure full size">
			<img src={figureUrl(name)} {alt} {width} {height} loading="lazy" />
		</a>
		<figcaption>{caption}</figcaption>
	</figure>
{/snippet}

<header>
	<div class="bar">
		<span class="brand">Bed tape planner</span>
		<a class="back" href={resolve('/')} data-sveltekit-reload>← Back to the planner</a>
		<GitHubLink />
	</div>
</header>

<div class="help">
	<h1>{TITLE}</h1>

	<nav aria-label="Contents">
		<h2>Contents</h2>
		<ol>
			{#each SECTIONS as [id, title] (id)}
				<li><a href="#{id}">{title}</a></li>
			{/each}
		</ol>
	</nav>

	<main>
		<section class="summary" aria-labelledby="summary">
			<h2 id="summary">The 30-second version</h2>
			<ul>
				<li>A warped bed can be shimmed with strips of tape stuck under the build plate.</li>
				<li>The app takes the heights of your bed, from the probe or a pasted bed mesh.</li>
				<li>It works out which strips to cut and exactly where to stick them.</li>
				<li>
					A stiff plate smooths tape out, so a narrow strip raises less than its thickness. The app
					models that, and learns the numbers from your own bed.
				</li>
				<li>You stick the tape, measure again, and it corrects the plan.</li>
			</ul>
		</section>

		<section id="problem">
			<h2>What problem it solves</h2>
			<p>
				A printer bed is rarely flat. Bed mesh compensation lets the nozzle follow the bumps, but
				the bed stays bent. Tape under the plate changes the surface itself. Tape can only add
				height, so the low spots are raised towards the rest.
			</p>
			<p>
				Choosing strips by eye is hard: each one lifts an area wider than itself and by less than
				its thickness. That is a calculation, and the app does it.
			</p>
			<p class="note">
				The figures on this page are drawn by the app's own code on one simulated, warped bed: a
				tilt, a drooping left edge, one dip and 0.003 mm of probe noise. Because it is simulated,
				the true tape behaviour is known (h = 0.070 mm, ℓ = 35 mm). The app does not know it.
			</p>
		</section>

		<section id="loop">
			<h2>The loop</h2>
			<p>
				The app does not trust its first plan. It plans, watches what the tape really did, and plans
				again.
			</p>
			<LoopDiagram />
		</section>

		<section id="mesh">
			<h2>Getting a mesh</h2>
			<p>There are two ways to tell the app what your bed looks like.</p>
			<h3>Probe it (local app)</h3>
			<p>
				Run the app next to a Klipper printer with Moonraker. The probe touches the bed on a regular
				grid, 12 × 12 points unless you change it. <b>Measure grid</b> first does what is still
				needed, after asking: restart the firmware, heat and soak (<b>Heat bed to</b> and
				<b>Soak</b>, beside the button), home, level the gantry. It never saves anything to the
				printer config.
			</p>
			<p>
				The app sends nothing during a print. Klipper only says whether it is printing if
				<code>printer.cfg</code> has a <code>[virtual_sdcard]</code> section. Without it, commands
				are blocked and the app says why; <b>EMERGENCY STOP</b> always works.
			</p>
			<p>
				Under <b>Use a bed mesh instead</b>, <b>Have Klipper probe a new mesh</b> does the same
				preparation, then records Klipper’s mesh of the points in <code>[bed_mesh]</code>. A mesh
				Klipper already has, loaded or saved as a profile, can be loaded into the box there for you
				to read.
			</p>
			<p>
				<b>Before and after taping must use the same points.</b> If a measurement would use other ones,
				the app says so first and names the way that matches. You can still go on.
			</p>
			<p class="tip">
				<b>A bed that has been at temperature long enough is not soaked again</b>, whoever heated
				it; otherwise only the rest of the soak is waited. <b>The bed stays hot</b> after a
				measurement.
				<b>Bed off</b> switches it off. Klipper’s default idle timeout does too, but a custom
				<code>[idle_timeout]</code> gcode may leave the heater on. The lifted sheet cools meanwhile: put
				it back a few minutes before measuring.
			</p>
			<h3>Paste it (local or online)</h3>
			<p>Paste the text or open a file. The app recognises:</p>
			<ul>
				<li>
					<b>Klipper</b>: <code>BED_MESH_OUTPUT</code>, the <code>[bed_mesh]</code> block of
					<code>printer.cfg</code>, or Moonraker JSON
				</li>
				<li>
					<b>Marlin</b>: bilinear, unified (UBL) or mesh bed levelling (<code>G29 T</code>,
					<code>M420 V</code>)
				</li>
				<li><b>Prusa</b>: <code>G81</code></li>
				<li><b>RepRapFirmware</b>: <code>heightmap.csv</code></li>
				<li><b>A plain grid</b> of heights in mm</li>
			</ul>
			<p>
				Every format is turned into the same table, front row first, where a positive number means
				the bed is higher. It must be complete and at least 3 × 3. If the text does not say where
				the points are, or which row is the front, the app asks.
			</p>
			<p>A mesh does not say how hot the bed was, so the app asks; 0 means cold, heater off.</p>
			<p>
				No mesh at hand? <b>Try an example</b> in step 1 fills in a made-up one. Your own mesh replaces
				it without being compared with it.
			</p>
			<p>
				A strip can be taken back once nothing lies on top of it. Marked several by mistake? <b>
					Unmark all
				</b>
				puts those not yet measured back into the plan. New bed, or tape peeled off?
				<b>Start over</b> by the bed map deletes measurements and strips and keeps your settings.
			</p>
			<p class="tip">
				<b>Online or local?</b> The
				<a href="https://bed-tape-planner.netlify.app/" rel="external">online copy</a>
				cannot reach a printer: it plans from a pasted mesh. Probing, homing and reading screws from Klipper
				need the app
				<a href="https://github.com/andrewboyley/3d-printer-tape-optimiser#readme">run locally</a>.
			</p>
			{@render figure(
				'measure',
				'Probe reach on the bed and the raw height map',
				'Left: where the probe can go. Right: what it measured.',
				760,
				420
			)}
		</section>

		<section id="frames">
			<h2>Coordinate frames</h2>
			<p>Three ways of saying “where” are in play:</p>
			<dl>
				<dt>Bed frame</dt>
				<dd>Millimetres from the plate's left and front edges. Maps and strips use it.</dd>
				<dt>Nozzle frame</dt>
				<dd>Printer coordinates, which G-code moves.</dd>
				<dt>Probe frame</dt>
				<dd>The nozzle position plus the probe offset.</dd>
			</dl>
			<FramesDiagram />
			<p>To touch bed point {@html m.point}, the app sends the nozzle here:</p>
			{@render formula(
				eq.frames,
				'Shift by where the plate sits in the printer, then back off by the probe offset.'
			)}
			<p>
				The <b>probe reach</b> is the travel range shifted by the offset, kept 3 mm inside the bed. Outside
				it nothing is measured. Tape may run past the measured area to the plate’s edges: it is planned
				from the nearest points, and how flat that border ends up cannot be predicted or checked, so measure
				as close to the edges as the probe reaches.
			</p>
		</section>

		<section id="plane">
			<h2>Reference plane and flatness</h2>
			<p>
				A bed that is flat but tilted needs no tape: homing takes care of its height, and the screws
				or bed mesh take care of the tilt. So a best-fit (least-squares) plane is subtracted first,
				and only what is left, the <b>residual</b>, is taped.
			</p>
			{@render formula(eq.residual, 'Residual = measured height minus the best-fit plane.')}
			<p>
				By default both the average height (the offset) and the tilt are removed, because levelling
				the bed with its screws fixes tilt without tape. If your bed has no screws, turn off <b>
					Let screws remove tilt
				</b> in step 2: then only the offset is removed and tape corrects the tilt too.
			</p>
			<p>
				The bed map shows <b>Measured now</b>, the heights as last probed, without any tape, or
				<b>Tape</b>, the strips over the prediction once the whole plan is on.
				<b>Only placed tape</b> there leaves out the strips still to stick on and shows what the
				tape already on should have made of the bed. Selecting a strip opens the Tape view. The flat
				map writes the selected strip's two side lengths beside it, where there is room; its details
				give the same size in text. The map's
				<b>3D</b>
				switch shows these heights drawn many times taller; the factor is written in its corner. Strips
				the heights already include lie flat, other planned strips float just above.
			</p>
			{@render figure(
				'plane',
				'The height map as probed, with the offset removed, and with offset and tilt removed',
				'The same bed: as probed, with the offset removed, and with offset and tilt removed.',
				760,
				330
			)}
			<p>Flatness is two numbers over the {@html m.N} residuals {@html m.ri}:</p>
			{@render formula(eq.flatness, 'RMS is the typical error; peak to peak is the worst gap.')}
			<p>
				The app fits by least squares. Metrology often uses the minimum-zone method instead (<a
					href="https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf"
				>
					COBEM 2007
				</a>), which gives the smallest possible peak to peak.
			</p>
		</section>

		<section id="model">
			<h2>The tape model</h2>
			<p>
				The plate is stiff. It does not follow the outline of the tape: it starts lifting before the
				edge and keeps spreading past it. A narrow strip therefore never reaches its full height.
			</p>
			<p>
				The app treats the plate as a beam on a springy (Winkler) foundation, and the tape as a step
				in that foundation:
			</p>
			{@render formula(
				eq.beam,
				'Plate stiffness D against foundation stiffness k: their ratio sets how far a step spreads.'
			)}
			<p>Two numbers then describe the tape:</p>
			<ul>
				<li><b>Effective height</b> {@html m.h}: how much one layer raises a wide area.</li>
				<li>
					<b>Bridging length</b>
					{@html m.l}: how far the plate spreads a step. Larger means narrow strips do less.
				</li>
			</ul>
			<p>
				Across one step edge, at signed distance {@html m.x} past it, the share of full height reached
				is:
			</p>
			{@render formula(
				eq.step,
				'Half way at the edge itself, then a smooth climb, with a very small ripple.'
			)}
			<p>
				A rectangle of tape, {@html m.rect}, is one step up and one step down in each direction:
			</p>
			{@render formula(eq.rectangle, 'Rise at a point = height × share across × share along.')}
			<p>Several strips simply add up.</p>
			<h3>Try it: why narrow strips fall short</h3>
			<p>
				Drag the sliders. In the middle of a very long strip of width <i>w</i> the formulas reduce to:
			</p>
			{@render formula(eq.middle, 'Only the width compared with ℓ decides how much of h you get.')}
			<StripRisePlot />
			<p>
				Very wide strips can read slightly above 100 %: that is the ripple of the beam model, not
				extra tape.
			</p>
			{@render figure(
				'tape-model',
				'Rise of the plate across one strip, for one, two and three layers',
				'One, two and three layers of the same strip, computed by the planner’s model.',
				760,
				380
			)}
		</section>

		<section id="candidates">
			<h2>Candidates and layer limit</h2>
			<p>The planner only proposes strips you can really cut and place:</p>
			<ul>
				<li>
					the full roll width (48 mm unless you change it) or half of it (cut the roll lengthwise;
					turn off <b>Allow cutting the roll lengthwise</b> if you would rather not),
				</li>
				<li>running left to right or front to back,</li>
				<li>with lengths and positions in 10 mm steps (plus flush with the far edge),</li>
				<li>near the measured area.</li>
			</ul>
			<p>
				Strips may overlap, up to 4 layers by default. The limit is counted in every 10 × 10 mm cell
				of the bed, including tape already stuck on.
			</p>
			{@render figure(
				'candidates',
				'Four candidate strips on the bed, and the number of candidates',
				'A few candidates. On this bed there are about twenty thousand.',
				760,
				400
			)}
		</section>

		<section id="planner">
			<h2>The planner</h2>
			<p>
				Pick the one strip that helps most, pretend it is stuck on, and repeat. This is called
				<b>greedy matching pursuit</b>. “Helps most” means lowers the sum of squared residuals the
				most.
			</p>
			<p>
				Take a candidate whose rise at every measured point, for height 1, is {@html m.phi}. With
				residual {@html m.r}, and {@html m.P} removing the reference plane, adding it changes the sum
				of squares by:
			</p>
			{@render formula(
				eq.gain,
				'The first term rewards tape where the bed is low; the second charges for overshooting.'
			)}
			<p>
				This is cheap enough to evaluate for every candidate at every step. Tape also has a price,
				so of two strips that help about equally, the smaller one wins:
			</p>
			{@render formula(
				eq.price,
				'A is the area of the strip: the more of the bed it covers, the more it has to help. p is a price for every piece.'
			)}
			<p>
				The factor {@html m.c} comes from the <b>Tape saving</b> choice in step 2: Flattest (0)
				ignores how much tape is used; Balanced (10), the default, saves some tape for almost no
				loss of flatness; Less tape (30) and Least tape (100) save more, and from about 50 the bed
				ends up clearly less flat. <b>Fewest pieces</b> also charges for every piece (p = 5, with c =
				10): every layer is one to cut and stick. On simulated beds it takes about half the pieces of
				Balanced and ends up about 0.004 mm RMS less flat. The other choices have p = 0. The app plans
				by itself whenever a setting or the bed changes; tape already placed stays and keeps its numbers.
			</p>
			<p>
				A strip is only worth adding if, after paying for its tape, it helps by more than probe
				noise could explain:
			</p>
			{@render formula(eq.stop, 'Otherwise stop. A plan also never has more than 25 strips.')}
			{@render figure(
				'plan-steps',
				'The residual after 0, 1, 2, 3, 5 and 13 strips',
				'The residual shrinking as strips are added.',
				760,
				580
			)}
			<h3>Swap refinement</h3>
			<p>
				A choice that looked best early can turn out poor once later strips exist. So the planner
				takes each strip out in turn and puts back the best one, or none, while that improves the
				result (at most three passes). Finally the strips are listed largest first, which is the
				order to stick them in.
			</p>
			{@render figure(
				'convergence',
				'RMS against the number of strips, and the gain of each strip against the noise threshold',
				'Where it stops. Grey shows what forcing more strips would give; a grey bar can poke above the line when a strip helps too little to pay for its tape, or because forced plans swap strips differently.',
				760,
				540
			)}
		</section>

		<section id="calibrate">
			<h2>Fitting h and ℓ</h2>
			<p>
				The first plan uses guesses ({@html m.guess}). The real values are learned by comparing
				measurements taken before and after sticking tape. Normally that is the whole bed, measured
				again after the first four strips.
			</p>
			<p>
				For every {@html m.l} from 5 to 100 mm in steps of 2.5, least squares finds {@html m.h} and, for
				each before/after comparison <i>k</i>, a plane that absorbs homing differences and bed
				movement:
			</p>
			{@render formula(
				eq.fit,
				'Measured rise δ should equal h times the model’s prediction T, plus a plane per comparison.'
			)}
			<p>
				All comparisons are fitted together, and a measurement is not believed blindly. The fit is
				pulled towards your starting guesses: the noisier the measurements, the stronger the pull.
				Each comparison must show a change that the tape model explains well enough; otherwise it is
				kept but not used, and the app asks you to measure again before adding tape. Old saved
				rounds are checked again on opening. The starting guesses and your recorded data are not
				changed. At least six distinct probe positions and a change strong enough to stand out from
				the set probe noise are needed. A retry at the same grid and temperature is compared with
				the original baseline; earlier attempts remain in history but are not fitted again. If no
				new fit is accepted on opening, its saved parameters are preserved for export but not used
				for planning. An incompatible grid or temperature does not cancel a retry. If an older
				session has an ambiguous baseline, the app will not guess: export a copy and check the tape
				and measurement history. The next measurement starts a new baseline and retains the old
				comparison without using it. Adding tape also retires the old retry. Original imported fit
				parameters remain in exports even if the app fits a different model. Comparisons that refer
				to missing tape remain in history and exports, but are not fitted or retried while any piece
				is missing. If a strip ID also names planned tape or multiple placed strips, the ambiguous
				comparison is retired permanently but kept in history.
			</p>
			<p class="tip">
				A bed that changes shape between two measurements (temperature, a sheet not seated) can
				still pass these checks, as can misplaced tape. A fit is an estimate, not proof: measure the
				same way every time and check the recorded positions. Some good measurements may be
				rejected.
			</p>
		</section>

		<section id="verify">
			<h2>Verification</h2>
			<p>
				The first plan rests on guesses. So stick <b>four strips</b>, put the sheet back, measure
				again and follow the new plan. In simulation this avoided wasted strips when the guesses
				were wrong; it has not been tried on a real printer. Plans of four strips or fewer can be
				stuck in one go.
			</p>
			<p>
				Stick the rest on and measure the same points again, by probing or by pasting a new mesh.
				The app compares, refits and plans whatever is still worth adding. Tape you have stuck but
				not yet measured is included in the next plan using the model's prediction.
			</p>
			{@render figure(
				'verify',
				'Predicted and measured residual maps, and measured against predicted for every point',
				'Prediction against measurement, point by point.',
				760,
				320
			)}
			<p>
				On the simulated bed the prediction was RMS 0.032 mm and the measurement 0.032 mm. Refitted
				over 288 points, the model is h = 0.069 mm and ℓ = 35 mm, close to the truth, and the new
				plan has no more strips.
			</p>
			<p class="tip">
				Two measurements are only compared if they have the same points and the same bed
				temperature.
			</p>
		</section>

		<section id="screws">
			<h2>Screws</h2>
			<p>
				Unless you turn off <b>Let screws remove tilt</b>, the plan leaves tilt to the screws. Turn
				them before taping, then measure again. If at least three screws are known, the fitted plane
				<i>p</i> is turned into screw adjustments. One screw, the reference (★), is left alone and the
				others are brought level with it. The app chooses the one that needs the least turning of the
				others in total; a tie goes to the smallest single turn, then to the screw listed first. Any choice
				removes the same tilt, but changes how high the bed ends up.
			</p>
			{@render formula(
				eq.screws,
				'Wanted rise at a screw, divided by how far one turn moves it (M3: 0.5 mm).'
			)}
			<p>
				The direction is as seen from above, with clockwise raising the bed unless you set
				otherwise.
			</p>
			{@render figure(
				'screws',
				'Tilt of the bed and how far to turn each screw',
				'The tilt, and the turn for each screw.',
				760,
				370
			)}
		</section>

		<section id="limits">
			<h2>Limits and tips</h2>
			<p class="tip">
				<b>Level first.</b> Get the screws or gantry as good as you can, so tape only has to fix what
				is left.
			</p>
			<p class="tip">
				<b>Heat soak.</b> A bed changes shape as it warms. Heat it to your printing temperature, let it
				soak and probe the same way every time. Measurements at different temperatures are not compared.
			</p>
			<p class="tip">
				<b>Watch probe noise.</b> Differences of a few microns are noise. If two measurements of an untouched
				bed disagree by much more, fix the probe before taping.
			</p>
			<ul>
				<li>
					Treating the two directions of a rectangle separately is an approximation of a real plate.
				</li>
				<li>
					A real sheet can lift off the tape, which the model ignores. This is why h and ℓ are
					fitted from measurements rather than computed from the material.
				</li>
				<li>Tape only raises. A single high spot is fixed by raising everything around it.</li>
				<li>
					Edges the probe cannot reach are not measured. Tape may still run there, but the app
					cannot predict or check how flat they end up.
				</li>
			</ul>
		</section>

		<section id="glossary">
			<h2>Glossary</h2>
			<dl>
				<dt>Strip</dt>
				<dd>A rectangle of tape, one layer, of full or half roll width.</dd>
				<dt>Layer</dt>
				<dd>Strips on top of each other stack, up to the layer limit.</dd>
				<dt>Piece</dt>
				<dd>
					One layer of tape: planned until stuck on, then placed. A strip keeps the number it was
					planned with.
				</dd>
				<dt>Pending</dt>
				<dd>A placed piece that no measurement has included yet.</dd>
				<dt>Grid</dt>
				<dd>A regular set of probe points over the bed.</dd>
				<dt>Mesh</dt>
				<dd>Heights the printer probed itself, read from it or pasted.</dd>
				<dt>Round</dt>
				<dd>One before/after comparison and the pieces added in between.</dd>
				<dt>Reach</dt>
				<dd>The box the probe can touch.</dd>
				<dt>Effective height h</dt>
				<dd>How much one layer really raises the surface under a wide strip.</dd>
				<dt>Bridging length ℓ</dt>
				<dd>How far the plate spreads a step.</dd>
				<dt>Residual</dt>
				<dd>Heights with the best plane removed.</dd>
				<dt>RMS, peak to peak</dt>
				<dd>Flatness figures of a residual.</dd>
				<dt>Probe noise</dt>
				<dd>Improvement per point below which a strip is not worth placing.</dd>
			</dl>
		</section>

		<section id="sources">
			<h2>Sources</h2>
			<ul>
				<li>
					Hetényi, <i>Beams on Elastic Foundation</i> (1946);
					<a href="https://www.mdpi.com/2227-7390/8/4/566">
						review of Winkler and Pasternak plate models
					</a>
				</li>
				<li>
					<a
						href="https://cebess.wordpress.com/2025/11/11/fine-tuning-your-3d-printer-bed-using-aluminum-foil-and-fluidd/"
					>
						cebess: bed levelling with aluminium foil maps
					</a>
				</li>
				<li>
					<a href="https://github.com/wejn/prusa-mbl">wejn/prusa-mbl</a>: plane plus positive-only
					shims
				</li>
				<li>
					<a href="https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf">COBEM 2007</a>:
					minimum-zone (Chebyshev/LP) flatness
				</li>
				<li>
					Klipper <a href="https://www.klipper3d.org/Bed_Mesh.html">Bed Mesh</a> and
					<a href="https://www.klipper3d.org/G-Codes.html">G-Codes</a>
				</li>
				<li>
					<a
						href="https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide"
					>
						Mint shimming guide
					</a>: level first, heat soak, layer in pyramids
				</li>
				<li>
					<a href="https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling">
						k2-improvements
					</a>
					and the
					<a
						href="https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770"
					>
						Alex2Lab K2 tape tool
					</a>: tape maps from a mesh
				</li>
			</ul>
		</section>
	</main>
</div>

<Footer />

<style>
	.brand {
		font-size: 1rem;
		font-weight: bold;
		white-space: nowrap;
	}
	/* Wraps its words before the bar wraps the GitHub link. */
	.back {
		flex: 1 1 5rem;
		max-width: max-content;
		min-height: 24px;
		align-content: center;
		margin-left: auto;
		padding-left: 8px;
	}
	@media (pointer: coarse) {
		.back {
			min-height: 44px;
		}
	}
	a {
		color: #1a5fb4;
	}
	.help {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
		max-width: 1040px;
		margin: 0 auto;
		padding: 12px;
		font-size: 1rem;
		line-height: 1.65;
	}
	nav,
	section {
		background: #fff;
		border: 1px solid #ccc;
		border-radius: 8px;
		padding: 16px clamp(14px, 4vw, 32px);
	}
	nav {
		align-self: start;
		font-size: 0.875rem;
	}
	nav a {
		display: inline-block;
		min-height: 24px;
	}
	nav h2 {
		font-size: 0.875rem;
		margin: 0 0 4px;
	}
	ol {
		margin: 0;
		padding-left: 22px;
	}
	main {
		display: block;
		min-width: 0;
		max-width: none;
		margin: 0;
		padding: 0;
	}
	h1 {
		font-size: clamp(1.5rem, 5vw, 2rem);
		line-height: 1.25;
		margin: 8px 0 0;
	}
	section {
		margin-bottom: 14px;
		scroll-margin-top: 48px;
	}
	section h2 {
		font-size: 1.3125rem;
		line-height: 1.3;
		margin: 4px auto 12px;
	}
	h3 {
		font-size: 1.0625rem;
		margin: 24px auto 4px;
	}
	section > :global(*) {
		max-width: 36rem;
		margin-left: auto;
		margin-right: auto;
	}
	code {
		font-size: 0.9em;
		background: #f3f3f1;
		border-radius: 3px;
		padding: 0 3px;
		overflow-wrap: anywhere;
	}
	dt {
		font-weight: bold;
	}
	dd {
		margin: 0 0 8px 18px;
	}
	.summary {
		background: #e8f1fc;
		border-color: #9bc0ef;
	}
	.summary h2 {
		scroll-margin-top: 60px;
	}
	.tip,
	.note {
		border-left: 4px solid #c99a00;
		background: #fff8df;
		border-radius: 0 6px 6px 0;
		padding: 8px 12px;
	}
	.note {
		border-left-color: #999;
		background: #f3f3f1;
		font-size: 0.875rem;
	}
	.formula {
		background: #f8f8f6;
		border: 1px solid #ddd;
		border-radius: 6px;
		padding: 4px 12px 8px;
		margin-top: 12px;
		margin-bottom: 12px;
		container-type: inline-size;
	}
	.formula p {
		margin: 0;
		font-size: 0.875rem;
		color: #555;
		text-align: center;
	}
	.formula :global(.katex-display) {
		overflow-x: auto;
		overflow-y: hidden;
		margin: 0;
		padding: 10px 0;
		/* A little smaller on the narrowest screens, instead of scrolling; follows the text size. */
		font-size: clamp(0.8em, 4.6cqi, 1em);
	}
	/* Also the diagrams and the plot, which are child components. */
	section :global(figure) {
		margin-top: 16px;
		margin-bottom: 16px;
	}
	section :global(figcaption) {
		font-size: 0.875rem;
		line-height: 1.45;
		color: #555;
		text-align: center;
		margin-top: 6px;
	}
	/* The figures are 760 px wide; let them use the whole card. */
	section > figure {
		max-width: 760px;
	}
	img {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid #ddd;
		border-radius: 8px;
	}
	@media (min-width: 900px) {
		.help {
			grid-template-columns: 230px minmax(0, 1fr);
		}
		h1 {
			grid-column: 2;
		}
		nav {
			grid-row: 1 / span 2;
			grid-column: 1;
		}
		nav {
			position: sticky;
			top: 52px;
			max-height: calc(100dvh - 64px);
			overflow: auto;
		}
	}
	@media (max-width: 420px) {
		.formula {
			font-size: 0.875rem;
			padding: 4px 8px 8px;
		}
	}
</style>
