<script lang="ts">
	import CaretLeftIcon from 'phosphor-svelte/lib/CaretLeftIcon';
	import type { Snippet } from 'svelte';

	let {
		href,
		label,
		children
	}: {
		href: string;
		/** Tooltip and accessible name. Needed when there is no text, so the button is only an icon. */
		label?: string;
		children?: Snippet;
	} = $props();
</script>

<a {href} class:icon-only={!children} title={label} aria-label={label}>
	<CaretLeftIcon size={16} aria-hidden="true" />{@render children?.()}
</a>

<style>
	a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 5px 12px 5px 8px;
		border: 1px solid #c7c7c7;
		border-radius: 6px;
		background: #fff;
		color: #555;
		text-decoration: none;
	}
	.icon-only {
		padding: 6px;
	}
	a:hover {
		background: #f0f0f0;
	}
</style>
