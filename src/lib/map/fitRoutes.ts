import type { Map as MapLibreMap } from 'maplibre-gl';
import { compositeBounds } from '#lib/geo/composite.ts';
import type { RouteCollection } from '#lib/geo/types.ts';

/** Moves the map to show every given route. Does nothing when none of them has a waypoint. */
export function fitRoutes(map: MapLibreMap, routes: RouteCollection[]): void {
	const b = compositeBounds(routes);
	if (!b) return;
	// Padding keeps the routes clear of the list panel, which is at the left on a wide screen and
	// covers most of the top on a narrow one.
	const { clientWidth, clientHeight } = map.getContainer();
	const wide = clientWidth >= 640;
	map.fitBounds(
		[
			[b.west, b.south],
			[b.east, b.north]
		],
		{
			padding: wide
				? { top: 80, bottom: 80, left: 340, right: 80 }
				: { top: clientHeight * 0.3, bottom: 90, left: 40, right: 40 },
			maxZoom: 16,
			duration: 0
		}
	);
}
