<script lang="ts">
	import { ChevronDown, Trash2 } from '@lucide/svelte';
	import type { HistoryStore } from '$lib/state/history.svelte';
	import { type HistorySession, timeAgo } from '$lib/storage';

	interface Props {
		history: HistoryStore;
		onLoad: (s: HistorySession) => void;
	}

	let { history, onLoad }: Props = $props();
</script>

<details class="group border-t border-line pt-4">
	<summary
		class="flex items-center justify-between min-h-8 cursor-pointer list-none board-label hover:text-chalk [&::-webkit-details-marker]:hidden"
	>
		Recent searches · {history.list.length}
		<ChevronDown size={16} class="transition-transform group-open:rotate-180" aria-hidden="true" />
	</summary>
	<ul class="mt-2">
		{#each history.list as session (session.id)}
			{@const availCount = session.attempts.filter((a) => a.status === 'available').length}
			<li class="flex items-start gap-2 py-2 border-b border-line">
				<button
					type="button"
					onclick={() => onLoad(session)}
					class="flex-1 min-w-0 text-left rounded-sm hover:text-amber"
				>
					<span class="block text-sm leading-snug line-clamp-2">{session.idea}</span>
					<span class="block mt-0.5 text-xs text-faint">
						{timeAgo(session.endedAt)}
						· {availCount} available · {session.attempts.length} tried
					</span>
				</button>
				<button
					type="button"
					onclick={() => history.remove(session.id)}
					class="inline-grid place-items-center size-8 shrink-0 rounded-sm text-faint hover:text-gone hover:bg-raised"
					aria-label="Delete search: {session.idea}"
				>
					<Trash2 size={14} aria-hidden="true" />
				</button>
			</li>
		{/each}
	</ul>
	<button
		type="button"
		onclick={history.clear}
		class="mt-2 min-h-6 text-xs text-faint hover:text-gone underline-offset-2 hover:underline"
	>
		Clear all recent searches
	</button>
</details>
