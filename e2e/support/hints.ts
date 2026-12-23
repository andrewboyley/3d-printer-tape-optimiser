/** @module Finds controls that neither a tooltip nor an accessible description explains. */
import type { Page } from '@playwright/test';

/** @returns The visible enabled buttons and number inputs without a title or description. */
export function unexplained(page: Page): Promise<string[]> {
	// The mesh input block has its own specs.
	const mesh = '#bMeshFile, #fMeshFile, #meshText, #bMeshRead, [data-mesh-input] *';
	return page.locator('button, input[type="number"]').evaluateAll(
		(elements, excluded) =>
			elements
				.filter((element) => {
					const control = element as HTMLInputElement;
					if (control.matches(excluded) || control.disabled || !control.checkVisibility())
						return false;
					const described = control.getAttribute('aria-describedby');
					return !(control.title || (described && document.getElementById(described)?.textContent));
				})
				.map((element) => element.outerHTML.slice(0, 120)),
		mesh
	);
}
