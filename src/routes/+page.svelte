<script lang="ts">
	import { AlertTriangle, Loader2, RotateCcw, Sparkles, X } from '@lucide/svelte';
	import AdHocCheck from '$lib/components/AdHocCheck.svelte';
	import CandidatesList from '$lib/components/CandidatesList.svelte';
	import EngineBadge from '$lib/components/EngineBadge.svelte';
	import FavoritesPanel from '$lib/components/FavoritesPanel.svelte';
	import HistoryPanel from '$lib/components/HistoryPanel.svelte';
	import TldPickerPanel from '$lib/components/TldPicker.svelte';
	import { TARGET_AVAILABLE } from '$lib/names';
	import { RERANKER_MODELS, type RerankerModelId } from '$lib/reranker';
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
		{ id: 'safe', label: 'Safe', hint: 'Literal, on-topic, predictable' },
		{ id: 'balanced', label: 'Balanced', hint: 'Mixed brandable + literal' },
		{ id: 'wild', label: 'Wild', hint: 'Brandable, oblique, no topic words' },
	];

	let idea = $state('');
	let error = $state<string | null>(null);
	let copiedDomain = $state<string | null>(null);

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
		error = null;
		search.start(idea.trim());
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
		// Pure prep, nothing else inflight: surface honestly that this can't be
		// cancelled — model weights download once and there's no abort hook.
		if (engine.state === 'loading' && !search.canCancel)
			return 'Preparing model — first run only, this can take a minute.';
		if (engine.state === 'loading') return 'Setting up — preparing the model…';
		if (search.phase === 'generating') {
			return search.available.length > 0
				? `Need a few more — generating round ${search.round}…`
				: `Generating candidates${search.round > 1 ? ` — round ${search.round}` : '…'}`;
		}
		if (search.phase === 'checking') {
			const { checked, total } = search.progress;
			return `Checking — ${checked}/${total} this round · ${search.available.length} of ${TARGET_AVAILABLE} found`;
		}
		if (search.phase === 'done' && search.available.length === 0)
			return 'Came up empty. Try a different angle, or run it again.';
		if (search.phase === 'done' && search.available.length < TARGET_AVAILABLE)
			return `Stopped at ${search.available.length}. Tap "find more" to keep digging.`;
		return null;
	});

	const canStart = $derived(
		idea.trim().length > 0 && engine.state !== 'detecting' && tld.allowed.size > 0,
	);
	const showReset = $derived(
		(search.available.length > 0 || search.phase === 'done') && !search.isWorking,
	);
	const showFindMore = $derived(search.phase === 'done' && search.available.length > 0);
	const showExamples = $derived(!idea && search.attempts.length === 0 && search.phase === 'idle');
	const hasAnyContent = $derived(
		search.available.length > 0 || favorites.list.length > 0 || history.list.length > 0,
	);

	$effect(() => {
		engine.ensureSelection().then((sel) => {
			console.log('Engine selection :', sel);
		});
	});
</script>

