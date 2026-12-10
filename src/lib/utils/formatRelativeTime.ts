/** "2h ago" / "Yesterday" / "Mar 3" style label for Recent files. Pure
 * (takes "now" as a parameter) so it's testable without mocking the clock. */
export function formatRelativeTime(isoTimestamp: string, now: Date = new Date()): string {
	const then = new Date(isoTimestamp);
	const diffMs = now.getTime() - then.getTime();
	const diffMinutes = Math.round(diffMs / 60000);

	if (diffMinutes < 1) return 'Just now';
	if (diffMinutes < 60) return `${diffMinutes}m ago`;

	const diffHours = Math.round(diffMinutes / 60);
	if (diffHours < 24) return `${diffHours}h ago`;

	const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const startOfThen = new Date(then.getFullYear(), then.getMonth(), then.getDate());
	const diffDays = Math.round((startOfToday.getTime() - startOfThen.getTime()) / 86400000);

	if (diffDays === 0) return 'Today';
	if (diffDays === 1) return 'Yesterday';
	if (diffDays < 7) return `${diffDays}d ago`;

	const sameYear = then.getFullYear() === now.getFullYear();
	return then.toLocaleDateString(undefined, {
		month: 'short',
		day: 'numeric',
		year: sameYear ? undefined : 'numeric'
	});
}
