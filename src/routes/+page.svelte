<script lang="ts">
	import { goto } from '$app/navigation';
	import type { Map } from 'maplibre-gl';
	import BusIcon from 'phosphor-svelte/lib/BusIcon';
	import EyeIcon from 'phosphor-svelte/lib/EyeIcon';
	import EyeSlashIcon from 'phosphor-svelte/lib/EyeSlashIcon';
	import PathIcon from 'phosphor-svelte/lib/PathIcon';
	import { SvelteSet } from 'svelte/reactivity';
	import MapView from '#components/Map.svelte';
	import RouteList from '#components/RouteList.svelte';
	import { newRoute, ROUTE_COLORS } from '#lib/geo/factory.ts';
	import { nextRouteNumber } from '#lib/geo/numbering.ts';
	import type { RouteCollection } from '#lib/geo/types.ts';
	import { username } from '#lib/identity.ts';
	import { fitRoutes } from '#lib/map/fitRoutes.ts';
	import {
		addRouteLayers,
		highlightOnHover,
		setCompositeData,
		type RouteHighlighter
	} from '#lib/map/routeLayers.ts';
	import { getLocalRoutes } from '#lib/store/localRoutes.ts';
	import { takenRouteNumbers } from '#lib/store/takenNumbers.ts';
	import { getReplicator } from '#lib/sync/index.ts';

	let busy = $state(false);
	let error = $state<string | null>(null);

	let routes = $state.raw(getLocalRoutes().all());
	/** Numbers of the routes switched off on the map. Empty at first, so every route is shown. */
	const hidden = new SvelteSet<string>();
	let map = $state.raw<Map | null>(null);
	/** Null until the map is ready. */
	let highlighter: RouteHighlighter | null = null;

	const numberOf = (r: RouteCollection) => r.features[0].properties.number;
	const visible = $derived(routes.filter((r) => !hidden.has(numberOf(r))));
	const allVisible = $derived(visible.length === routes.length);

	$effect(() => {
		if (!map) return;
		setCompositeData(map, visible);
		highlighter?.retain(visible.map(numberOf));
	});

	function onready(m: Map) {
		addRouteLayers(m);
		highlighter = highlightOnHover(m);
		fitRoutes(m, routes);
		map = m;
	}

	function toggleRoute(number: string) {
		if (!hidden.delete(number)) hidden.add(number);
	}

	function toggleAll() {
		if (allVisible) for (const r of routes) hidden.add(numberOf(r));
		else hidden.clear();
	}

	function removeRoute(number: string) {
		const store = getLocalRoutes();
		store.remove(number);
		// If this fails the route may reappear as a read-only server copy later; that is accepted.
		void getReplicator().remove(number);
		hidden.delete(number);
		routes = store.all();
	}

	async function createRoute() {
		busy = true;
		error = null;
		try {
			const store = getLocalRoutes();
			// The number is checked against local AND server routes, so the replicating PUT can
			// never overwrite a route that only exists on the server.
			const number = nextRouteNumber(await takenRouteNumbers());
			const color = ROUTE_COLORS[store.list().length % ROUTE_COLORS.length];
			const route = newRoute(number, color);
			store.save(route);
			void getReplicator().push(route); // claims the number on the server too
			await goto(`/u/${username}/${number}/edit`);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not create the route.';
		} finally {
			busy = false;
		}
	}
</script>

<main>
	<MapView {onready} />
	<aside>
		<h1><BusIcon size={22} weight="fill" color="#1d70b8" aria-hidden="true" />yabus</h1>
		<div class="actions">
			<button type="button" class="new" onclick={createRoute} disabled={busy}>
				<PathIcon size={18} aria-hidden="true" />New route
			</button>
			{#if routes.length > 0}
				<button type="button" class="toggle-all" onclick={toggleAll}>
					{#if allVisible}
						<EyeSlashIcon size={18} aria-hidden="true" />Hide all
					{:else}
						<EyeIcon size={18} aria-hidden="true" />Show all
					{/if}
				</button>
			{/if}
		</div>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<RouteList
			{routes}
			{hidden}
			ontoggle={toggleRoute}
			onremove={removeRoute}
			onhover={(number) => highlighter?.hover(number)}
		/>
	</aside>
</main>

<style>
	main {
		position: fixed;
		inset: 0;
	}
	aside {
		position: absolute;
		top: 12px;
		left: 12px;
		width: 280px;
		max-height: calc(100% - 24px);
		overflow: auto;
		padding: 12px 14px;
		background: rgba(255, 255, 255, 0.95);
		border-radius: 8px;
		box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3);
		font: 14px/1.4 system-ui, sans-serif;
	}
	h1 {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0 0 8px;
		font-size: 18px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.toggle-all {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
		padding: 6px 8px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: #1d70b8;
		font: inherit;
		cursor: pointer;
	}
	.toggle-all:hover {
		background: #eef3fb;
	}
	.new {
		display: flex;
		align-items: center;
		gap: 6px;
		font: inherit;
		padding: 6px 12px;
		border: 0;
		border-radius: 6px;
		background: #1d70b8;
		color: #fff;
		cursor: pointer;
	}
	.new:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.error {
		color: #b00020;
	}
</style>