<div class="paper text-ink min-h-screen w-full">
	<div class="max-w-3xl mx-auto px-6 py-12 md:py-20">
		<header class="mb-12">
			<div
				class="flex items-center gap-2 mb-5 font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500"
			>
				<Sparkles size={12} />
				<span>domain divining</span>
				<span class="flex-1 h-px ml-3 bg-ink/15"></span>
				<EngineBadge
					state={engine.state}
					label={engine.label}
					icon={engine.icon}
					profile={engine.deviceProfile}
				/>
			</div>
			{#if import.meta.env.DEV}
				<div
					class="flex flex-wrap items-center gap-3 mb-5 px-3 py-2 border border-dashed border-ink/20 font-mono text-[10px] uppercase tracking-[0.2em] text-stone-500"
				>
					<span class="text-stone-400">dev · reranker</span>
					<label class="inline-flex items-center gap-1.5 cursor-pointer">
						<input type="checkbox" bind:checked={rerankerState.enabled} class="cursor-pointer">
						{rerankerState.enabled ? 'on' : 'off'}
					</label>
					<select
						bind:value={rerankerState.modelId}
						disabled={!rerankerState.enabled}
						class="bg-transparent border-b border-stone-400 font-mono text-[10px] uppercase tracking-[0.15em] focus:outline-none cursor-pointer pr-1 disabled:opacity-50"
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
							class="w-14 bg-transparent border-b border-stone-400 font-mono text-[10px] focus:outline-none disabled:opacity-50"
						>
					</label>
					{#if rerankerState.loading}
						<span class="text-stone-400">loading…</span>
					{/if}
					{#if rerankerState.rounds.length > 0}
						{@const totals = rerankerState.rounds.reduce(
							(acc, r) => ({
								agree: acc.agree + r.agreement,
								disagree: acc.disagree + r.disagreement,
							}),
							{ agree: 0, disagree: 0 },
						)}
						<span class="text-stone-400 normal-case">
							agree {totals.agree} · disagree {totals.disagree}
						</span>
					{/if}
				</div>
			{/if}
			<h1 class="font-serif font-[350] text-5xl md:text-7xl leading-[0.95] tracking-tight">
				Names you<br>
				<em class="italic font-light">can actually buy.</em>
			</h1>
			<p class="font-serif text-lg md:text-xl text-stone-600 mt-6 max-w-xl leading-snug">
				Tell us what you're building. We'll pick the best model your machine can run —
				browser-native if available, otherwise local, otherwise cloud — and only show you names that
				aren't already spoken for.
			</p>
		</header>

		<div class="mb-10">
			<label class="block font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 mb-3">
				What are you building?
			</label>
			<textarea
				bind:value={idea}
				placeholder="A meditation app for new parents that pairs a 5-minute exercise with the baby's nap timer…"
				rows={3}
				class="w-full bg-transparent border-0 border-b-2 border-ink px-0 py-3 font-serif text-xl md:text-2xl placeholder:text-stone-400 focus:outline-none resize-none transition-colors"
				disabled={search.isWorking}
				onkeydown={(e) => {
					if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') start();
				}}
			></textarea>
			{#if showExamples}
				<div class="mt-3 flex flex-wrap gap-2">
					<span
						class="font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 self-center mr-1"
						>try</span
					>
					{#each EXAMPLE_PROMPTS as ex (ex)}
						<button
							onclick={() => (idea = ex)}
							class="font-serif italic text-sm text-stone-500 hover:text-stone-900 transition-colors text-left"
						>
							"{ex.length > 48 ? `${ex.slice(0, 48)}…` : ex}"
						</button>
					{/each}
				</div>
			{/if}

			<AdHocCheck
				allowed={tld.allowed}
				{favorites}
				onCopy={copy}
				{copiedDomain}
				disabled={search.isWorking}
			/>

			<TldPickerPanel {tld} disabled={search.isWorking} />

			<div class="flex items-center gap-3 mt-5 flex-wrap">
				<span class="font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500">tone</span>
				<div class="inline-flex border border-ink/30">
					{#each TONES as t (t.id)}
						<button
							type="button"
							onclick={() => (toneState.tone = t.id)}
							disabled={search.isWorking}
							title={t.hint}
							class="px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
							class:bg-ink={toneState.tone === t.id}
							class:text-paper={toneState.tone === t.id}
							class:hover:bg-ink={toneState.tone !== t.id}
							class:hover:text-paper={toneState.tone !== t.id}
						>
							{t.label}
						</button>
					{/each}
				</div>
			</div>

			<div class="flex items-center justify-between mt-6 gap-4 flex-wrap">
				{#if search.canCancel}
					<button
						onclick={search.cancel}
						class="group inline-flex items-center gap-3 px-6 py-3 font-mono text-sm uppercase tracking-[0.2em] bg-ink text-paper shadow-block transition-all hover:-translate-y-0.5"
					>
						<span class="relative flex items-center justify-center w-4 h-4">
							<Loader2 size={16} class="animate-spin opacity-60 absolute" />
							<X size={11} strokeWidth={3} class="absolute" />
						</span>
						Cancel
					</button>
				{:else if search.isWorking}
					<span
						class="inline-flex items-center gap-3 px-6 py-3 font-mono text-sm uppercase tracking-[0.2em] bg-ink/5 text-stone-500"
					>
						<Loader2 size={16} class="animate-spin opacity-60" />
						Preparing model…
					</span>
				{:else}
					<button
						onclick={start}
						disabled={!canStart}
						class="group inline-flex items-center gap-3 px-6 py-3 font-mono text-sm uppercase tracking-[0.2em] bg-rust text-white shadow-block transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0"
					>
						Find available names
						<span class="inline-block transition-transform group-hover:translate-x-1">→</span>
					</button>
				{/if}
				{#if showReset}
					<button
						onclick={reset}
						class="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500 hover:text-stone-900 transition-colors"
					>
						<RotateCcw size={12} />
						start over
					</button>
				{/if}
			</div>

			{#if error}
				<div
					class="mt-4 p-3 font-serif italic text-sm flex items-start gap-2 bg-clay text-clay-dark"
				>
					<AlertTriangle size={14} class="shrink-0 mt-0.5" />
					<span>{error}</span>
				</div>
			{/if}
		</div>

		{#if statusLine}
			<div
				class="mb-6 font-mono text-[11px] uppercase tracking-[0.25em] text-stone-500 flex items-center gap-2"
			>
				{#if search.isWorking}
					<span class="animate-blink-soft inline-block w-1.5 h-1.5 rounded-full bg-moss"></span>
				{/if}
				{statusLine}
			</div>
		{/if}

		{#if search.attempts.length > 0}
			<CandidatesList attempts={search.attempts} {idea} {favorites} onCopy={copy} {copiedDomain} />
		{/if}

		{#if showFindMore}
			<div class="mt-10 flex justify-center">
				<button
					onclick={findMore}
					disabled={search.isWorking}
					class="group inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] border-2 border-ink text-ink transition-all hover:-translate-y-0.5"
				>
					<Sparkles size={13} />
					Find more names
				</button>
			</div>
		{/if}

		{#if favorites.list.length > 0}
			<FavoritesPanel {favorites} onCopy={copy} />
		{/if}
		{#if history.list.length > 0}
			<HistoryPanel {history} onLoad={loadHistorySession} />
		{/if}

		{#if hasAnyContent}
			<p
				class="mt-12 pt-6 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 leading-relaxed border-t border-ink/15"
			>
				availability inferred from public dns. prices are approximate first-year registrar list
				rates — confirm at checkout before purchase. saved data lives in this browser only.
			</p>
		{/if}
	</div>
</div>
