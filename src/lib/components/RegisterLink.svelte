<script lang="ts">
	import { ExternalLink } from '@lucide/svelte';

	let { domain }: { domain: string } = $props();
</script>

<a
	href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(domain)}`}
	target="_blank"
	rel="noopener noreferrer"
	class="inline-flex items-center gap-1 min-h-8 px-1.5 text-sm text-dim hover:text-amber hover:underline"
>
	Register
	<span class="sr-only">{domain} (opens Namecheap in a new tab)</span>
	<ExternalLink size={12} aria-hidden="true" />
</a>
