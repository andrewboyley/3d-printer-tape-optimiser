import { expect, it } from 'vitest';
import { exampleMeshText } from './example-mesh.ts';
import { parseMeshText } from './mesh-text.ts';

it('is a readable mesh inside the given bed', () => {
	const text = exampleMeshText({ bedWidth: 180, bedDepth: 200, originX: -5, originY: 3 });
	const mesh = parseMeshText(text);
	expect(mesh).toMatchObject({ profile: 'example', meshMin: [5, 13], meshMax: [165, 193] });
	expect(mesh.matrix).toHaveLength(11);
	const heights = mesh.matrix.flat();
	expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.15);
});
