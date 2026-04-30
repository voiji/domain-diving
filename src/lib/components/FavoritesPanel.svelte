<script lang="ts">
	import { Star, X } from '@lucide/svelte';
	import type { FavoritesStore } from '$lib/state/favorites.svelte';
	import { priceFor } from '$lib/tlds';

	interface Props {
		favorites: FavoritesStore;
		onCopy: (domain: string) => void;
	}

	let { favorites, onCopy }: Props = $props();
</script>

<details class="mt-12" open>
	<summary
		class="cursor-pointer font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 hover:text-stone-900 transition-colors flex items-center gap-2"
	>
		<Star size={11} class="text-rust fill-current stroke-current" />
		Saved · {favorites.list.length}
	</summary>
	<ul class="mt-3">
		{#each favorites.list as fav (fav.domain)}
			{@const price = priceFor(fav.domain)}
			{@const ideaSnippet = fav.idea.length > 50 ? `${fav.idea.slice(0, 50)}…` : fav.idea}
			<li
				class="py-2 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-3 text-[13px] border-b border-ink/8"
			>
				<button
					onclick={() => onCopy(fav.domain)}
					class="font-mono font-medium text-left hover:opacity-70 transition-opacity shrink-0"
					title="Copy domain"
				>
					{fav.domain}
				</button>
				{#if price !== null}
					<span class="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0"
						>~${price}/yr</span
					>
				{/if}
				<span class="font-serif italic text-stone-500 text-xs leading-snug truncate flex-1 min-w-0">
					from "{ideaSnippet}"
				</span>
				<div class="flex items-center gap-3 shrink-0">
					<a
						href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(fav.domain)}`}
						target="_blank"
						rel="noopener noreferrer"
						class="font-mono text-[10px] uppercase tracking-[0.2em] text-rust hover:opacity-70 transition-opacity"
					>
						register →
					</a>
					<button
						onclick={() => favorites.toggle(fav, fav.idea)}
						class="inline-flex items-center text-stone-400 hover:text-stone-900 transition-colors"
						aria-label="Remove from favorites"
						title="Remove"
					>
						<X size={12} />
					</button>
				</div>
			</li>
		{/each}
	</ul>
</details>
