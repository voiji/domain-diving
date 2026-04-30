<script lang="ts">
	import { Clock, Trash2 } from '@lucide/svelte';
	import type { HistoryStore } from '$lib/state/history.svelte';
	import { type HistorySession, timeAgo } from '$lib/storage';

	interface Props {
		history: HistoryStore;
		onLoad: (s: HistorySession) => void;
	}

	let { history, onLoad }: Props = $props();
</script>

<details class="mt-8">
	<summary
		class="cursor-pointer font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 hover:text-stone-900 transition-colors flex items-center gap-2"
	>
		<Clock size={11} />
		Recent searches · {history.list.length}
	</summary>
	<ul class="mt-3">
		{#each history.list as session (session.id)}
			{@const availCount = session.attempts.filter((a) => a.status === 'available').length}
			<li class="py-2 flex items-center gap-3 border-b border-ink/8">
				<button
					onclick={() => onLoad(session)}
					class="flex-1 min-w-0 text-left hover:opacity-70 transition-opacity"
					title="Reopen this search"
				>
					<div class="font-serif italic text-[14px] truncate">"{session.idea}"</div>
					<div class="font-mono text-[10px] uppercase tracking-[0.2em] text-stone-400 mt-0.5">
						{timeAgo(session.endedAt)}
						· {availCount} available · {session.attempts.length} tried
					</div>
				</button>
				<button
					onclick={() => history.remove(session.id)}
					class="inline-flex items-center text-stone-400 hover:text-stone-900 transition-colors shrink-0"
					aria-label="Delete from history"
					title="Delete"
				>
					<Trash2 size={12} />
				</button>
			</li>
		{/each}
		<li class="pt-3">
			<button
				onclick={history.clear}
				class="font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 hover:text-stone-900 transition-colors"
			>
				clear all history
			</button>
		</li>
	</ul>
</details>
