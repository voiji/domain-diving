<script lang="ts">
	// Collapsible "check a specific domain" pill + expanded form + result rows.
	// Visual language matches the rest of the page (paper, serif headlines, mono chrome).

	import { Copy, Loader2, Plus, Star, X } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { AdHocCheckStore, type AdHocResult } from '$lib/state/ad-hoc-check.svelte';
	import type { FavoritesStore } from '$lib/state/favorites.svelte';
	import RegisterLink from './RegisterLink.svelte';

	interface Props {
		allowed: Set<string>;
		favorites: FavoritesStore;
		onCopy: (domain: string) => void;
		copiedDomain: string | null;
		disabled?: boolean;
	}

	let { allowed, favorites, onCopy, copiedDomain, disabled = false }: Props = $props();

	const ad = new AdHocCheckStore();
	let expanded = $state(false);

	onDestroy(() => ad.dispose());

	function submit() {
		ad.check(allowed);
	}

	function close() {
		ad.clear();
		ad.query = '';
		expanded = false;
	}

	function statusChipClass(status: AdHocResult['status']): string {
		if (status === 'available') return 'text-moss';
		if (status === 'taken') return 'text-stone-400';
		return '';
	}
</script>

{#if !expanded}
	<button
		onclick={() => (expanded = true)}
		class="mt-6 inline-flex items-center gap-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500 border border-ink/15 hover:text-ink hover:border-ink transition-colors"
	>
		<Plus size={11} />
		check a specific domain
	</button>
{:else}
	<div class="mt-6 pt-4 border-t border-ink/10 animate-fade-up">
		<div class="flex items-center justify-between mb-2">
			<label class="block font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500">
				check a specific domain
			</label>
			<button
				onclick={close}
				aria-label="Close"
				class="text-stone-400 hover:text-ink transition-colors"
			>
				<X size={14} />
			</button>
		</div>
		<div class="flex items-end gap-3">
			<input
				type="text"
				bind:value={ad.query}
				onkeydown={(e) => {
					if (e.key === 'Enter' && !disabled && !ad.isChecking) submit();
				}}
				placeholder="pdfify.io  —  or just  pdfify  for all your TLDs"
				class="flex-1 bg-transparent border-0 border-b border-ink px-0 py-2 font-serif text-base placeholder:text-stone-400 focus:outline-none"
			>
			<button
				onclick={submit}
				disabled={disabled || ad.isChecking || !ad.query.trim()}
				class="inline-flex items-center gap-2 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.2em] border-2 border-ink text-ink transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0"
			>
				{#if ad.isChecking}
					<Loader2 size={11} class="animate-spin" />
					checking
				{:else}
					check
				{/if}
			</button>
		</div>
		{#if ad.error}
			<p class="mt-2 font-serif italic text-sm text-clay-dark">{ad.error}</p>
		{/if}
		{#if disabled && !ad.error}
			<p class="mt-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400">
				waiting for the main search to finish…
			</p>
		{/if}
		{#if ad.results.length > 0}
			<ul class="mt-4">
				{#each ad.results as r, i (r.domain)}
					{@const isAvailable = r.status === 'available'}
					{@const isError = r.status === 'error'}
					{@const isUnknown = r.status === 'unknown'}
					{@const isTaken = r.status === 'taken'}
					{@const starred = favorites.has(r.domain)}
					{@const copied = copiedDomain === r.domain}
					<li
						class="animate-fade-up py-2 flex items-center gap-3 md:gap-4 border-b border-ink/10"
						style={`animation-delay: ${Math.min(i, 8) * 25}ms;`}
					>
						<button
							onclick={() => isAvailable && onCopy(r.domain)}
							disabled={!isAvailable}
							class={`font-mono text-[15px] text-left shrink-0 transition-opacity ${
								isAvailable
									? 'font-medium hover:opacity-70'
									: isTaken
										? 'text-stone-400 line-through cursor-default'
										: 'text-stone-500 cursor-default'
							}`}
							title={isAvailable ? 'Copy domain' : undefined}
						>
							{r.domain}
						</button>
						{#if isAvailable}
							<span
								class={`font-mono text-[9px] uppercase tracking-[0.25em] shrink-0 ${statusChipClass(r.status)}`}
							>
								available
							</span>
						{:else if isTaken}
							<span
								class={`font-mono text-[9px] uppercase tracking-[0.25em] shrink-0 ${statusChipClass(r.status)}`}
							>
								taken
							</span>
						{/if}
						{#if r.price !== null && isAvailable}
							<span
								class="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0"
								title="approximate first-year registrar price; confirm at checkout"
							>
								~${r.price}/yr
							</span>
						{/if}
						<div class="flex items-center gap-3 shrink-0 ml-auto">
							{#if isAvailable}
								{#if copied}
									<span class="font-mono text-[9px] uppercase tracking-[0.25em] text-stone-500"
										>copied</span
									>
								{/if}
								<button
									onclick={() => favorites.toggle({ domain: r.domain, rationale: '' }, '')}
									class={`inline-flex items-center transition-colors ${starred ? 'text-rust' : 'text-mute'}`}
									aria-label={starred ? 'Remove from favorites' : 'Save to favorites'}
									aria-pressed={starred}
									title={starred ? 'Saved' : 'Save'}
								>
									<Star size={12} fill={starred ? 'currentColor' : 'none'} />
								</button>
								<button
									onclick={() => onCopy(r.domain)}
									class="inline-flex items-center font-mono text-stone-400 hover:text-stone-900 transition-colors"
									aria-label="Copy"
								>
									<Copy size={11} />
								</button>
								<RegisterLink domain={r.domain} />
							{/if}
							{#if isError}
								<span class="font-mono text-[10px] uppercase tracking-[0.2em] text-clay-dark">
									couldn't reach DNS
								</span>
							{/if}
							{#if isUnknown}
								<span class="font-serif italic text-sm text-stone-500"> unknown — try again </span>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}
