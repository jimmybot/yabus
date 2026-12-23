import type {
	AddLayerObject,
	ExpressionSpecification,
	GeoJSONSource,
	Map as MapLibreMap,
	MapMouseEvent
} from 'maplibre-gl';
import { contrastColor } from '#lib/geo/color.ts';
import type { RouteCollection, WaypointRef } from '#lib/geo/types.ts';
import { endpointPoints, pathLines, waypointPoints } from './routeData.ts';

const LINES = 'route-lines';
const WAYPOINTS = 'route-waypoints';
const HOVER = 'route-hover';

/** The waypoint markers. Edit-view interactions (hover, drag, select) target this layer. */
export const WAYPOINT_LAYER = WAYPOINTS;

/** The colored route line. Clicking it inserts a waypoint. */
export const LINE_LAYER = LINES;

/** A line width in pixels that grows with the zoom, from `at10` at zoom 10 to `at16` at zoom 16. */
const widthByZoom = (at10: number, at16: number): ExpressionSpecification => [
	'interpolate',
	['linear'],
	['zoom'],
	10,
	at10,
	16,
	at16
];
const LINE_WIDTH = widthByZoom(3, 7);
const CASING_WIDTH = widthByZoom(5, 11);
// The highlighted route has a wider white outline and a soft shadow around that.
const HOVER_CASING_WIDTH = widthByZoom(8, 15);
const HOVER_SHADOW_WIDTH = widthByZoom(16, 27);

// How far from a line, in pixels, the pointer still counts as on it. The lines are thin.
const MOUSE_SLACK = 3;
const TOUCH_SLACK = 12;

const empty = { type: 'FeatureCollection', features: [] } as const;

const arrowId = (color: string) => `route-arrow-${color}`;

/** A small chevron pointing right: a contrasting center stroke inside a route-colored outline. */
function arrowImage(color: string): ImageData {
	const size = 32;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	const ctx = canvas.getContext('2d')!;
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	ctx.beginPath();
	ctx.moveTo(10, 7);
	ctx.lineTo(22, 16);
	ctx.lineTo(10, 25);
	ctx.strokeStyle = color;
	ctx.lineWidth = 8;
	ctx.stroke();
	ctx.strokeStyle = contrastColor(color);
	ctx.lineWidth = 4;
	ctx.stroke();
	return ctx.getImageData(0, 0, size, size);
}

/** Arrow images are per color, because routes can be any color. Add any that are missing. */
function ensureArrowImages(map: MapLibreMap, routes: (RouteCollection | null)[]): void {
	for (const route of routes) {
		for (const f of route?.features ?? []) {
			const id = arrowId(f.properties.color);
			if (!map.hasImage(id)) map.addImage(id, arrowImage(f.properties.color), { pixelRatio: 2 });
		}
	}
}

/** The layers that draw a route's line, bottom to top. Starting with `id`, for lines matching `filter`. */
function lineLayers(
	id: string,
	filter: ExpressionSpecification,
	casingWidth = CASING_WIDTH
): AddLayerObject[] {
	return [
		// White casing under the colored line keeps it readable on any basemap.
		{
			id: `${id}-casing`,
			type: 'line',
			source: LINES,
			filter,
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: {
				'line-color': '#ffffff',
				'line-width': casingWidth
			}
		},
		{
			id,
			type: 'line',
			source: LINES,
			filter,
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: {
				'line-color': ['get', 'color'],
				'line-width': LINE_WIDTH
			}
		},
		// Direction of travel. Each path has its own arrows, pointing along the path. Arrows always
		// draw, even where they would collide with other symbols.
		{
			id: `${id}-arrows`,
			type: 'symbol',
			source: LINES,
			filter,
			layout: {
				'symbol-placement': 'line',
				'symbol-spacing': 90,
				'icon-image': ['concat', 'route-arrow-', ['get', 'color']],
				'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 16, 1.2],
				'icon-rotation-alignment': 'map',
				'icon-allow-overlap': true,
				'icon-ignore-placement': true
			}
		},
		// The route number, repeated along the line.
		{
			id: `${id}-labels`,
			type: 'symbol',
			source: LINES,
			filter,
			layout: {
				'symbol-placement': 'line',
				'symbol-spacing': 320,
				'text-field': ['get', 'number'],
				'text-font': ['Noto Sans Bold'],
				'text-size': ['interpolate', ['linear'], ['zoom'], 10, 13, 16, 17],
				'text-keep-upright': true,
				'text-padding': 4
			},
			paint: {
				'text-color': ['get', 'textColor'],
				'text-halo-color': ['get', 'color'],
				'text-halo-width': 2.5
			}
		}
	];
}

