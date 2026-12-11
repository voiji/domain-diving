<script lang="ts">
	import { Check, Copy, Star } from '@lucide/svelte';
	import { type AttemptRow, extractKeywords, relevanceScore } from '$lib/names';
	import type { FavoritesStore } from '$lib/state/favorites.svelte';
	import { rerankerState } from '$lib/state/reranker.svelte';
	import { priceFor, tldOf } from '$lib/tlds';
	import Flap from './Flap.svelte';
	import RegisterLink from './RegisterLink.svelte';

	type SortMode = 'default' | 'relevance' | 'shortest' | 'tld';

	interface Props {
		attempts: AttemptRow[];
		idea: string;
		favorites: FavoritesStore;
		onCopy: (domain: string) => void;
		copiedDomain: string | null;
	}

	let { attempts, idea, favorites, onCopy, copiedDomain }: Props = $props();
	let sortMode = $state<SortMode>('default');

	// Only available names join the board. Unknown and error results can still be
	// free, so they get their own quiet line. Taken names never stay on screen.
	const available = $derived(attempts.filter((a) => a.status === 'available'));
	const unconfirmed = $derived(
		attempts.filter((a) => a.status === 'unknown' || a.status === 'error'),
	);

	const sorted = $derived.by(() => {
		if (sortMode === 'shortest')
			return [...available].sort((a, b) => a.domain.length - b.domain.length);
		if (sortMode === 'tld')
			return [...available].sort(
				(a, b) =>
					tldOf(a.domain).localeCompare(tldOf(b.domain)) || a.domain.localeCompare(b.domain),
			);
		if (sortMode === 'relevance') {
			const kws = extractKeywords(idea);
			return [...available].sort(
				(a, b) =>
					relevanceScore(b.domain, kws) - relevanceScore(a.domain, kws) ||
					a.domain.length - b.domain.length,
			);
		}
		return available;
	});

	function dimFrom(domain: string): number {
		return domain.length - tldOf(domain).length - 1;
	}
</script>

{#snippet actions(row: AttemptRow, starred: boolean, copied: boolean)}
	<div class="flex items-center sm:justify-end gap-1">
		<button
			type="button"
			onclick={() => favorites.toggle(row, idea)}
			class={`inline-grid place-items-center size-8 rounded-sm hover:bg-raised transition-colors ${starred ? 'text-amber' : 'text-faint hover:text-chalk'}`}
			aria-label={starred
										? `Remove ${row.domain} from shortlist`
										: `Add ${row.domain} to shortlist`}
			aria-pressed={starred}
		>
			<Star size={16} fill={starred ? 'currentColor' : 'none'} aria-hidden="true" />
		</button>
		<button
			type="button"
			onclick={() => onCopy(row.domain)}
			class="inline-grid place-items-center size-8 rounded-sm text-faint hover:text-chalk hover:bg-raised transition-colors"
			aria-label={copied ? `Copied ${row.domain}` : `Copy ${row.domain}`}
		>
			{#if copied}
				<Check size={16} class="text-go" aria-hidden="true" />
			{:else}
				<Copy size={15} aria-hidden="true" />
			{/if}
		</button>
		<RegisterLink domain={row.domain} />
	</div>
{/snippet}

<section aria-labelledby="board-heading">
	<div class="flex items-end justify-between gap-4 flex-wrap pb-3 border-b border-line">
		<h2 id="board-heading" class="font-cond font-semibold text-2xl uppercase tracking-[0.04em]">
			Available
			<span class="ml-1.5 text-dim">{available.length}</span>
		</h2>
		{#if available.length > 1}
			<label class="flex items-center gap-2 board-label">
				Sort by
				<select
					bind:value={sortMode}
					class="min-h-8 rounded-sm bg-panel border border-line-strong px-2 font-sans text-sm normal-case tracking-normal text-chalk"
				>
					<option value="default">Order found</option>
					<option value="relevance">Closest to idea</option>
					<option value="shortest">Shortest</option>
					<option value="tld">Ending</option>
				</select>
			</label>
		{/if}
	</div>

	{#if available.length > 0}
		<table class="w-full border-collapse">
			<caption class="sr-only">
				Available domain names
			</caption>
			<thead class="hidden sm:table-header-group">
				<tr class="border-b border-line">
					<th scope="col" class="py-2 text-left board-label">Name</th>
					<th scope="col" class="py-2 pr-4 text-right board-label whitespace-nowrap">Price</th>

					<th scope="col" class="py-2 text-right"><span class="sr-only">Actions</span></th>
				</tr>
			</thead>
			<tbody>
				{#each sorted as row (row.domain)}
					{@const price = priceFor(row.domain)}
					{@const starred = favorites.has(row.domain)}
					{@const copied = copiedDomain === row.domain}
					<tr class="border-b border-line">
						<td class="py-4 pr-3 align-top min-w-0 max-w-0 w-full">
							<button
								type="button"
								onclick={() => onCopy(row.domain)}
								class="block text-lg sm:text-xl font-semibold text-chalk rounded-sm max-w-full overflow-hidden"
								title="Copy {row.domain}"
							>
								<Flap text={row.domain} dimFrom={dimFrom(row.domain)} />
							</button>
							{#if row.rationale}
								<p class="mt-1 text-sm text-faint leading-snug truncate">{row.rationale}</p>
							{/if}
							{#if price !== null}
								<p class="mt-1 sm:hidden text-sm text-faint">~${price} first year</p>
							{/if}
							<div class="mt-1 -ml-2 sm:hidden">{@render actions(row, starred, copied)}</div>
							{#if rerankerState.enabled}
								{@const cosine = rerankerState.cosineFor(row.domain)}
								{#if cosine !== null}
									<p
										class="mt-1 text-xs"
										class:text-go={cosine >= rerankerState.threshold}
										class:text-faint={cosine < rerankerState.threshold}
										title="cosine similarity (idea vs stem+rationale)"
									>
										cos {cosine.toFixed(2)}
									</p>
								{/if}
							{/if}
						</td>
						<td
							class="hidden sm:table-cell py-4 pr-4 align-top text-right text-dim whitespace-nowrap"
						>
							<span class="leading-[1.9rem]">{price !== null ? `~$${price}` : '—'}</span>
						</td>

						<td class="hidden sm:table-cell py-4 align-top">
							{@render actions(row, starred, copied)}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	{#if unconfirmed.length > 0}
		<div class="mt-5 text-sm text-dim">
			<h3 class="board-label mb-1.5">Could not confirm · {unconfirmed.length}</h3>
			<p class="mb-2 text-faint">
				The DNS check did not answer for these. They can still be free. Check one again with "Check
				one name".
			</p>
			<ul class="flex flex-wrap gap-x-4 gap-y-1">
				{#each unconfirmed as r (r.domain)}
					<li class="font-cond text-base text-chalk/80">{r.domain}</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
