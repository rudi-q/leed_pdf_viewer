/**
 * Svelte action that moves an element to the end of <body>.
 *
 * Use it for floating UI positioned with `position: fixed` that lives inside a
 * transformed ancestor: a CSS transform makes `fixed` relative to that ancestor
 * instead of the window.
 */
export function portal(node: HTMLElement, target: HTMLElement = document.body) {
	target.appendChild(node);
	return {
		destroy() {
			node.remove();
		}
	};
}
