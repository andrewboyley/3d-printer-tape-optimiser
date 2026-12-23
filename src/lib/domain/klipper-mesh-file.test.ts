import { describe, expect, it } from 'vitest';
import { MeshFileError } from './errors.ts';
import { parseKlipperMesh } from './klipper-mesh-file.ts';

const section = (name: string, first = 0.1) => `[bed_mesh ${name}]
version = 1
points =
	  ${first}, 0.2, 0.3
	  -0.1, 0, 0.1
min_x = 10.0
max_x = 200.0
min_y = 15.0
max_y = 190.0
x_count = 3
y_count = 2
`;

const prefixed = (block: string) =>
	block
		.split('\n')
		.map((line) => `#*# ${line}`)
		.join('\n');

const expected = {
	profile: 'default',
	meshMin: [10, 15],
	meshMax: [200, 190],
	matrix: [
		[0.1, 0.2, 0.3],
		[-0.1, 0, 0.1]
	]
};

const saved = {
	points: expected.matrix,
	mesh_params: { min_x: 10, max_x: 200, min_y: 15, max_y: 190, x_count: 3, y_count: 2 }
};

const live = {
	profile_name: 'default',
	mesh_min: [10, 15],
	mesh_max: [200, 190],
	probed_matrix: expected.matrix
};

describe('parseKlipperMesh', () => {
	it.each([
		['a printer.cfg', `[bed_mesh]\nmesh_min: 1,1\n\n${prefixed(section('default'))}`],
		['a block without prefixes', section('default')],
		['CRLF line endings', prefixed(section('default')).replaceAll('\n', '\r\n')],
		['the Moonraker answer', JSON.stringify({ result: { status: { bed_mesh: live } } })],
		['a bare bed_mesh object', JSON.stringify(live)],
		[
			'saved profiles when none is loaded',
			JSON.stringify({
				probed_matrix: [[]],
				profiles: { cold: { ...saved, points: [] }, default: saved }
			})
		]
	])('reads %s', (_, text) => {
		expect(parseKlipperMesh(text)).toEqual(expected);
	});

	it('prefers default, otherwise takes the first profile', () => {
		expect(parseKlipperMesh(section('a', 0.5) + section('default')).profile).toBe('default');
		expect(parseKlipperMesh(section('a') + section('b')).profile).toBe('a');
		expect(parseKlipperMesh(JSON.stringify({ profiles: { a: saved, b: saved } })).profile).toBe(
			'a'
		);
	});

	it.each([
		['hello', 'No bed mesh found'],
		['[bed_mesh]\nprobe_count: 3,3', 'No bed mesh found'],
		['{oops', 'not valid JSON'],
		['{"result":{"status":{}}}', 'No bed mesh found'],
		['{"probed_matrix":[[]],"profiles":{}}', 'No bed mesh found'],
		[section('default').replace('y_count = 2', 'y_count = 3'), '3×3 points it declares'],
		[section('default').replace('0.2, 0.3', '0.2'), 'points it declares'],
		[section('default').replace('0.2, 0.3', '0.2, x'), 'full grid of numbers'],
		[section('default').replace('0.2, 0.3', '0.2, '), 'full grid of numbers'],
		[section('default').replace('max_x = 200.0', ''), 'minimum and maximum'],
		[JSON.stringify({ ...live, mesh_min: undefined }), 'minimum and maximum']
	])('rejects %j', (text, message) => {
		expect(() => parseKlipperMesh(text)).toThrow(MeshFileError);
		expect(() => parseKlipperMesh(text)).toThrow(message);
	});
});
