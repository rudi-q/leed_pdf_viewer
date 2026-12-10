<script lang="ts">
	import type { HighlightRect } from '../utils/pdfSearch';

	let {
		rects = [],
		activeRects = [],
		containerWidth = 0,
		containerHeight = 0
	}: {
		/** Every match on the current page */
		rects?: HighlightRect[];
		/** The match the user is currently on (drawn on top, stronger) */
		activeRects?: HighlightRect[];
		containerWidth?: number;
		containerHeight?: number;
	} = $props();
</script>

{#if rects.length > 0 || activeRects.length > 0}
	<!-- Purely visual: never intercepts drawing or link clicks -->
	<div
		class="absolute top-0 left-0 pointer-events-none"
		style="width: {containerWidth}px; height: {containerHeight}px; z-index: 3;"
		aria-hidden="true"
	>
		{#each rects as rect, i (i)}
			<div
				class="absolute rounded-sm bg-search-match/40 mix-blend-multiply"
				style="left: {rect.left}px; top: {rect.top}px; width: {rect.width}px; height: {rect.height}px;"
			></div>
		{/each}
		{#each activeRects as rect, i (i)}
			<div
				class="absolute rounded-sm bg-search-active/45 outline outline-2 outline-search-active mix-blend-multiply"
				style="left: {rect.left}px; top: {rect.top}px; width: {rect.width}px; height: {rect.height}px;"
			></div>
		{/each}
	</div>
{/if}
