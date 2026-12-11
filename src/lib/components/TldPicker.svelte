<script lang="ts">
	import { Loader2 } from '@lucide/svelte';
	import type { TldPicker } from '$lib/state/tld-picker.svelte';
	import { EXTRA_TLDS, TLD_PRICE_USD } from '$lib/tlds';

	interface Props {
		tld: TldPicker;
		disabled: boolean;
	}

	let { tld, disabled }: Props = $props();

	const linkClass =
		'min-h-6 px-1 text-sm text-dim hover:text-chalk underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline';
</script>

<fieldset class="min-w-0" {disabled}>
	<div class="flex items-center justify-between gap-3 mb-2">
		<legend class="board-label float-left">Endings · {tld.allowed.size}</legend>
		<div class="flex items-center gap-1">
			<button type="button" onclick={() => tld.setAllowed(new Set(tld.visible))} class={linkClass}>
				All
			</button>
			<button type="button" onclick={() => tld.setAllowed(new Set())} class={linkClass}>
				None
			</button>
			{#if tld.custom.size > 0}
				<button type="button" onclick={tld.clearCustom} class={linkClass}>Clear custom</button>
			{/if}
		</div>
	</div>
	<div class="clear-both flex flex-wrap gap-1.5">
		{#each tld.visible as t (t)}
			{@const price = TLD_PRICE_USD[t]}
			{@const on = tld.allowed.has(t)}
			<button
				type="button"
				onclick={() => tld.toggle(t)}
				class={`min-h-8 px-2.5 rounded-sm border font-cond text-base transition-colors disabled:opacity-50 ${
					on
						? 'bg-raised border-dim text-chalk'
						: 'bg-transparent border-line text-faint hover:text-chalk'
				}`}
				aria-pressed={on}
				title={price !== undefined ? `.${t}, about $${price} first year` : `.${t}`}
			>
				.{t}
			</button>
		{/each}
		<button
			type="button"
			onclick={() => (tld.expanded = !tld.expanded)}
			class="min-h-8 px-2 text-sm text-dim hover:text-chalk disabled:opacity-50"
			aria-expanded={tld.expanded}
		>
			{tld.expanded ? 'Fewer' : `${EXTRA_TLDS.length} more`}
		</button>
	</div>
	<div class="mt-2 flex items-center gap-2">
		<label for="custom-tld" class="sr-only">Add a custom ending</label>
		<input
			id="custom-tld"
			bind:value={tld.customInput}
			onkeydown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					tld.addCustom();
				}
			}}
			placeholder="Add an ending: .de, .co.uk"
			disabled={disabled || tld.customChecking}
			aria-busy={tld.customChecking}
			class="w-full min-h-8 rounded-sm bg-board border border-dashed border-line-strong px-2.5 text-sm text-chalk placeholder:text-faint focus:border-amber focus:outline-none disabled:opacity-50"
		>
		{#if tld.customChecking}
			<Loader2 size={14} class="animate-spin text-dim shrink-0" aria-label="Checking ending" />
		{/if}
	</div>
</fieldset>
