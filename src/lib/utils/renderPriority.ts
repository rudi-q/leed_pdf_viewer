// Gives the page the user is looking at priority over background renders
// (thumbnails). pdf.js does all parsing/decoding on a single worker, so a
// queue of thumbnail renders on an image-heavy PDF would otherwise delay the
// main page until every thumbnail is done.

type Cancellable = { cancel: () => void };

let activeMainRenders = 0;
let idleWaiters: Array<() => void> = [];
const backgroundTasks = new Set<Cancellable>();

/** Call when a main-page render starts. Cancels in-flight background renders. */
export function beginMainRender(): void {
	activeMainRenders++;
	for (const task of backgroundTasks) task.cancel();
	backgroundTasks.clear();
}

/** Call when a main-page render finishes (success or failure). */
export function endMainRender(): void {
	activeMainRenders = Math.max(0, activeMainRenders - 1);
	if (activeMainRenders === 0) {
		const waiters = idleWaiters;
		idleWaiters = [];
		waiters.forEach((resolve) => resolve());
	}
}

/** True while a main-page render is in progress. */
export function isMainRenderActive(): boolean {
	return activeMainRenders > 0;
}

/** Resolves once no main-page render is in progress. */
export function waitForMainRenderIdle(): Promise<void> {
	if (activeMainRenders === 0) return Promise.resolve();
	return new Promise((resolve) => idleWaiters.push(resolve));
}

/** Registers a background render so a main render can cancel it. Returns an unregister fn. */
export function trackBackgroundRender(task: Cancellable): () => void {
	backgroundTasks.add(task);
	return () => backgroundTasks.delete(task);
}

export function isRenderCancelled(error: unknown): boolean {
	return (error as { name?: string } | null)?.name === 'RenderingCancelledException';
}
