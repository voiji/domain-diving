<script lang="ts">
	import { Cloud, Cpu, Loader2, Zap } from '@lucide/svelte';
	import { type EngineState, type IconKind, summarizeProfile } from '$lib/engine';
	import type { DeviceProfile } from '$lib/picker';

	interface Props {
		state: EngineState;
		label: string;
		icon: IconKind;
		profile: DeviceProfile | null;
	}

	let { state, label, icon, profile }: Props = $props();

	const Icon = $derived(icon === 'zap' ? Zap : icon === 'cloud' ? Cloud : Cpu);
	const isCloud = $derived(icon === 'cloud');
	// The label ends in ' · local' or ' · cloud'; the privacy line already says that.
	const modelName = $derived(label.split(' · ')[0]);
	const tooltip = $derived(profile ? `${label}\n${summarizeProfile(profile)}` : label);

	// The privacy line is the product's promise, so it states where the idea goes.
	const privacy = $derived.by(() => {
		if (state === 'detecting') return 'Checking what this browser can run';
		if (state === 'pending') return 'No model selected yet';
		if (isCloud) return 'Your idea is sent to Anthropic';
		return 'Your idea stays on this device';
	});
</script>

<div class="flex items-center gap-3 min-w-0 max-w-[26rem]" title={tooltip}>
	<span
		class={`inline-grid place-items-center size-8 shrink-0 rounded-sm border ${
			isCloud ? 'border-amber/60 text-amber' : 'border-line-strong text-dim'
		}`}
	>
		{#if state === 'loading' || state === 'detecting'}
			<Loader2 size={15} class="animate-spin text-dim" aria-hidden="true" />
		{:else}
			<Icon size={15} aria-hidden="true" />
		{/if}
	</span>
	<div class="min-w-0 leading-tight">
		<div class="text-sm text-chalk truncate">
			{state === 'loading' ? `Preparing ${modelName}` : modelName}
		</div>
		<div class={`text-xs truncate ${isCloud ? 'text-amber' : 'text-dim'}`}>{privacy}</div>
	</div>
</div>
