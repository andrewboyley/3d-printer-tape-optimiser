/** @module Prerendered; the maths is typeset here so that no KaTeX code reaches the browser. */
import katex from 'katex';

export const prerender = true;
export const ssr = true;

const INLINE = {
	h: 'h',
	l: String.raw`\ell`,
	x: 'x',
	point: '(x, y)',
	ri: 'r_i',
	N: 'N',
	r: 'r',
	phi: String.raw`\varphi`,
	P: 'P',
	beta: String.raw`\beta`,
	rect: String.raw`[x_0, x_1] \times [y_0, y_1]`,
	D: 'D',
	k: 'k',
	c: 'c',
	guess: String.raw`h = 0.050\ \text{mm},\ \ell = 30\ \text{mm}`
};

const BLOCK = {
	frames: String.raw`\begin{aligned}
		x_\text{nozzle} &= x + \text{originX} - \text{offsetX} \\
		y_\text{nozzle} &= y + \text{originY} - \text{offsetY}
	\end{aligned}`,
	residual: String.raw`r_i = z_i - (a + b\,x_i + c\,y_i)`,
	flatness: String.raw`\begin{gathered}
		\text{RMS} = \sqrt{\frac{1}{N}\sum_{i=1}^{N} r_i^2} \\[4pt]
		\text{peak to peak} = \max_i r_i - \min_i r_i
	\end{gathered}`,
	beam: String.raw`D\,w'''' + k\,w = k\,u \qquad \ell = \sqrt[4]{D/k}`,
	step: String.raw`\begin{gathered}
		E(x) = \begin{cases}
			1 - \tfrac12 e^{-\beta x}\cos \beta x & x \ge 0 \\[2pt]
			\tfrac12 e^{\beta x}\cos \beta x & x < 0
		\end{cases} \\[6pt]
		\beta = \frac{1}{\sqrt2\,\ell}
	\end{gathered}`,
	rectangle: String.raw`\begin{aligned}
		\text{rise}(x, y) = h\,&\big[E(x - x_0) - E(x - x_1)\big] \\
		\cdot\,&\big[E(y - y_0) - E(y - y_1)\big]
	\end{aligned}`,
	middle: String.raw`\frac{\text{rise in the middle}}{h} = 1 - e^{-\beta w/2}\cos\frac{\beta w}{2}`,
	gain: String.raw`\Delta = 2h\,\langle r, \varphi\rangle + h^2\,\lVert P\varphi\rVert^2`,
	price: String.raw`\Delta' = \Delta + c\,N\sigma^2\,\frac{A}{A_\text{bed}} + p\,N\sigma^2`,
	stop: String.raw`\begin{gathered}
		-\Delta' > N \cdot \sigma^2 \\
		\sigma = \text{probe noise (default } 0.003\ \text{mm)}
	\end{gathered}`,
	fit: String.raw`\begin{gathered}
		\min_{h,\;a_k,\,b_k,\,c_k}\;\sum_{k}\sum_{i} e_{ki}^2 \\[4pt]
		e_{ki} = \delta_{ki} - h\,T_{ki}(\ell) \\
		\qquad\quad - (a_k + b_k x_i + c_k y_i)
	\end{gathered}`,
	screws: String.raw`\text{turns} = \frac{-\big(p(\text{screw}) - p(\text{reference})\big)}{\text{pitch}}`
};

const typeset = <K extends string>(source: Record<K, string>, displayMode: boolean) =>
	Object.fromEntries(
		Object.entries<string>(source).map(([key, tex]) => [
			key,
			katex.renderToString(tex, { displayMode, strict: 'error' })
		])
	) as Record<K, string>;

export const load = () => ({ m: typeset(INLINE, false), eq: typeset(BLOCK, true) });
