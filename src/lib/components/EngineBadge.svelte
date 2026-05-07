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
	const dim = $derived(state === 'detecting' || state === 'pending');
	const tooltip = $derived(profile ? `${label}\n${summarizeProfile(profile)}` : label);
</script>

<span
	class={`inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.25em] ${dim ? 'text-mute opacity-70' : 'text-ink'}`}
	title={tooltip}
>
	<Icon size={11} />
	<span class="hidden sm:inline">{label}</span>
	{#if state === 'loading'}
		<Loader2 size={11} class="animate-spin ml-1" />
	{/if}
</span>