/** The circles at waypoints. */
function markerLayer(id: string, filter: ExpressionSpecification): AddLayerObject {
	return {
		id,
		type: 'circle',
		source: WAYPOINTS,
		filter,
		paint: {
			'circle-radius': [
				'+',
				['case', ['get', 'endpoint'], 8, 6],
				['case', ['get', 'selected'], 3, 0]
			],
			// The selected waypoint is filled yellow so it stands out.
			'circle-color': ['case', ['get', 'selected'], '#ffd60a', '#ffffff'],
			'circle-stroke-color': ['get', 'color'],
			'circle-stroke-width': 3
		}
	};
}

const BLEND_PREFIX = `${LINES}-blend-`;

/**
 * Draws the lines with one layer per color, each multiplied onto what is below it, so routes of
 * different colors mix into another color where they overlap. Multiplying leaves a color unchanged
 * on the white casing, and gives the same result in any order. Lines of the same color share a
 * layer, so a route that overlaps itself keeps its color.
 */
function setBlendLayers(map: MapLibreMap, routes: RouteCollection[]): void {
	const colors = new Set(pathLines(routes).features.map((f) => String(f.properties.color)));
	for (const id of map.getLayersOrder()) {
		if (id.startsWith(BLEND_PREFIX) && !colors.has(id.slice(BLEND_PREFIX.length))) map.removeLayer(id);
	}
	for (const color of colors) {
		const id = BLEND_PREFIX + color;
		if (map.getLayer(id)) continue;
		map.addLayer(
			{
				id,
				type: 'line',
				source: LINES,
				filter: ['==', ['get', 'color'], color],
				layout: { 'line-join': 'round', 'line-cap': 'round' },
				paint: { 'line-color': color, 'line-width': LINE_WIDTH, 'line-layer-blend': 'multiply' }
			},
			`${LINES}-arrows`
		);
	}
	// The blend layers replace the plain one, which would cover the mixed colors.
	map.setLayoutProperty(LINES, 'visibility', 'none');
}

/** Adds the sources and layers that draw routes. Call once the style has loaded. */
export function addRouteLayers(map: MapLibreMap): void {
	map.addSource(LINES, { type: 'geojson', data: empty });
	map.addSource(WAYPOINTS, { type: 'geojson', data: empty });

	for (const layer of lineLayers(LINES, ['has', 'number'])) map.addLayer(layer);
	map.addLayer(markerLayer(WAYPOINTS, ['has', 'number']));
}

/** Replaces what the route layers show. Pass a null route to clear. */
export function setRouteData(
	map: MapLibreMap,
	route: RouteCollection | null,
	selected: WaypointRef | null = null
): void {
	ensureArrowImages(map, [route]);
	(map.getSource(LINES) as GeoJSONSource | undefined)?.setData(pathLines(route));
	(map.getSource(WAYPOINTS) as GeoJSONSource | undefined)?.setData(waypointPoints(route, selected));
}

/**
 * Shows several routes at once (the composite view): every path's line, arrows and number, plus
 * a marker at each path's endpoints. Waypoints in between are not shown. Colors mix where routes
 * overlap.
 */
export function setCompositeData(map: MapLibreMap, routes: RouteCollection[]): void {
	ensureArrowImages(map, routes);
	setBlendLayers(map, routes);
	(map.getSource(LINES) as GeoJSONSource | undefined)?.setData(pathLines(routes));
	(map.getSource(WAYPOINTS) as GeoJSONSource | undefined)?.setData(endpointPoints(routes));
}

