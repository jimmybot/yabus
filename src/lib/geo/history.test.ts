import { describe, expect, test } from 'bun:test';
import { appendWaypoint, deleteWaypoint, insertWaypointOnRoute, moveWaypoint, straightGeometry } from './edit.ts';
import { newRoute } from './factory.ts';
import { createWaypointHistory } from './history.ts';
import { isClosed } from './loop.ts';
import { applyMetadata } from './meta.ts';
import { parseRoute } from './route.ts';
import type { Position, RouteCollection } from './types.ts';

const A: Position = [-74.1, 40.7];
const B: Position = [-74.0, 40.7];
const C: Position = [-73.9, 40.8];

const draw = (...points: Position[]) =>
	straightGeometry(points.reduce((r, p) => appendWaypoint(r, p), newRoute('1')));
const waypoints = (r: RouteCollection | null) => r!.features[0].properties.waypoints;

describe('createWaypointHistory', () => {
	const edits: [string, (r: RouteCollection) => RouteCollection][] = [
		['adding', (r) => appendWaypoint(r, C)],
		['inserting', (r) => insertWaypointOnRoute(r, [-74.05, 40.7], [0])!.route],
		['moving', (r) => moveWaypoint(r, 0, waypoints(r)[1].id, C)],
		['deleting', (r) => deleteWaypoint(r, 0, waypoints(r)[0].id)]
	];
	test.each(edits)('undoes and redoes %s a waypoint', (_, edit) => {
		const history = createWaypointHistory();
		const before = draw(A, B);
		const after = edit(before);
		history.record(before, after);

		expect(history).toMatchObject({ canUndo: true, canRedo: false });
		const undone = history.undo(after);
		expect(waypoints(undone)).toEqual(waypoints(before));
		expect(history).toMatchObject({ canUndo: false, canRedo: true });
		expect(waypoints(history.redo(undone!))).toEqual(waypoints(after));
		expect(history).toMatchObject({ canUndo: true, canRedo: false });
	});

	test('steps through several edits, and stops at both ends', () => {
		const history = createWaypointHistory();
		let route = newRoute('1');
		for (const p of [A, B, C]) {
			const next = appendWaypoint(route, p);
			history.record(route, next);
			route = next;
		}
		const counts = (step: 'undo' | 'redo') => {
			const seen: number[] = [];
			for (let r = history[step](route); r; r = history[step](route)) {
				route = r;
				seen.push(waypoints(r).length);
			}
			return seen;
		};
		expect(counts('undo')).toEqual([2, 1, 0]);
		expect(counts('redo')).toEqual([1, 2, 3]);
	});

	test('a new edit clears what could be redone', () => {
		const history = createWaypointHistory();
		const one = draw(A);
		const two = appendWaypoint(one, B);
		history.record(one, two);
		const undone = history.undo(two)!;
		const other = appendWaypoint(undone, C);
		history.record(undone, other);
		expect(history.redo(other)).toBeNull();
	});

	test('an edit that changes nothing is not remembered and keeps the redo steps', () => {
		const history = createWaypointHistory();
		const one = draw(A);
		const two = appendWaypoint(one, B);
		history.record(one, two);
		const undone = history.undo(two)!;
		history.record(undone, moveWaypoint(undone, 0, waypoints(undone)[0].id, A));
		expect(history.undo(undone)).toBeNull();
		expect(waypoints(history.redo(undone))).toHaveLength(2);
	});

	test('keeps the name and color set after the edit', () => {
		const history = createWaypointHistory();
		const one = draw(A);
		const two = appendWaypoint(one, B);
		history.record(one, two);
		const undone = history.undo(applyMetadata(two, { name: 'Shore', color: '#123456' }))!;
		expect(undone.features[0].properties).toMatchObject({ name: 'Shore', color: '#123456' });
		expect(waypoints(undone)).toHaveLength(1);
	});

	test('fits the waypoints to the current kind when it changed after the edit', () => {
		const history = createWaypointHistory();
		const two = draw(A, B);
		const three = appendWaypoint(two, C);
		history.record(two, three);

		const loop = straightGeometry(history.undo(applyMetadata(three, { kind: 'loop' }))!);
		expect(waypoints(loop).map((w) => w.coordinates)).toEqual([A, B, A]);
		expect(isClosed(waypoints(loop))).toBe(true);
		expect(parseRoute(loop).ok).toBe(true);

		const line = history.redo(applyMetadata(loop, { kind: 'point-to-point' }))!;
		expect(waypoints(line).map((w) => w.coordinates)).toEqual([A, B, C]);
	});
});
