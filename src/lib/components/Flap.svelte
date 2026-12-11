<script lang="ts">
	// Split-flap text. Each character sits on its own tile, cycles through a few
	// random glyphs, then settles from left to right. Screen readers and copy get
	// the real text from the visually hidden span. The tiles are decorative.

	interface Props {
		text: string;
		/** Index from which characters are dimmed (for example, the TLD). */
		dimFrom?: number;
		/** Animate when the text first appears and when it changes. */
		animate?: boolean;
		class?: string;
	}

	let { text, dimFrom = -1, animate = true, class: cls = '' }: Props = $props();

	const GLYPHS = 'abcdefghijklmnopqrstuvwxyz0123456789';
	const FRAME_MS = 34;
	// Frames before the first tile settles, and extra frames for each later tile.
	const LEAD_FRAMES = 3;
	const STAGGER = 0.6;

	let shown = $state<string[]>([]);

	function reducedMotion(): boolean {
		return (
			typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
		);
	}

	$effect(() => {
		const target = text.split('');
		if (!animate || reducedMotion()) {
			shown = target;
			return;
		}
		let frame = 0;
		const last = LEAD_FRAMES + Math.ceil((target.length - 1) * STAGGER);
		const timer = setInterval(() => {
			shown = target.map((ch, i) => {
				if (frame >= LEAD_FRAMES + Math.floor(i * STAGGER)) return ch;
				return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
			});
			frame += 1;
			if (frame > last) clearInterval(timer);
		}, FRAME_MS);
		return () => clearInterval(timer);
	});

	const chars = $derived(shown.length === text.length ? shown : text.split(''));
</script>

<span class={`inline-flex items-center whitespace-nowrap font-cond ${cls}`}>
	<span class="sr-only">{text}</span>
	<span aria-hidden="true" class="inline-flex">
		{#each chars as ch, i (i)}
			<span class="flap-tile" class:text-faint={dimFrom >= 0 && i >= dimFrom}>
				{#key ch}
					<span class={animate ? 'animate-flap inline-block' : 'inline-block'}>{ch}</span>
				{/key}
			</span>
		{/each}
	</span>
</span>
