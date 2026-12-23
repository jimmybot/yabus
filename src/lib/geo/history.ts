import { closeLoop, openLoop } from './loop.ts';
import type { RouteCollection, RouteKind, Waypoint } from './types.ts';

/** The waypoints of every path, by path id, and the kind of route they were laid out for. */
interface Snapshot {
	kind: RouteKind;
	waypoints: Map<string, Waypoint[]>;
}

const snapshot = (route: RouteCollection): Snapshot => ({
	kind: route.features[0].properties.kind,
	waypoints: new Map(route.features.map((f) => [f.id, f.properties.waypoints]))
});

/**
 * Puts a snapshot's waypoints onto the route and keeps everything else. If the kind has changed
 * since the snapshot was taken, the loop is closed or opened to suit the current kind.
 */
function restore(route: RouteCollection, { kind, waypoints }: Snapshot): RouteCollection {
	return {
		...route,
		features: route.features.map((f) => {
			let restored = waypoints.get(f.id);
			if (!restored) return f;
			if (f.properties.kind !== kind) {
				restored = f.properties.kind === 'loop' ? closeLoop(restored) : openLoop(restored);
			}
			return { ...f, properties: { ...f.properties, waypoints: restored } };
		})
	};
}

/** Whether both routes have the same waypoints, in the same order and places. */
function sameWaypoints(a: RouteCollection, b: RouteCollection): boolean {
	const key = (r: RouteCollection) => JSON.stringify(r.features.map((f) => f.properties.waypoints));
	return key(a) === key(b);
}

/**
 * Undo/redo for waypoint edits (adding, inserting, moving and deleting). Only waypoints are
 * remembered, so undoing never reverts a name, color, number or kind changed in the meantime.
 *
 * The routes returned by `undo` and `redo` keep the geometry of the route passed in; rebuild it
 * afterwards. Both return null when there is nothing to undo or redo.
 */
export function createWaypointHistory() {
	const past: Snapshot[] = [];
	const future: Snapshot[] = [];

	function step(from: Snapshot[], to: Snapshot[], current: RouteCollection) {
		const target = from.pop();
		if (!target) return null;
		to.push(snapshot(current));
		return restore(current, target);
	}

	return {
		get canUndo() {
			return past.length > 0;
		},
		get canRedo() {
			return future.length > 0;
		},
		/** Remembers an edit. Anything undone can no longer be redone. No-op edits are ignored. */
		record(before: RouteCollection, after: RouteCollection): void {
			if (sameWaypoints(before, after)) return;
			past.push(snapshot(before));
			future.length = 0;
		},
		undo: (current: RouteCollection) => step(past, future, current),
		redo: (current: RouteCollection) => step(future, past, current)
	};
}
