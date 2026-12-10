<script lang="ts">
	import { ChevronUp, ChevronDown, X, XCircle, Search } from 'lucide-svelte';

	let {
		query = $bindable(''),
		matchCount = 0,
		activeIndex = -1,
		isSearching = false,
		pagesSearched = 0,
		totalPages = 0,
		onNext,
		onPrevious,
		onClose
	}: {
		query?: string;
		matchCount?: number;
		/** 0-based index of the current match, -1 for none */
		activeIndex?: number;
		isSearching?: boolean;
		pagesSearched?: number;
		totalPages?: number;
		onNext: () => void;
		onPrevious: () => void;
		onClose: () => void;
	} = $props();

	let input: HTMLInputElement;

	/** Focus the field and select its text, so typing replaces the last query. */
	export function focus() {
		input?.focus();
		input?.select();
	}

	function clearQuery() {
		query = '';
		input?.focus();
	}

	let status = $derived.by(() => {
		if (!query.trim()) return '';
		if (matchCount === 0) return isSearching ? 'Searching…' : 'No matches';
		const position = activeIndex >= 0 ? `${activeIndex + 1} of ${matchCount}` : `${matchCount}`;
		return isSearching ? `${position}+` : position;
	});

	function handleKeydown(event: KeyboardEvent) {
		// Keep viewer shortcuts (Esc exits presentation mode, etc.) from also firing
		event.stopPropagation();
		const mod = event.metaKey || event.ctrlKey;

		if (event.key === 'Escape') {
			event.preventDefault();
			onClose();
		} else if (
			event.key === 'Enter' ||
			event.key === 'F3' ||
			(mod && event.key.toLowerCase() === 'g')
		) {
			// Enter that confirms an IME composition shouldn't also jump
			if (event.isComposing || event.keyCode === 229) return;
			event.preventDefault();
			if (event.shiftKey) onPrevious();
			else onNext();
		} else if (mod && event.key.toLowerCase() === 'f') {
			// Already open: re-select the query instead of the browser's find
			event.preventDefault();
			input.select();
		}
	}
</script>

<!-- stopPropagation keeps the container's touch-gesture handler from swallowing focus -->
<div
	class="floating-panel pointer-events-auto !p-1.5 flex w-full sm:w-auto items-center gap-1 text-sm text-charcoal dark:text-gray-200"
	role="search"
	onpointerdown={(e) => e.stopPropagation()}
>
	<Search
		size={14}
		class="ml-1.5 shrink-0 text-charcoal/50 dark:text-gray-400"
		aria-hidden="true"
	/>
	<input
		bind:this={input}
		bind:value={query}
		type="text"
		enterkeyhint="search"
		placeholder="Find in document"
		aria-label="Find in document"
		autocomplete="off"
		spellcheck="false"
		class="min-w-0 flex-1 sm:w-56 sm:flex-none bg-transparent px-1.5 py-1 focus:outline-none placeholder:text-charcoal/40 dark:placeholder:text-gray-500"
		onkeydown={handleKeydown}
	/>
	<!-- Our own clear button (instead of the browser's native search-field one) -->
	<button
		type="button"
		class="p-0.5 rounded-full text-charcoal/40 hover:text-sage dark:text-gray-500 dark:hover:text-sage transition-colors"
		class:invisible={!query}
		onclick={clearQuery}
		tabindex={query ? 0 : -1}
		aria-label="Clear search"
		title="Clear"
	>
		<XCircle size={14} />
	</button>
	<span
		class="min-w-[4.5rem] text-right text-xs tabular-nums text-charcoal/60 dark:text-gray-400"
		class:text-red-600={status === 'No matches'}
		aria-live="polite"
		title={isSearching ? `Searched ${pagesSearched} of ${totalPages} pages` : undefined}
	>
		{status}
	</span>
	<div class="w-px h-5 mx-1 bg-charcoal/10 dark:bg-gray-600"></div>
	<button
		type="button"
		class="p-1 rounded-lg hover:bg-sage/20 disabled:opacity-40 disabled:hover:bg-transparent"
		onclick={onPrevious}
		disabled={matchCount === 0}
		aria-label="Previous match"
		title="Previous match (Shift+Enter)"
	>
		<ChevronUp size={16} />
	</button>
	<button
		type="button"
		class="p-1 rounded-lg hover:bg-sage/20 disabled:opacity-40 disabled:hover:bg-transparent"
		onclick={onNext}
		disabled={matchCount === 0}
		aria-label="Next match"
		title="Next match (Enter)"
	>
		<ChevronDown size={16} />
	</button>
	<button
		type="button"
		class="p-1 rounded-lg hover:bg-sage/20"
		onclick={onClose}
		aria-label="Close search"
		title="Close (Esc)"
	>
		<X size={16} />
	</button>
</div>
