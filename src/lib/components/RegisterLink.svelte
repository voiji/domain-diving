<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';

	let { domain }: { domain: string } = $props();
</script>

<a
	href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(domain)}`}
	target="_blank"
	rel="noopener noreferrer"
	class="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.2em] text-rust hover:opacity-70 transition-opacity"
>
	<span class="ink-underline">register</span>
	<ExternalLink size={10} />
</a>
