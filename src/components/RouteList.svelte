<script lang="ts">
	import PencilSimpleIcon from 'phosphor-svelte/lib/PencilSimpleIcon';
	import TrashIcon from 'phosphor-svelte/lib/TrashIcon';
	import { routeSummary } from '#lib/geo/route.ts';
	import type { RouteCollection } from '#lib/geo/types.ts';
	import { username } from '#lib/identity.ts';

	let {
		routes,
		hidden,
		ontoggle,
		onremove,
		onhover
	}: {
		routes: RouteCollection[];
		/** Numbers of the routes that are not shown on the map. */
		hidden: ReadonlySet<string>;
		ontoggle: (number: string) => void;
		onremove: (number: string) => void;
		/** The route whose row the pointer is over, or null when it leaves. */
		onhover: (number: string | null) => void;
	} = $props();

	const items = $derived(
		routes.map((route) => ({
			...routeSummary(route),
			waypoints: route.features[0].properties.waypoints.length
		}))
	);

	function remove(number: string, name: string) {
		const label = name && name !== `Route ${number}` ? `route ${number} (${name})` : `route ${number}`;
		if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
		onremove(number);
	}
</script>

{#if items.length === 0}
	<p class="empty">No routes yet.</p>
{:else}
	<ul>
		{#each items as r (r.number)}
			<li
				class:shown={!hidden.has(r.number)}
				style:--route-color={r.color}
				onpointerenter={() => onhover(r.number)}
				onpointerleave={() => onhover(null)}
			>
				<button
					type="button"
					class="route"
					onclick={() => ontoggle(r.number)}
					aria-pressed={!hidden.has(r.number)}
					title={hidden.has(r.number) ? 'Show on the map' : 'Hide from the map'}
				>
					<span class="swatch"></span>
					<span class="text">
						<strong>{r.number}</strong>
						{r.name}
						<small>
							{r.kind === 'loop' ? 'Loop' : 'Point to point'} · {r.waypoints}
							{r.waypoints === 1 ? 'waypoint' : 'waypoints'}
						</small>
					</span>
				</button>
				<a
					class="action"
					href="/u/{username}/{r.number}/edit"
					aria-label="Edit route {r.number}"
					title="Edit route {r.number}"
				>
					<PencilSimpleIcon size={16} aria-hidden="true" />
				</a>
				<button
					type="button"
					class="action delete"
					onclick={() => remove(r.number, r.name)}
					aria-label="Delete route {r.number}"
					title="Delete route {r.number}"
				>
					<TrashIcon size={16} aria-hidden="true" />
				</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: grid;
		gap: 4px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-right: 8px;
		border-radius: 6px;
	}
	li:has(.route:hover) {
		background: #f0f0f0;
	}
	/* A route that is on the map has its whole row highlighted in its own color. */
	li.shown {
		background: color-mix(in srgb, var(--route-color) 16%, #fff);
	}
	li.shown:has(.route:hover) {
		background: color-mix(in srgb, var(--route-color) 24%, #fff);
	}
	.route {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border: 0;
		border-radius: 6px;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.swatch {
		flex: none;
		box-sizing: border-box;
		width: 14px;
		height: 14px;
		border: 2px solid var(--route-color);
		border-radius: 50%;
	}
	.shown .swatch {
		background: var(--route-color);
	}
	.text {
		display: grid;
		min-width: 0;
	}
	small {
		color: #595959;
	}
	.action {
		flex: none;
		display: flex;
		padding: 5px;
		border: 1px solid #c7c7c7;
		border-radius: 5px;
		background: #fff;
		color: #1d70b8;
		cursor: pointer;
	}
	.action:hover {
		background: #eef3fb;
	}
	.delete {
		color: #b00020;
	}
	.delete:hover {
		background: #fdecee;
	}
	.empty {
		margin: 8px 0 0;
		color: #666;
	}
</style>