export interface RouteHighlighter {
	/** Treats a route as hovered from elsewhere, such as a list of routes. Null ends that. */
	hover(number: string | null): void;
	/** Lets go of a tapped route that is not among these, the ones now on the map. */
	retain(numbers: string[]): void;
}

/**
 * While the pointer is over a route, draws that route again on top of the others, in its own
 * color and more prominent. The opaque copy hides the mixed colors under it. Call once, after
 * `addRouteLayers`.
 *
 * A tap or click keeps the route highlighted until it, another route or empty map is tapped.
 * Hovering does nothing in the meantime.
 */
export function highlightOnHover(map: MapLibreMap): RouteHighlighter {
	// Route numbers are never empty, so null matches nothing.
	const matching = (number: string | null): ExpressionSpecification => [
		'==',
		['get', 'number'],
		number ?? ''
	];
	// The white outline alone is hard to see on a pale basemap. The shadow sets it off.
	const shadow: AddLayerObject = {
		id: `${HOVER}-shadow`,
		type: 'line',
		source: LINES,
		filter: matching(null),
		layout: { 'line-join': 'round', 'line-cap': 'round' },
		paint: {
			'line-color': '#000000',
			'line-width': HOVER_SHADOW_WIDTH,
			'line-blur': widthByZoom(6, 9),
			// For the whole layer, so a route that overlaps itself does not get a darker shadow.
			'line-layer-opacity': 0.45
		}
	};
	const lines = [shadow, ...lineLayers(HOVER, matching(null), HOVER_CASING_WIDTH)];
	const markers = markerLayer(`${HOVER}-waypoints`, matching(null));
	// Lines go below every route's markers, and the highlighted route's markers above them.
	for (const layer of lines) map.addLayer(layer, WAYPOINTS);
	map.addLayer(markers);
	const layers = [...lines, markers];

	/** The route under the mouse, or whose row in a list is. */
	let hovered: string | null = null;
	/** The route kept highlighted by a tap or click. It wins over a hovered one. */
	let pinned: string | null = null;
	let shown: string | null = null;
	const update = () => {
		const next = pinned ?? hovered;
		if (next === shown) return;
		shown = next;
		for (const { id } of layers) map.setFilter(id, matching(next));
	};
	const hover = (number: string | null) => {
		hovered = number;
		update();
	};

	/** The route within `slack` pixels of a point. Where routes overlap, prefers the one shown. */
	const routeAt = ({ x, y }: { x: number; y: number }, slack: number): string | null => {
		// The casing layer covers every route.
		const numbers = map
			.queryRenderedFeatures(
				[
					[x - slack, y - slack],
					[x + slack, y + slack]
				],
				{ layers: [`${LINES}-casing`] }
			)
			.map((f) => String(f.properties.number));
		return shown !== null && numbers.includes(shown) ? shown : (numbers[0] ?? null);
	};

	// After a tap, browsers also send mouse events. Those must not count as hovering, or the
	// route would stay highlighted after a second tap.
	let touch = false;
	const canvas = map.getCanvas();
	for (const type of ['pointerdown', 'pointermove'] as const) {
		canvas.addEventListener(type, (e) => (touch = e.pointerType === 'touch'), { capture: true });
	}

	map.on('mousemove', ({ point }: MapMouseEvent) => {
		hover(touch ? null : routeAt(point, MOUSE_SLACK));
		canvas.style.cursor = hovered === null ? '' : 'pointer';
	});
	// Not `mouseout`: browsers send that after a list row's `pointerenter`, so it would undo the
	// row's highlight when the pointer moves from the map to the row.
	canvas.addEventListener('pointerleave', () => hover(null));
	map.on('click', ({ point }: MapMouseEvent) => {
		// A direct hit wins over a route that is only near the finger.
		const number = routeAt(point, MOUSE_SLACK) ?? (touch ? routeAt(point, TOUCH_SLACK) : null);
		// Null, on empty map, clears it too.
		pinned = number === pinned ? null : number;
		hover(touch ? null : number);
	});
	return {
		hover,
		// Otherwise a hidden route would still hold the highlight, and hovering would do nothing.
		retain(numbers) {
			if (pinned !== null && !numbers.includes(pinned)) pinned = null;
			update();
		}
	};
}
