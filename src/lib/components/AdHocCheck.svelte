<script lang="ts">
	// "Check one name": a collapsible form that checks a typed name or domain
	// outside of a search, with result rows in the board's language.

	import { Check, ChevronDown, Copy, Loader2, Star } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { AdHocCheckStore } from '$lib/state/ad-hoc-check.svelte';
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
		if (disabled || ad.isChecking || !ad.query.trim()) return;
		ad.check(allowed);
	}

	function toggle() {
		if (expanded) {
			ad.clear();
			ad.query = '';
		}
		expanded = !expanded;
	}

	const STATUS_TEXT = {
		available: 'Available',
		taken: 'Taken',
		unknown: 'No answer, try again',
		error: 'DNS check failed',
	} as const;
</script>

<div class="border-t border-line pt-4">
	<button
		type="button"
		onclick={toggle}
		aria-expanded={expanded}
		aria-controls="adhoc-panel"
		class="flex w-full items-center justify-between min-h-8 board-label hover:text-chalk"
	>
		Check one name
		<ChevronDown
			size={16}
			class={`transition-transform ${expanded ? 'rotate-180' : ''}`}
			aria-hidden="true"
		/>
	</button>

	{#if expanded}
		<div id="adhoc-panel" class="mt-2">
			<form
				class="flex items-stretch gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<label for="adhoc-input" class="sr-only">Name or domain to check</label>
				<input
					id="adhoc-input"
					type="text"
					bind:value={ad.query}
					placeholder="pdfify.io, or pdfify for all endings"
					autocomplete="off"
					spellcheck="false"
					class="flex-1 min-w-0 min-h-10 rounded-sm bg-board border border-line-strong px-3 text-base text-chalk placeholder:text-faint focus:border-amber focus:outline-none"
				>
				<button
					type="submit"
					disabled={disabled || ad.isChecking || !ad.query.trim()}
					class="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-sm border border-line-strong font-cond font-semibold uppercase tracking-[0.06em] text-chalk hover:border-amber hover:text-amber disabled:opacity-40 disabled:hover:border-line-strong disabled:hover:text-chalk transition-colors"
				>
					{#if ad.isChecking}
						<Loader2 size={14} class="animate-spin" aria-hidden="true" />
						Checking
					{:else}
						Check
					{/if}
				</button>
			</form>

			<div aria-live="polite">
				{#if ad.error}
					<p class="mt-2 text-sm text-gone">{ad.error}</p>
				{:else if disabled}
					<p class="mt-2 text-sm text-faint">You can check a name when the search finishes.</p>
				{/if}
			</div>

			{#if ad.results.length > 0}
				<ul class="mt-3">
					{#each ad.results as r (r.domain)}
						{@const isAvailable = r.status === 'available'}
						{@const starred = favorites.has(r.domain)}
						{@const copied = copiedDomain === r.domain}
						<li class="py-2 border-b border-line">
							<div class="flex items-baseline justify-between gap-3">
								<span
									class={`font-cond text-lg truncate ${
										isAvailable ? 'text-chalk' : 'text-faint line-through decoration-gone/70'
									}`}
								>
									{r.domain}
								</span>
								<span
									class={`text-sm shrink-0 ${
										isAvailable ? 'text-go' : r.status === 'taken' ? 'text-faint' : 'text-dim'
									}`}
								>
									{STATUS_TEXT[r.status]}
									{#if isAvailable && r.price !== null}
										<span class="text-dim"> · ~${r.price}</span>
									{/if}
								</span>
							</div>
							{#if isAvailable}
								<div class="mt-1 -ml-2 flex items-center gap-1">
									<button
										type="button"
										onclick={() => favorites.toggle({ domain: r.domain, rationale: '' }, '')}
										class={`inline-grid place-items-center size-8 rounded-sm hover:bg-raised ${starred ? 'text-amber' : 'text-dim hover:text-chalk'}`}
										aria-label={starred
											? `Remove ${r.domain} from shortlist`
											: `Add ${r.domain} to shortlist`}
										aria-pressed={starred}
									>
										<Star size={16} fill={starred ? 'currentColor' : 'none'} aria-hidden="true" />
									</button>
									<button
										type="button"
										onclick={() => onCopy(r.domain)}
										class="inline-grid place-items-center size-8 rounded-sm text-dim hover:text-chalk hover:bg-raised"
										aria-label={copied ? `Copied ${r.domain}` : `Copy ${r.domain}`}
									>
										{#if copied}
											<Check size={16} class="text-go" aria-hidden="true" />
										{:else}
											<Copy size={15} aria-hidden="true" />
										{/if}
									</button>
									<RegisterLink domain={r.domain} />
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
