<script lang="ts">
	// The shortlist: saved names in a compare table, so the founder can weigh
	// length, ending and price side by side before registering one.

	import { Star, X } from '@lucide/svelte';
	import type { FavoritesStore } from '$lib/state/favorites.svelte';
	import { priceFor, tldOf } from '$lib/tlds';
	import RegisterLink from './RegisterLink.svelte';

	interface Props {
		favorites: FavoritesStore;
		onCopy: (domain: string) => void;
		/** The idea in the search box. Entries from this idea skip the "From" line. */
		currentIdea?: string;
	}

	let { favorites, onCopy, currentIdea = '' }: Props = $props();

	function stem(domain: string): string {
		return domain.slice(0, domain.length - tldOf(domain).length - 1);
	}
</script>

<section aria-labelledby="shortlist-heading">
	<h2
		id="shortlist-heading"
		class="flex items-baseline gap-2 pb-3 border-b border-line font-cond font-semibold text-2xl uppercase tracking-[0.04em]"
	>
		Shortlist
		<span class="text-dim">{favorites.list.length}</span>
	</h2>

	{#if favorites.list.length === 0}
		<p class="mt-4 text-sm text-dim leading-relaxed max-w-[34ch]">
			Press <Star size={13} class="inline -mt-0.5 text-amber" aria-label="the star" /> on a name to
			save it here. Saved names stay in this browser, so you can compare them later.
		</p>
	{:else}
		<table class="mt-1 w-full border-collapse text-sm">
			<caption class="sr-only">
				Shortlisted names compared by length and price
			</caption>
			<thead>
				<tr class="border-b border-line">
					<th scope="col" class="py-2 text-left board-label">Name</th>
					<th scope="col" class="py-2 px-2 text-right board-label whitespace-nowrap">Letters</th>
					<th scope="col" class="py-2 text-right board-label whitespace-nowrap">Price</th>
				</tr>
			</thead>
			<tbody>
				{#each favorites.list as fav (fav.domain)}
					{@const price = priceFor(fav.domain)}
					<tr class="border-b border-line align-top">
						<td class="pt-2.5 pb-2 pr-2 min-w-0 max-w-0 w-full">
							<button
								type="button"
								onclick={() => onCopy(fav.domain)}
								class="block max-w-full truncate text-left font-cond text-lg leading-tight text-chalk hover:text-amber"
								title="Copy {fav.domain}"
							>
								{stem(fav.domain)}<span class="text-faint">.{tldOf(fav.domain)}</span>
							</button>
							{#if fav.idea && fav.idea.trim() !== currentIdea.trim()}
								<p class="mt-0.5 text-xs text-faint truncate" title={fav.idea}>From “{fav.idea}”</p>
							{/if}
							<div class="mt-1 -ml-1 flex items-center gap-1">
								<RegisterLink domain={fav.domain} />
								<button
									type="button"
									onclick={() => favorites.toggle(fav, fav.idea)}
									class="inline-flex items-center gap-1 min-h-6 px-1 text-xs text-faint hover:text-gone"
									aria-label="Remove {fav.domain} from shortlist"
								>
									<X size={12} aria-hidden="true" />
									Remove
								</button>
							</div>
						</td>
						<td class="pt-3 px-2 text-right text-dim">{stem(fav.domain).length}</td>
						<td class="pt-3 text-right text-dim whitespace-nowrap">
							{price !== null ? `~$${price}` : '—'}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</section>
