<script lang="ts">
	import { Loader2 } from '@lucide/svelte';
	import type { TldPicker } from '$lib/state/tld-picker.svelte';
	import { EXTRA_TLDS, TLD_PRICE_USD } from '$lib/tlds';

	interface Props {
		tld: TldPicker;
		disabled: boolean;
	}

	let { tld, disabled }: Props = $props();
</script>

<div class="mt-6">
	<div class="flex items-center justify-between mb-2">
		<span class="font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500">Endings</span>
		<div
			class="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400"
		>
			<button
				type="button"
				onclick={() => tld.setAllowed(new Set(tld.visible))}
				{disabled}
				class="hover:text-stone-900 transition-colors disabled:opacity-50"
			>
				all
			</button>
			<span class="text-stone-300">·</span>
			<button
				type="button"
				onclick={() => tld.setAllowed(new Set())}
				{disabled}
				class="hover:text-stone-900 transition-colors disabled:opacity-50"
			>
				none
			</button>
			{#if tld.custom.size > 0}
				<span class="text-stone-300">·</span>
				<button
					type="button"
					onclick={tld.clearCustom}
					{disabled}
					class="hover:text-stone-900 transition-colors disabled:opacity-50"
				>
					clear custom
				</button>
			{/if}
		</div>
	</div>
	<div class="flex flex-wrap gap-1.5">
		{#each tld.visible as t (t)}
			{@const price = TLD_PRICE_USD[t]}
			{@const on = tld.allowed.has(t)}
			<button
				type="button"
				{disabled}
				onclick={() => tld.toggle(t)}
				class={`font-mono text-[11px] px-2.5 py-1 border transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 ${on ? 'bg-ink text-paper border-ink' : 'bg-transparent text-ink border-ink/25'}`}
				aria-pressed={on}
				title={price !== undefined ? `.${t} — ~$${price}/yr` : `.${t}`}
			>
				.{t}
			</button>
		{/each}
		<button
			type="button"
			{disabled}
			onclick={() => (tld.expanded = !tld.expanded)}
			class="font-mono text-[11px] px-2.5 py-1 transition-colors hover:text-stone-900 text-stone-500 disabled:opacity-50"
			aria-expanded={tld.expanded}
		>
			{tld.expanded ? '− fewer' : `+ ${EXTRA_TLDS.length} more`}
		</button>
		<span class="inline-flex items-center gap-1.5">
			<input
				bind:value={tld.customInput}
				onkeydown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						tld.addCustom();
					}
				}}
				placeholder=".de, .co.uk…"
				disabled={disabled || tld.customChecking}
				aria-label="Add custom TLD"
				aria-busy={tld.customChecking}
				class="font-mono text-[11px] px-2 py-1 bg-transparent text-ink border border-dashed border-ink/30 placeholder:text-stone-400 focus:outline-none focus:border-stone-900 transition-colors w-24 disabled:opacity-50"
			>
			{#if tld.customChecking}
				<Loader2 size={12} class="animate-spin text-stone-500" aria-label="checking" />
			{/if}
		</span>
	</div>
</div>
