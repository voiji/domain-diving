<script lang="ts">
	import { Copy, Loader2, Star } from '@lucide/svelte';
	import { type AttemptRow, type AttemptStatus, extractKeywords, relevanceScore } from '$lib/names';
	import type { FavoritesStore } from '$lib/state/favorites.svelte';
	import { rerankerState } from '$lib/state/reranker.svelte';
	import { priceFor, tldOf } from '$lib/tlds';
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

	const available = $derived(attempts.filter((a) => a.status === 'available'));
	const others = $derived(attempts.filter((a) => a.status !== 'available'));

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

	function dotColor(status: AttemptStatus): string {
		if (status === 'available') return 'bg-moss';
		if (status === 'taken') return 'bg-rust';
		return 'bg-mute';
	}
</script>

<section>
	<div class="flex items-center justify-between mb-3 pb-2 gap-4 flex-wrap border-b border-ink/20">
		<h2 class="font-serif font-[350] text-2xl italic">
			Candidates
			<span class="ml-3 font-mono text-[10px] not-italic uppercase tracking-[0.25em] text-moss">
				{available.length}
				available
			</span>
			<span
				class="ml-2 font-mono text-[10px] not-italic uppercase tracking-[0.25em] text-stone-400"
			>
				· {attempts.length} tried
			</span>
		</h2>
		{#if available.length > 1}
			<label
				class="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500"
			>
				sort
				<select
					bind:value={sortMode}
					class="bg-transparent border-b border-stone-400 font-mono text-[10px] uppercase tracking-[0.2em] focus:outline-none cursor-pointer pr-1"
				>
					<option value="default">found</option>
					<option value="relevance">relevance</option>
					<option value="shortest">shortest</option>
					<option value="tld">tld</option>
				</select>
			</label>
		{/if}
	</div>

	{#if available.length > 0}
		<ul>
			{#each sorted as row, i (row.domain)}
				{@const price = priceFor(row.domain)}
				{@const starred = favorites.has(row.domain)}
				{@const copied = copiedDomain === row.domain}
				<li
					class="animate-fade-up py-2.5 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-4 border-b border-ink/10"
					style={`animation-delay: ${Math.min(i, 8) * 25}ms;`}
				>
					<button
						onclick={() => onCopy(row.domain)}
						class="font-mono text-base md:text-[15px] font-medium text-left hover:opacity-70 transition-opacity shrink-0"
						title="Copy domain"
					>
						{row.domain}
					</button>
					{#if price !== null}
						<span
							class="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0"
							title="approximate first-year registrar price; confirm at checkout"
						>
							~${price}/yr
						</span>
					{/if}
					{#if rerankerState.enabled}
						{@const cosine = rerankerState.cosineFor(row.domain)}
						{#if cosine !== null}
							<span
								class="font-mono text-[10px] tracking-[0.15em] shrink-0"
								class:text-moss={cosine >= rerankerState.threshold}
								class:text-stone-400={cosine < rerankerState.threshold}
								title="cosine similarity (idea vs stem+rationale)"
							>
								cos {cosine.toFixed(2)}
							</span>
						{/if}
					{/if}
					{#if row.rationale}
						<p
							class="font-serif italic text-stone-500 text-sm leading-snug truncate flex-1 min-w-0"
						>
							{row.rationale}
						</p>
					{/if}
					<div class="flex items-center gap-3 shrink-0">
						{#if copied}
							<span class="font-mono text-[9px] uppercase tracking-[0.25em] text-stone-500"
								>copied</span
							>
						{/if}
						<button
							onclick={() => favorites.toggle(row, idea)}
							class={`inline-flex items-center transition-colors ${starred ? 'text-rust' : 'text-mute'}`}
							aria-label={starred ? 'Remove from favorites' : 'Save to favorites'}
							aria-pressed={starred}
							title={starred ? 'Saved' : 'Save'}
						>
							<Star size={12} fill={starred ? 'currentColor' : 'none'} />
						</button>
						<button
							onclick={() => onCopy(row.domain)}
							class="inline-flex items-center font-mono text-stone-400 hover:text-stone-900 transition-colors"
							aria-label="Copy"
						>
							<Copy size={11} />
						</button>
						<RegisterLink domain={row.domain} />
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	{#if others.length > 0}
		<div class={available.length > 0 ? 'mt-6 pt-4 border-t border-ink/12' : ''}>
			<h3 class="font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 mb-2">
				tried · {others.length}
			</h3>
			<ul class="flex flex-wrap gap-x-3 gap-y-1">
				{#each others as r (r.domain)}
					<li
						class={`animate-fade-up inline-flex items-center gap-1 font-mono text-[10px] ${r.status === 'checking' ? 'text-ink' : 'text-mute'}`}
						title={r.rationale ? `${r.status} — ${r.rationale}` : r.status}
					>
						{#if r.status === 'checking'}
							<Loader2 size={10} class="animate-spin opacity-50" />
						{:else}
							<span
								class={`inline-block w-1.5 h-1.5 rounded-full ${dotColor(r.status)}`}
								aria-label={r.status}
							></span>
						{/if}
						<span class={r.status === 'taken' ? 'line-through' : ''}>{r.domain}</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
