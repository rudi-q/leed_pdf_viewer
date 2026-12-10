/**
 * Recent files (desktop app only). Pure list operations, no storage or Tauri
 * calls, so they're unit-tested directly; `recentFilesStore.ts` persists the
 * list and talks to the Rust side.
 */

export interface RecentFile {
	/** The file's path when last opened; also the identity for de-duping. */
	path: string;
	name: string;
	/** Base64 security-scoped bookmark (Mac sandbox); absent elsewhere. */
	bookmark?: string;
	/** ISO timestamp. */
	lastOpenedAt: string;
	/** Small JPEG data URL of page 1, for PDFs. */
	thumbnail?: string;
}

export const MAX_RECENT_FILES = 12;

export function fileNameFromPath(path: string): string {
	return path.split(/[\\/]/).pop() || path;
}

/** The folder a file is in, for telling same-named files apart. */
export function parentFolderName(path: string): string {
	const parts = path.split(/[\\/]/).filter(Boolean);
	return parts.length > 1 ? parts[parts.length - 2] : '';
}

/** Puts `entry` first, replacing any entry for the same path, keeping its
 * thumbnail when the new one has none, and capping the list. */
export function addRecentFile(list: RecentFile[], entry: RecentFile): RecentFile[] {
	const existing = list.find((item) => item.path === entry.path);
	const merged: RecentFile = {
		...entry,
		thumbnail: entry.thumbnail ?? existing?.thumbnail,
		bookmark: entry.bookmark ?? existing?.bookmark
	};
	return [merged, ...list.filter((item) => item.path !== entry.path)].slice(0, MAX_RECENT_FILES);
}

export function removeRecentFile(list: RecentFile[], path: string): RecentFile[] {
	return list.filter((item) => item.path !== path);
}

/** Changes the entry at `path` (e.g. its thumbnail); no-op if it isn't listed. */
export function updateRecentFile(
	list: RecentFile[],
	path: string,
	changes: Partial<Omit<RecentFile, 'path'>>
): RecentFile[] {
	return list.map((item) => (item.path === path ? { ...item, ...changes } : item));
}

function isRecentFile(value: unknown): value is RecentFile {
	if (!value || typeof value !== 'object') return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.path === 'string' &&
		item.path.length > 0 &&
		typeof item.name === 'string' &&
		typeof item.lastOpenedAt === 'string' &&
		(item.bookmark === undefined || typeof item.bookmark === 'string') &&
		(item.thumbnail === undefined ||
			(typeof item.thumbnail === 'string' && item.thumbnail.startsWith('data:image/')))
	);
}

/** Reads the stored list, dropping anything malformed rather than failing. */
export function parseRecentFiles(raw: string | null): RecentFile[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter(isRecentFile).slice(0, MAX_RECENT_FILES) : [];
	} catch {
		return [];
	}
}

export function bytesToBase64(bytes: Uint8Array | number[]): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

export function base64ToBytes(base64: string): number[] {
	return Array.from(atob(base64), (char) => char.charCodeAt(0));
}
