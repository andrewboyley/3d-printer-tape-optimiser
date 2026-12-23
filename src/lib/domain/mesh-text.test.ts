import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MeshFileError } from './errors.ts';
import { parseMeshText } from './mesh-text.ts';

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
	format: 'Klipper bed mesh',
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

describe('parseMeshText', () => {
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
		expect(parseMeshText(text)).toEqual(expected);
	});

	it('prefers default, otherwise takes the first profile', () => {
		expect(parseMeshText(section('a', 0.5) + section('default')).profile).toBe('default');
		expect(parseMeshText(section('a') + section('b')).profile).toBe('a');
		expect(parseMeshText(JSON.stringify({ profiles: { a: saved, b: saved } })).profile).toBe('a');
	});

	it.each([
		['hello', 'No bed mesh found'],
		['', 'No bed mesh found'],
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
		expect(() => parseMeshText(text)).toThrow(MeshFileError);
		expect(() => parseMeshText(text)).toThrow(message);
	});
});

const fixture = (name: string) =>
	readFileSync(new URL(`../../../e2e/fixtures/${name}`, import.meta.url), 'utf8');

const corners = (matrix: number[][]) => ({
	size: [matrix[0].length, matrix.length],
	frontLeft: matrix[0][0],
	frontRight: matrix[0].at(-1),
	backLeft: matrix.at(-1)![0],
	backRight: matrix.at(-1)!.at(-1)
});

describe('parseMeshText by firmware', () => {
	it.each([
		['marlin-bilinear.txt', 'Marlin bilinear grid', [5, 5], 0.12, 0.06, 0, 0.11],
		['marlin-ubl.txt', 'Marlin UBL report', [4, 4], 0.01, 0.03, 0.1, -0.05],
		['marlin-mbl.txt', 'Marlin mesh bed leveling', [3, 3], 0.05, -0.01, 0.1, 0.01],
		['prusa-g81.txt', 'Prusa G81 mesh', [7, 7], 0.035, 0.015, 0.1325, -0.0025],
		['heightmap.csv', 'RepRapFirmware height map', [5, 5], 0.118, 0.052, 0.004, 0.108],
		['klipper-output.txt', 'Klipper probed points', [3, 3], 0.1, 0, 0, -0.1]
	])('reads %s', (name, format, size, frontLeft, frontRight, backLeft, backRight) => {
		const mesh = parseMeshText(fixture(name));
		expect(mesh.format).toBe(format);
		expect(corners(mesh.matrix)).toEqual({ size, frontLeft, frontRight, backLeft, backRight });
		expect(mesh.rowOrderUnknown).toBeUndefined();
	});

	it('takes the positions the text gives', () => {
		expect(parseMeshText(fixture('marlin-ubl.txt'))).toMatchObject({
			meshMin: [10, 10],
			meshMax: [210, 210]
		});
		expect(parseMeshText(fixture('heightmap.csv'))).toMatchObject({
			meshMin: [15, 15],
			meshMax: [215, 215]
		});
		expect(parseMeshText(fixture('marlin-bilinear.txt')).meshMin).toBeUndefined();
	});

	it('suggests where a Prusa MK3 probes', () => {
		expect(parseMeshText(fixture('prusa-g81.txt')).suggestedArea).toEqual({
			meshMin: [24, 6],
			meshMax: [228, 210]
		});
	});

	it('reads the interpolated Klipper mesh, printed back row first', () => {
		const text = fixture('klipper-output.txt');
		const mesh = parseMeshText(text.slice(text.indexOf('Mesh X,Y')));
		expect(mesh.format).toBe('Klipper interpolated mesh');
		expect(corners(mesh.matrix)).toMatchObject({ frontLeft: 0.1, backRight: -0.1 });
	});

	it('reads the Marlin 1.1 mesh report and UBL CSV', () => {
		const old = fixture('marlin-mbl.txt').replace('3x3 mesh. Z offset', 'Num X,Y: 3,3\nZ offset');
		expect(parseMeshText(old).matrix[2][0]).toBe(0.1);
		const csv = 'Bed Topography Report for CSV:\n\n0.3\t0\t0\n0\t0\t0\n0.1\t0\t0';
		expect(parseMeshText(csv).matrix.map((row) => row[0])).toEqual([0.1, 0, 0.3]);
	});

	it.each([
		[
			'the column names of 3.3',
			'axis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,0,20,0,30,-1,10,10,3,4'
		],
		[
			'the column names of 2.x',
			'xmin,xmax,ymin,ymax,radius,xspacing,yspacing,xnum,ynum\n0,20,0,30,-1,10,10,3,4'
		],
		['the oldest column names', 'xmin,xmax,ymin,ymax,radius,spacing,xnum,ynum\n0,20,0,30,-1,10,3,4']
	])('reads a height map with %s', (_, head) => {
		const rows = '\n0.000,0.1,0.2'.repeat(4);
		expect(parseMeshText(`RepRapFirmware height map file v2\n${head}${rows}`)).toMatchObject({
			meshMin: [0, 0],
			meshMax: [20, 30]
		});
	});

	it.each([
		['commas', '0.1,0.2,0.3\n0,0,0\n-0.1,0,0'],
		['tabs and a caption', 'heights\n0.1\t0.2\t0.3\n0\t0\t0\n-0.1\t0\t0'],
		['index row and column', '0 1 2\n0 0.1 0.2 0.3\n1 0 0 0\n2 -0.1 0 0']
	])('reads a plain grid with %s as written', (_, text) => {
		expect(parseMeshText(text)).toEqual({
			format: 'Plain grid of heights',
			rowOrderUnknown: true,
			matrix: [
				[0.1, 0.2, 0.3],
				[0, 0, 0],
				[-0.1, 0, 0]
			]
		});
	});

	it.each([
		['heightmap.csv', '  0.028', '      0', '1 points were not probed'],
		['heightmap.csv', 'X,Y,', 'X,Z,', 'only X/Y'],
		['heightmap.csv', '  0.004, -0.011,  0.009,  0.052,  0.108', '', 'incomplete or uneven'],
		['marlin-bilinear.txt', '+0.030 -0.020', '====== -0.020', 'not probed'],
		['marlin-bilinear.txt', 'Recv:  2 ', 'Recv:  7 ', 'missing or repeated'],
		['marlin-bilinear.txt', '0      1      2      3      4', '', 'column numbers'],
		['marlin-ubl.txt', '-0.040', '  .   ', 'not probed'],
		['marlin-mbl.txt', ' 2 +0.10000 +0.04000 +0.01000', '', 'incomplete or uneven'],
		['prusa-g81.txt', '7,7', '7,8', 'incomplete or uneven']
	])('rejects %s with %j replaced', (name, from, to, message) => {
		const text = fixture(name).replace(from, to);
		expect(() => parseMeshText(text)).toThrow(message);
	});

	it.each([
		['10 10 0.1\n10 50 0.2\n10 90 0.3', 'not heights in mm'],
		['0,1\t0,2\t0,3\n0,1\t0,2\t0,3', 'point, not a comma'],
		['0 0 0\n0 oops 0 1', 'No bed mesh found'],
		['0 0.1 0.2 0.3\n1 0.1 0.2 0.3\n2 0.1 0.2 0.3', 'row numbers'],
		['Measured points:\n0 +0.1 +0.2 +0.3\n1 +0.1 +0.2 +0.3', 'Copy the whole answer']
	])('does not guess at %j', (text, message) => {
		expect(() => parseMeshText(text)).toThrow(message);
	});
});
