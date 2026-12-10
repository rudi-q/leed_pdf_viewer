/**
 * Opens a file picker for one of the app's hidden `<input type="file">`s.
 *
 * In the desktop app this shows the native Open dialog instead, which (unlike
 * the web picker) says where the file is, so it can be listed in Recent files
 * and reopened later. The chosen file is handed back through the same input,
 * so its existing `change` handler loads it exactly as before. On the web
 * it's simply `input.click()`.
 */

import { open } from '@tauri-apps/plugin-dialog';
import { isTauri } from '$lib/utils/tauriUtils';
import { toastStore } from '$lib/stores/toastStore';
import { readPickedFile } from './recentFilesStore';

/** Kept in step with ALLOWED_EXTENSIONS in src-tauri/src/recent_files.rs. */
const OPENABLE_EXTENSIONS = ['pdf', 'lpdf', 'md', 'markdown', 'png', 'jpg', 'jpeg', 'webp'];

const MIME_EXTENSIONS: Record<string, string[]> = {
	'application/pdf': ['pdf'],
	'text/markdown': ['md', 'markdown'],
	'image/png': ['png'],
	'image/jpeg': ['jpg', 'jpeg'],
	'image/webp': ['webp']
};

/** The extensions an input's `accept` allows that the desktop app can read. */
export function acceptedExtensions(accept: string): string[] {
	const extensions = accept
		.split(',')
		.map((token) => token.trim().toLowerCase())
		.flatMap((token) =>
			token.startsWith('.') ? [token.slice(1)] : (MIME_EXTENSIONS[token] ?? [])
		);
	return [...new Set(extensions)].filter((ext) => OPENABLE_EXTENSIONS.includes(ext));
}

/** A one-file FileList, for code that takes what a file input gives. */
export function toFileList(file: File): FileList {
	const transfer = new DataTransfer();
	transfer.items.add(file);
	return transfer.files;
}

export async function openFilePicker(input: HTMLInputElement | null | undefined): Promise<void> {
	if (!input) return;
	const extensions = acceptedExtensions(input.accept);
	if (!isTauri || input.multiple || extensions.length === 0) {
		input.click();
		return;
	}

	const path = await open({
		multiple: false,
		directory: false,
		filters: [{ name: 'Documents', extensions }]
	});
	if (typeof path !== 'string') return; // cancelled

	let file: File;
	try {
		file = await readPickedFile(path);
	} catch (error) {
		console.error('[open] could not read', path, error);
		toastStore.error('Could Not Open File', 'The file could not be read. Please try again.');
		return;
	}

	input.files = toFileList(file);
	input.dispatchEvent(new Event('change', { bubbles: true }));
}
