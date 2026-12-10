import { describe, expect, it } from 'vitest';
import {
	MAX_RECENT_FILES,
	addRecentFile,
	base64ToBytes,
	bytesToBase64,
	fileNameFromPath,
	parentFolderName,
	parseRecentFiles,
	removeRecentFile,
	updateRecentFile,
	type RecentFile
} from '../../../src/lib/recentFiles/recentFiles';
import { acceptedExtensions } from '../../../src/lib/recentFiles/filePicker';
import { formatRelativeTime } from '../../../src/lib/utils/formatRelativeTime';

const entry = (path: string, extra: Partial<RecentFile> = {}): RecentFile => ({
	path,
	name: fileNameFromPath(path),
	lastOpenedAt: '2026-12-10T10:00:00.000Z',
	...extra
});

describe('recent files list', () => {
	it('puts the newest file first and de-duplicates by path', () => {
		let list = addRecentFile([], entry('/docs/a.pdf'));
		list = addRecentFile(list, entry('/docs/b.pdf'));
		list = addRecentFile(list, entry('/docs/a.pdf'));
		expect(list.map((item) => item.path)).toEqual(['/docs/a.pdf', '/docs/b.pdf']);
	});

	it('keeps the old thumbnail and bookmark when re-adding without them', () => {
		let list = addRecentFile(
			[],
			entry('/docs/a.pdf', { thumbnail: 'data:image/jpeg;base64,AA', bookmark: 'Ym0=' })
		);
		list = addRecentFile(list, entry('/docs/a.pdf'));
		expect(list[0].thumbnail).toBe('data:image/jpeg;base64,AA');
		expect(list[0].bookmark).toBe('Ym0=');
	});

	it(`keeps at most ${MAX_RECENT_FILES} files`, () => {
		let list: RecentFile[] = [];
		for (let i = 0; i < MAX_RECENT_FILES + 5; i++) list = addRecentFile(list, entry(`/f/${i}.pdf`));
		expect(list).toHaveLength(MAX_RECENT_FILES);
		expect(list[0].path).toBe(`/f/${MAX_RECENT_FILES + 4}.pdf`);
	});

	it('removes and updates entries by path', () => {
		const list = [entry('/a.pdf'), entry('/b.pdf')];
		expect(removeRecentFile(list, '/a.pdf').map((item) => item.path)).toEqual(['/b.pdf']);
		const updated = updateRecentFile(list, '/b.pdf', { thumbnail: 'data:image/jpeg;base64,BB' });
		expect(updated[1].thumbnail).toBe('data:image/jpeg;base64,BB');
		expect(updateRecentFile(list, '/missing.pdf', { name: 'x' })).toEqual(list);
	});

	it('names files and their folders on both path styles', () => {
		expect(fileNameFromPath('/Users/me/Docs/Report.pdf')).toBe('Report.pdf');
		expect(fileNameFromPath('C:\\Users\\me\\Report.pdf')).toBe('Report.pdf');
		expect(parentFolderName('/Users/me/Docs/Report.pdf')).toBe('Docs');
		expect(parentFolderName('Report.pdf')).toBe('');
	});
});

describe('parseRecentFiles', () => {
	it('reads a valid stored list', () => {
		const list = [entry('/a.pdf', { bookmark: 'Ym0=', thumbnail: 'data:image/jpeg;base64,AA' })];
		expect(parseRecentFiles(JSON.stringify(list))).toEqual(list);
	});

	it('returns an empty list for missing or corrupt storage', () => {
		expect(parseRecentFiles(null)).toEqual([]);
		expect(parseRecentFiles('{not json')).toEqual([]);
		expect(parseRecentFiles('{"path":"/a.pdf"}')).toEqual([]);
	});

	it('drops malformed entries, including non-image thumbnails', () => {
		const raw = JSON.stringify([
			entry('/ok.pdf'),
			{ path: '/no-name.pdf', lastOpenedAt: 'x' },
			entry('/bad-thumb.pdf', { thumbnail: 'javascript:alert(1)' }),
			entry('', {}),
			'not an object'
		]);
		expect(parseRecentFiles(raw).map((item) => item.path)).toEqual(['/ok.pdf']);
	});
});

describe('bookmark encoding', () => {
	it('round-trips bytes through base64', () => {
		const bytes = [0, 1, 127, 128, 255];
		expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
		expect(base64ToBytes(bytesToBase64(new Uint8Array(bytes)))).toEqual(bytes);
	});
});

describe('acceptedExtensions', () => {
	it('maps an input accept attribute to openable extensions', () => {
		expect(acceptedExtensions('.pdf,.lpdf,.md,.markdown,.png,.jpg,.jpeg,.webp')).toEqual([
			'pdf',
			'lpdf',
			'md',
			'markdown',
			'png',
			'jpg',
			'jpeg',
			'webp'
		]);
		expect(acceptedExtensions('.pdf,application/pdf')).toEqual(['pdf']);
		expect(acceptedExtensions('.PDF, image/jpeg')).toEqual(['pdf', 'jpg', 'jpeg']);
	});

	it('leaves out types the desktop app cannot read back', () => {
		expect(acceptedExtensions('.txt,.docx')).toEqual([]);
		expect(acceptedExtensions('')).toEqual([]);
	});
});

describe('formatRelativeTime', () => {
	const now = new Date(2026, 11, 10, 15, 0);
	const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

	it('labels recent times', () => {
		expect(formatRelativeTime(ago(0), now)).toBe('Just now');
		expect(formatRelativeTime(ago(5), now)).toBe('5m ago');
		expect(formatRelativeTime(ago(120), now)).toBe('2h ago');
		expect(formatRelativeTime(new Date(2026, 11, 9, 9, 0).toISOString(), now)).toBe('Yesterday');
		expect(formatRelativeTime(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe('4d ago');
	});
});
