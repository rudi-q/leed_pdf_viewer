<script lang="ts">
	import { onDestroy } from 'svelte';
	import { FileText, X } from 'lucide-svelte';
	import {
		clearRecentFiles,
		forgetRecentFile,
		openRecentFile,
		recentFiles,
		RecentFileUnavailableError
	} from '$lib/recentFiles/recentFilesStore';
	import { parentFolderName, type RecentFile } from '$lib/recentFiles/recentFiles';
	import { formatRelativeTime } from '$lib/utils/formatRelativeTime';
	import { toastStore } from '$lib/stores/toastStore';

	interface Props {
		/** Receives the file's contents, to open like any picked file. */
		onOpenFile: (file: File) => void | Promise<void>;
	}

	let { onOpenFile }: Props = $props();

	let openingPath = $state<string | null>(null);

	// Keeps "5m ago" labels current while the start screen stays open
	let now = $state(new Date());
	const clock = setInterval(() => (now = new Date()), 60_000);
	onDestroy(() => clearInterval(clock));

	async function open(entry: RecentFile) {
		if (openingPath) return;
		openingPath = entry.path;
		try {
			const file = await openRecentFile(entry);
			await onOpenFile(file);
		} catch (error) {
			if (error instanceof RecentFileUnavailableError) {
				forgetRecentFile(entry.path);
				toastStore.error(
					'File Not Found',
					`“${entry.name}” was moved, deleted, or is no longer readable, so it was removed from Recent files.`
				);
			} else {
				console.error('[recent files] open failed:', error);
				toastStore.error('Could Not Open File', `“${entry.name}” could not be opened.`);
			}
		} finally {
			openingPath = null;
		}
	}
</script>

{#if $recentFiles.length > 0}
	<section class="w-full text-left" aria-labelledby="recent-files-title">
		<div class="flex items-baseline justify-between mb-4">
			<h2
				id="recent-files-title"
				class="text-sm font-semibold uppercase tracking-wide text-slate dark:text-gray-400"
			>
				Recent files
			</h2>
			<button
				type="button"
				class="text-xs text-slate hover:text-sage dark:text-gray-400 transition-colors"
				onclick={clearRecentFiles}
			>
				Clear
			</button>
		</div>

		<ul class="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-5">
			{#each $recentFiles as entry (entry.path)}
				{@const folder = parentFolderName(entry.path)}
				<li class="group relative">
					<button
						type="button"
						class="w-full overflow-hidden rounded-xl border border-charcoal/10 bg-white/60 dark:border-gray-600/30 dark:bg-gray-800/60 text-left transition-all hover:shadow-lg hover:border-sage/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-sage/50 disabled:opacity-60"
						title={entry.path}
						disabled={openingPath !== null}
						aria-busy={openingPath === entry.path}
						onclick={() => open(entry)}
					>
						<div
							class="flex aspect-[3/4] items-center justify-center overflow-hidden bg-white dark:bg-gray-700"
						>
							{#if entry.thumbnail}
								<img
									src={entry.thumbnail}
									alt=""
									class="h-full w-full object-cover object-top"
									draggable="false"
								/>
							{:else}
								<FileText size={36} class="text-charcoal/25 dark:text-gray-500" />
							{/if}
						</div>
						<div class="px-3 py-2.5">
							<span class="block truncate text-sm font-medium text-charcoal dark:text-gray-100">
								{entry.name}
							</span>
							<span class="block truncate text-xs text-slate dark:text-gray-400">
								{openingPath === entry.path
									? 'Opening…'
									: formatRelativeTime(
											entry.lastOpenedAt,
											now
										)}{#if folder && openingPath !== entry.path}<span
										class="mx-1 opacity-60"
										aria-hidden="true">·</span
									>{folder}{/if}
							</span>
						</div>
					</button>
					<button
						type="button"
						class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-charcoal/60 shadow-sm opacity-0 transition-opacity hover:text-charcoal group-hover:opacity-100 focus-visible:opacity-100 dark:bg-gray-800/90 dark:text-gray-300"
						aria-label="Remove {entry.name} from Recent files"
						title="Remove from Recent files"
						onclick={() => forgetRecentFile(entry.path)}
					>
						<X size={14} />
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
