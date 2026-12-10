/**
 * The Recent files list (desktop app only): persisted in the app's own
 * storage, with a bookmark per file from the Rust side
 * (src-tauri/src/recent_files.rs) so the Mac sandbox lets the app reopen it
 * in a later session. Nothing is listed on the web.
 */

import { writable } from 'svelte/store';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '$lib/utils/tauriUtils';
import {
	addRecentFile,
	base64ToBytes,
	bytesToBase64,
	fileNameFromPath,
	parseRecentFiles,
	removeRecentFile,
	updateRecentFile,
	type RecentFile
} from './recentFiles';

const STORAGE_KEY = 'leedpdf-recent-files';
/** Twice the card's width, for sharp thumbnails on Retina screens. */
const THUMBNAIL_WIDTH = 360;

const MIME_TYPES: Record<string, string> = {
	pdf: 'application/pdf',
	lpdf: 'application/zip',
	md: 'text/markdown',
	markdown: 'text/markdown',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp'
};

function loadStored(): RecentFile[] {
	if (!isTauri || typeof localStorage === 'undefined') return [];
	return parseRecentFiles(localStorage.getItem(STORAGE_KEY));
}

const store = writable<RecentFile[]>(loadStored());

store.subscribe((list) => {
	if (!isTauri || typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
	} catch {
		// Out of space: thumbnails are the bulk and can be made again
		try {
			const withoutThumbnails = list.map(({ thumbnail: _thumbnail, ...rest }) => rest);
			localStorage.setItem(STORAGE_KEY, JSON.stringify(withoutThumbnails));
		} catch (error) {
			console.warn('[recent files] could not save the list:', error);
		}
	}
});

export const recentFiles = { subscribe: store.subscribe };

export class RecentFileUnavailableError extends Error {
	constructor(public readonly entry: RecentFile) {
		super(`${entry.name} could not be found`);
		this.name = 'RecentFileUnavailableError';
	}
}

function mimeTypeFor(name: string): string {
	const extension = name.split('.').pop()?.toLowerCase() ?? '';
	return MIME_TYPES[extension] ?? 'application/octet-stream';
}

async function refreshThumbnail(path: string, file: File): Promise<void> {
	if (!/\.pdf$/i.test(file.name)) return;
	try {
		const { generateThumbnail } = await import('$lib/utils/pdfMergeUtils');
		const thumbnail = await generateThumbnail(file, 1, THUMBNAIL_WIDTH);
		store.update((list) => updateRecentFile(list, path, { thumbnail }));
	} catch (error) {
		console.warn('[recent files] thumbnail failed:', error);
	}
}

/**
 * Add a file the user just opened by path (Open dialog, Finder) to the top
 * of the list. Call it while the app still has access to the file - in the
 * same session it was opened in. `file` is its contents, for the thumbnail.
 */
export async function rememberRecentFile(path: string, file?: File): Promise<void> {
	if (!isTauri) return;
	let bookmark: string | undefined;
	try {
		const bytes = await invoke<number[] | null>('create_file_bookmark', { path });
		if (bytes) bookmark = bytesToBase64(bytes);
	} catch (error) {
		// Without a bookmark the sandboxed app couldn't reopen it later
		console.warn('[recent files] not remembering', path, error);
		return;
	}
	store.update((list) =>
		addRecentFile(list, {
			path,
			name: fileNameFromPath(path),
			bookmark,
			lastOpenedAt: new Date().toISOString()
		})
	);
	if (file) void refreshThumbnail(path, file);
}

/**
 * Read a recent file again and move it to the top of the list. Follows the
 * file if it was moved or renamed. Throws `RecentFileUnavailableError` if it
 * can't be found or read any more.
 */
export async function openRecentFile(entry: RecentFile): Promise<File> {
	const storedBookmark = entry.bookmark ? base64ToBytes(entry.bookmark) : null;
	let file: File;
	let path: string;
	let bookmark = entry.bookmark;
	try {
		const resolved = await invoke<{ path: string; refreshedBookmark: number[] | null }>(
			'resolve_recent_file',
			{ path: entry.path, bookmark: storedBookmark }
		);
		path = resolved.path;
		if (resolved.refreshedBookmark) bookmark = bytesToBase64(resolved.refreshedBookmark);
		const data = await invoke<ArrayBuffer>('read_recent_file', {
			path,
			bookmark: resolved.refreshedBookmark ?? storedBookmark
		});
		const name = fileNameFromPath(path);
		file = new File([data], name, { type: mimeTypeFor(name) });
	} catch {
		throw new RecentFileUnavailableError(entry);
	}

	store.update((list) =>
		addRecentFile(removeRecentFile(list, entry.path), {
			...entry,
			path,
			name: file.name,
			bookmark,
			lastOpenedAt: new Date().toISOString()
		})
	);
	void refreshThumbnail(path, file);
	return file;
}

/** Read a file just picked in the Open dialog, and add it to the list. */
export async function readPickedFile(path: string): Promise<File> {
	const data = await invoke<ArrayBuffer>('read_recent_file', { path, bookmark: null });
	const name = fileNameFromPath(path);
	const file = new File([data], name, { type: mimeTypeFor(name) });
	void rememberRecentFile(path, file);
	return file;
}

export function forgetRecentFile(path: string): void {
	store.update((list) => removeRecentFile(list, path));
}

export function clearRecentFiles(): void {
	store.set([]);
}
