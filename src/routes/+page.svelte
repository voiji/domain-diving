<script lang="ts">
	import { AlertTriangle, ArrowRight, Loader2, RotateCcw, Square } from '@lucide/svelte';
	import AdHocCheck from '$lib/components/AdHocCheck.svelte';
	import CandidatesList from '$lib/components/CandidatesList.svelte';
	import EngineBadge from '$lib/components/EngineBadge.svelte';
	import FavoritesPanel from '$lib/components/FavoritesPanel.svelte';
	import Flap from '$lib/components/Flap.svelte';
	import HistoryPanel from '$lib/components/HistoryPanel.svelte';
	import TldPickerPanel from '$lib/components/TldPicker.svelte';
	import { TARGET_AVAILABLE } from '$lib/names';
	import { RERANKER_MODELS } from '$lib/reranker';
	import { DomainSearch } from '$lib/state/domain-search.svelte';
	import { engine } from '$lib/state/engine.svelte';
	import { favorites } from '$lib/state/favorites.svelte';
	import { history } from '$lib/state/history.svelte';
	import { rerankerState } from '$lib/state/reranker.svelte';
	import { TldPicker } from '$lib/state/tld-picker.svelte';
	import { type Tone, toneState } from '$lib/state/tone.svelte';
	import type { HistorySession } from '$lib/storage';

	const EXAMPLE_PROMPTS = [
		'a meditation app for new parents that times exercises to the baby nap',
		'an indie newsletter about lesser-known European trains',
		'a marketplace for handmade ceramic mugs from small studios',
	];

	const TONES: { id: Tone; label: string; hint: string }[] = [
		{ id: 'safe', label: 'Safe', hint: 'Literal names that use the words of your idea.' },
		{ id: 'balanced', label: 'Balanced', hint: 'A mix of literal and brandable names.' },
		{ id: 'wild', label: 'Wild', hint: 'Brandable, oblique names with no topic words.' },
	];

	let idea = $state('');
	let error = $state<string | null>(null);
	let copiedDomain = $state<string | null>(null);
	let ideaInput: HTMLTextAreaElement | undefined = $state();
	let progressEl: HTMLDivElement | undefined = $state();
	let ideaError = $state<string | null>(null);

	const tld = new TldPicker({ onError: (m) => (error = m) });
	const search = new DomainSearch({
		engine,
		getTlds: () => tld.allowed,
		onError: (m) => (error = m),
	});

	// Save the just-finished run to history.
	let lastSavedSessionId: string | null = null;
	$effect(() => {
		if (search.phase !== 'done' || !search.session || search.attempts.length === 0) return;
		if (lastSavedSessionId === search.session.id) return;
		lastSavedSessionId = search.session.id;
		history.save({
			id: search.session.id,
			idea,
			startedAt: search.session.startedAt,
			endedAt: Date.now(),
			attempts: search.attempts,
			tlds: Array.from(tld.allowed),
		});
	});

	function start() {
		if (search.isWorking || engine.state === 'detecting') return;
		if (!idea.trim()) {
			ideaError = 'Describe the idea first.';
			ideaInput?.focus();
			return;
		}
		if (tld.allowed.size === 0) {
			error = 'Pick at least one ending.';
			return;
		}
		ideaError = null;
		error = null;
		search.start(idea.trim());
		// On narrow screens the board sits below the controls, so bring the
		// progress line into view to show that the search started.
		if (window.innerWidth < 1024) {
			const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			progressEl?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
		}
	}
	function findMore() {
		error = null;
		search.findMore(idea.trim());
	}

	function reset() {
		search.reset();
		idea = '';
		error = null;
	}

	function useExample(ex: string) {
		idea = ex;
		ideaInput?.focus();
	}

	function loadHistorySession(s: HistorySession) {
		search.loadSession(s);
		idea = s.idea;
		tld.setAllowed(new Set(s.tlds));
		error = null;
		if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function copy(domain: string) {
		navigator.clipboard?.writeText(domain);
		copiedDomain = domain;
		setTimeout(() => {
			if (copiedDomain === domain) copiedDomain = null;
		}, 1400);
	}

	const statusLine = $derived.by((): string | null => {
		// Pure prep, nothing else in flight: say honestly that this cannot be
		// cancelled. Model weights download once and there is no abort hook.
		if (engine.state === 'loading' && !search.canCancel)
			return 'Preparing the model. This happens on the first run only and can take a minute.';
		if (engine.state === 'loading') return 'Preparing the model…';
		if (search.phase === 'generating') {
			return search.available.length > 0
				? `Need a few more. Writing round ${search.round}…`
				: `Writing names${search.round > 1 ? `, round ${search.round}` : ''}…`;
		}
		if (search.phase === 'checking') {
			const { checked, total } = search.progress;
			return `Checking round ${search.round}: ${checked} of ${total}`;
		}
		if (search.phase === 'done' && search.available.length === 0)
			return 'No free names this time. Try a different angle, or run it again.';
		if (search.phase === 'done' && search.available.length < TARGET_AVAILABLE)
			return `Stopped at ${search.available.length}. Press "Find more names" to keep going.`;
		return null;
	});

	// Coarse message for screen readers: phase changes and found counts only,
	// never the per-name check counter, so the live region does not chatter.
	const liveMessage = $derived.by((): string => {
		if (engine.state === 'loading') return 'Preparing the model.';
		if (search.phase === 'generating') return `Writing names, round ${search.round}.`;
		if (search.phase === 'checking')
			return `Checking names. ${search.available.length} available so far.`;
		if (search.phase === 'done')
			return `Search finished. ${search.available.length} available names.`;
		return '';
	});

	const nowChecking = $derived(search.attempts.find((a) => a.status === 'checking') ?? null);
	const takenCount = $derived(search.attempts.filter((a) => a.status === 'taken').length);

	const canStart = $derived(engine.state !== 'detecting');
	const showReset = $derived(
		(search.available.length > 0 || search.phase === 'done') && !search.isWorking,
	);
	const showFindMore = $derived(search.phase === 'done' && search.available.length > 0);
	const boardIdle = $derived(search.attempts.length === 0 && !search.isWorking);
	const activeTone = $derived(TONES.find((t) => t.id === toneState.tone) ?? TONES[1]);

	$effect(() => {
		engine.ensureSelection().then((sel) => {
			console.log('Engine selection :', sel);
		});
	});
</script>

{#snippet restingBoard()}
	<div aria-hidden="true">
		<div class="flex justify-between py-2 border-b border-line">
			<span class="board-label">Name</span>
			<span class="board-label pr-1">Price</span>
		</div>
		{#each [11, 8, 13] as n, row (row)}
			<div class="flex items-center justify-between py-4 border-b border-line">
				<div class="flex text-xl font-cond font-semibold">
					{#each Array(n) as _, i (i)}
						<span class="flap-tile w-[0.5em]"></span>
					{/each}
				</div>
				<div class="flex text-xl font-cond">
					{#each Array(3) as _, i (i)}
						<span class="flap-tile w-[0.5em]"></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
{/snippet}

<svelte:head>
	<meta
		name="description"
		content="Describe an idea in one sentence. A model on your machine suggests domain names, and a DNS check keeps only the ones still free."
	>
</svelte:head>

<div class="min-h-screen flex flex-col bg-board text-chalk">
	<header
		class="flex items-center justify-between gap-4 px-4 sm:px-6 h-16 border-b border-line bg-board"
	>
		<span class="font-cond font-bold text-xl uppercase tracking-[0.08em] shrink-0">
			Domain Divining
		</span>
		<EngineBadge
			state={engine.state}
			label={engine.label}
			icon={engine.icon}
			profile={engine.deviceProfile}
		/>
	</header>

	<div
		class="flex-1 grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr]"
	>
		<!-- Controls -->
		<section
			aria-label="Search"
			class={`bg-panel border-b lg:border-b-0 lg:border-r border-line px-4 sm:px-6 pt-8 pb-6 lg:col-start-1 lg:row-start-1 ${history.list.length > 0 ? '' : 'lg:row-span-2'}`}
		>
			<h1 class="font-cond font-semibold text-[2rem] leading-[1.05] tracking-[0.01em] text-balance">
				Names you can actually buy.
			</h1>
			<p class="mt-2 text-base text-dim leading-relaxed">
				Describe the idea in one sentence. A model suggests names, and a DNS check keeps only the
				ones that look free.
			</p>

			<form
				class="mt-7 space-y-6"
				onsubmit={(e) => {
					e.preventDefault();
					start();
				}}
			>
				<div>
					<label for="idea" class="board-label block mb-2">Your idea</label>
					<textarea
						id="idea"
						bind:this={ideaInput}
						bind:value={idea}
						placeholder="A meditation app for new parents that pairs a 5-minute exercise with the baby's nap timer"
						rows={4}
						aria-describedby={ideaError ? "idea-error idea-hint" : "idea-hint"}
						aria-invalid={ideaError ? true : undefined}
						oninput={() => (ideaError = null)}
						class="w-full rounded-sm bg-board border border-line-strong px-3 py-2.5 text-base leading-relaxed text-chalk placeholder:text-faint focus:border-amber focus:outline-none resize-y disabled:opacity-60"
						disabled={search.isWorking}
						onkeydown={(e) => {
							if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
								e.preventDefault();
								start();
							}
						}}
					></textarea>
					{#if ideaError}
						<p id="idea-error" class="mt-1.5 text-sm text-gone">{ideaError}</p>
					{/if}
					<p id="idea-hint" class="mt-1 text-xs text-faint">
						Press Ctrl or ⌘ with Enter to search.
					</p>
				</div>

				<TldPickerPanel {tld} disabled={search.isWorking} />

				<fieldset disabled={search.isWorking}>
					<legend class="board-label mb-2">Tone</legend>
					<div class="grid grid-cols-3 rounded-sm border border-line-strong p-0.5 gap-0.5">
						{#each TONES as t (t.id)}
							{@const on = toneState.tone === t.id}
							<button
								type="button"
								onclick={() => (toneState.tone = t.id)}
								aria-pressed={on}
								class={`min-h-9 rounded-[1px] font-cond font-semibold text-base uppercase tracking-[0.06em] transition-colors disabled:opacity-50 ${
									on ? 'bg-raised text-chalk' : 'text-faint hover:text-chalk'
								}`}
							>
								{t.label}
							</button>
						{/each}
					</div>
					<p class="mt-2 text-sm text-dim">{activeTone.hint}</p>
				</fieldset>

				<div class="flex items-center gap-4 flex-wrap">
					{#if search.canCancel}
						<button
							type="button"
							onclick={search.cancel}
							class="flex-1 inline-flex items-center justify-center gap-2.5 min-h-12 px-5 rounded-sm border border-chalk/70 font-cond font-semibold text-lg uppercase tracking-[0.06em] text-chalk hover:bg-raised transition-colors"
						>
							<Square size={13} fill="currentColor" aria-hidden="true" />
							Stop search
						</button>
					{:else if search.isWorking}
						<span
							class="flex-1 inline-flex items-center justify-center gap-2.5 min-h-12 px-5 rounded-sm bg-raised font-cond font-semibold text-lg uppercase tracking-[0.06em] text-dim"
						>
							<Loader2 size={17} class="animate-spin" aria-hidden="true" />
							Preparing model
						</span>
					{:else}
						<button
							type="submit"
							disabled={!canStart}
							class="group flex-1 inline-flex items-center justify-center gap-2.5 min-h-12 px-5 rounded-sm bg-amber text-board font-cond font-bold text-lg uppercase tracking-[0.06em] shadow-[0_2px_8px_rgb(245_179_1/0.18)] hover:brightness-110 transition disabled:bg-raised disabled:text-faint disabled:shadow-none disabled:cursor-not-allowed"
						>
							Find names
							<ArrowRight
								size={18}
								class="transition-transform duration-200 group-hover:translate-x-0.5 group-disabled:translate-x-0"
								aria-hidden="true"
							/>
						</button>
					{/if}
					{#if showReset}
						<button
							type="button"
							onclick={reset}
							class="inline-flex items-center gap-1.5 min-h-8 text-sm text-dim hover:text-chalk"
						>
							<RotateCcw size={14} aria-hidden="true" />
							Start over
						</button>
					{/if}
				</div>
			</form>

			{#if error}
				<div
					role="alert"
					class="mt-4 flex items-start gap-2.5 rounded-sm border border-gone/50 bg-gone-soft px-3 py-2.5 text-sm text-chalk"
				>
					<AlertTriangle size={16} class="shrink-0 mt-0.5 text-gone" aria-hidden="true" />
					<span>{error}</span>
				</div>
			{/if}

			<div class="mt-8">
				<AdHocCheck
					allowed={tld.allowed}
					{favorites}
					onCopy={copy}
					{copiedDomain}
					disabled={search.isWorking}
				/>
			</div>

			{#if import.meta.env.DEV}
				<div
					class="mt-6 flex flex-wrap items-center gap-3 rounded-sm border border-dashed border-line-strong px-3 py-2 text-xs text-faint"
				>
					<span>Dev · reranker</span>
					<label class="inline-flex items-center gap-1.5 cursor-pointer">
						<input type="checkbox" bind:checked={rerankerState.enabled} class="accent-amber">
						{rerankerState.enabled ? 'on' : 'off'}
					</label>
					<select
						bind:value={rerankerState.modelId}
						disabled={!rerankerState.enabled}
						aria-label="Reranker model"
						class="bg-board border border-line-strong rounded-sm px-1 text-xs disabled:opacity-50"
					>
						{#each RERANKER_MODELS as m (m)}
							<option value={m}>{m.split('/').pop()}</option>
						{/each}
					</select>
					<label class="inline-flex items-center gap-1.5">
						thr
						<input
							type="number"
							min="0"
							max="1"
							step="0.05"
							bind:value={rerankerState.threshold}
							disabled={!rerankerState.enabled}
							class="w-14 bg-board border border-line-strong rounded-sm px-1 text-xs disabled:opacity-50"
						>
					</label>
					{#if rerankerState.loading}
						<span>loading…</span>
					{/if}
					{#if rerankerState.rounds.length > 0}
						{@const totals = rerankerState.rounds.reduce(
							(acc, r) => ({
								agree: acc.agree + r.agreement,
								disagree: acc.disagree + r.disagreement,
							}),
							{ agree: 0, disagree: 0 },
						)}
						<span>agree {totals.agree} · disagree {totals.disagree}</span>
					{/if}
				</div>
			{/if}
		</section>

		<!-- Board -->
		<main
			class="min-w-0 px-4 sm:px-8 pt-8 pb-10 lg:col-start-2 lg:row-start-1 xl:row-span-2"
			aria-busy={search.isWorking}
		>
			<div class="sr-only" aria-live="polite">{liveMessage}</div>

			<div
				bind:this={progressEl}
				class="mb-6 scroll-mt-4 min-h-12 flex items-center gap-x-6 gap-y-2 flex-wrap rounded-sm border border-line bg-panel px-4 py-2.5"
			>
				{#if statusLine}
					<p class="flex items-center gap-2.5 text-sm text-chalk">
						{#if search.isWorking}
							<span
								class="animate-pulse-dot size-2 rounded-full bg-amber"
								aria-hidden="true"
							></span>
						{/if}
						{statusLine}
					</p>
				{:else if search.attempts.length > 0}
					<p class="text-sm text-dim">Search finished.</p>
				{:else}
					<p class="text-sm text-dim">Ready when you are.</p>
				{/if}
				{#if nowChecking}
					<p class="flex items-center gap-2 text-sm text-dim" aria-hidden="true">
						Now
						<Flap text={nowChecking.domain} class="text-base text-chalk" />
					</p>
				{/if}
				{#if search.attempts.length > 0}
					<dl class="ml-auto flex items-baseline gap-4 text-sm">
						<div class="flex gap-1.5">
							<dt class="text-dim">Tried</dt>
							<dd class="text-chalk">{search.attempts.length}</dd>
						</div>
						<div class="flex gap-1.5">
							<dt class="text-dim">Taken</dt>
							<dd class="text-chalk">{takenCount}</dd>
						</div>
						<div class="flex gap-1.5">
							<dt class="text-dim">Free</dt>
							<dd class="text-go">
								{search.available.length}<span class="text-dim">/{TARGET_AVAILABLE}</span>
							</dd>
						</div>
					</dl>
				{/if}
			</div>

			{#if boardIdle}
				<section aria-labelledby="empty-heading">
					<h2
						id="empty-heading"
						class="pb-3 border-b border-line font-cond font-semibold text-2xl uppercase tracking-[0.04em]"
					>
						Available <span class="text-dim">0</span>
					</h2>
					{@render restingBoard()}
					<p class="mt-6 text-base text-dim max-w-[52ch] leading-relaxed">
						Free names land here as the check confirms them. Taken names never stay on the board.
					</p>
					<div class="mt-6">
						<h3 class="board-label mb-2">Try an idea</h3>
						<ul class="space-y-1">
							{#each EXAMPLE_PROMPTS as ex (ex)}
								<li>
									<button
										type="button"
										onclick={() => useExample(ex)}
										class="min-h-8 text-left text-base text-chalk/90 hover:text-amber underline decoration-line-strong underline-offset-4 hover:decoration-amber"
									>
										{ex}
									</button>
								</li>
							{/each}
						</ul>
					</div>
				</section>
			{:else}
				<CandidatesList
					attempts={search.attempts}
					{idea}
					{favorites}
					onCopy={copy}
					{copiedDomain}
				/>
				{#if search.available.length === 0 && search.isWorking}
					{@render restingBoard()}
				{/if}
			{/if}

			{#if showFindMore}
				<div class="mt-8">
					<button
						type="button"
						onclick={findMore}
						disabled={search.isWorking}
						class="inline-flex items-center gap-2 min-h-11 px-5 rounded-sm border border-amber/70 font-cond font-semibold text-lg uppercase tracking-[0.06em] text-amber hover:bg-amber-soft transition-colors disabled:opacity-40"
					>
						Find more names
						<ArrowRight size={17} aria-hidden="true" />
					</button>
				</div>
			{/if}

			<p class="mt-12 pt-4 border-t border-line text-xs text-faint leading-relaxed max-w-[70ch]">
				Availability comes from public DNS and is an estimate: a registered domain with no DNS
				records also shows as free. Prices are rough first-year list prices, so confirm them at
				checkout. Your shortlist and recent searches stay in this browser.
			</p>
		</main>

		<!-- Shortlist -->
		<aside
			aria-label="Shortlist"
			class="min-w-0 border-t xl:border-t-0 xl:border-l border-line px-4 sm:px-8 xl:px-6 pt-8 pb-8 lg:col-start-2 lg:row-start-2 xl:col-start-3 xl:row-start-1 xl:row-span-2"
		>
			<FavoritesPanel {favorites} onCopy={copy} currentIdea={idea} />
		</aside>

		<!-- Recent searches -->
		{#if history.list.length > 0}
			<div
				class="bg-panel border-t lg:border-r border-line px-4 sm:px-6 pb-8 lg:col-start-1 lg:row-start-2"
			>
				<HistoryPanel {history} onLoad={loadHistorySession} />
			</div>
		{/if}
	</div>
</div>
