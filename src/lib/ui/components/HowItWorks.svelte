<!--
	@component The physics, the planner and the sources, collapsed. No props.
-->
<section class="card">
	<details>
		<summary title="The physics, the planner and where they come from">
			How it works and sources
		</summary>
		<p>
			<b>Physics.</b> The build plate (e.g. a spring-steel sheet or glass) bridges over tape, so a
			strip does not raise the surface by its thickness exactly under itself. The sheet is modelled
			as a beam/plate on an elastic (Winkler) foundation: tape is a step in the foundation height
			and the sheet follows it with the low-pass response W(q) = U(q) / (1 + (qℓ)⁴). In 1D the step
			response is E(x) = 1 − ½·e<sup>−βx</sup>·cos βx for x ≥ 0 (mirror for x &lt; 0), β = 1/(√2·ℓ).
			A rectangle of tape of effective height h raises the surface by
			h·[E(x−x₀)−E(x−x₁)]·[E(y−y₀)−E(y−y₁)] (separable approximation). Narrow pieces never reach
			full height; that is the bridging. Real contact is one-sided (the sheet can lift off), so h
			and ℓ are fitted from measurements instead of computed.
		</p>
		<p>
			<b>Plan.</b> Residual = measurement with the best plane removed (offset only, or offset+tilt if
			the screws may change). Greedy matching pursuit over a dictionary of buildable strips (roll width
			or half width, 10 mm length and position steps, both orientations): repeatedly add the strip that
			most reduces the residual sum of squares, while respecting the layer limit, until the gain is below
			probe noise. Every candidate is scored in closed form, so tens of thousands are checked per step.
		</p>
		<p>
			<b>Closed loop.</b> After tape is placed, the same points are measured again. For each ℓ on a grid,
			least squares fits h plus a per-round plane (homing or bed movement), pooled over all rounds; the
			best ℓ is kept. The next plan starts from the new measurement plus predicted effect of tape not
			yet measured.
		</p>
		<p>
			<b>Sources.</b>
			Hetényi, <i>Beams on Elastic Foundation</i> (1946); Winkler/Pasternak plate models:
			<a href="https://www.mdpi.com/2227-7390/8/4/566">MDPI review</a>. Tape-layer maps from a mesh:
			<a href="https://github.com/jamincollins/k2-improvements/tree/main/bed_leveling">
				k2-improvements
			</a>,
			<a
				href="https://forum.creality.com/t/one-month-with-the-k2-pro-combo-tuning-bed-leveling-and-first-impressions/46770"
			>
				Alex2Lab K2 tape tool
			</a>,
			<a
				href="https://cebess.wordpress.com/2025/11/11/fine-tuning-your-3d-printer-bed-using-aluminum-foil-and-fluidd/"
			>
				cebess foil maps
			</a>. Plane + shims with only positive corrections:
			<a href="https://github.com/wejn/prusa-mbl">wejn/prusa-mbl</a>. Minimum-zone (Chebyshev/LP)
			flatness:
			<a href="https://abcm.org.br/anais/cobem/2007/pdf/COBEM2007-2183.pdf">COBEM 2007</a>. Klipper
			probe and mesh: <a href="https://www.klipper3d.org/Bed_Mesh.html">Bed Mesh</a>,
			<a href="https://www.klipper3d.org/G-Codes.html">G-Codes</a>. Practical shimming (pyramid
			layers, heat soak, level first):
			<a
				href="https://docs.mint.gg/guides/3d-printing-warped-heat-bed-silicone-spacers-and-aluminum-foil-shimming-guide"
			>
				Mint guide
			</a>.
		</p>
	</details>
</section>
