import { get, writable } from 'svelte/store';
import { browser } from '$app/environment';
import { isTauri } from '$lib/utils/tauriUtils';

// Theme store
export const isDarkMode = writable(false);

/**
 * Applies the theme to the page and, on desktop, to the native window (title bar
 * and window chrome). `followSystem` hands the window back to the system
 * appearance when the user hasn't picked a theme.
 */
function applyTheme(isDark: boolean, followSystem = false) {
	isDarkMode.set(isDark);
	document.documentElement.classList.toggle('dark', isDark);

	if (isTauri) {
		void import('@tauri-apps/api/window')
			.then(({ getCurrentWindow }) =>
				getCurrentWindow().setTheme(followSystem ? null : isDark ? 'dark' : 'light')
			)
			.catch((error) => console.warn('Could not set the window theme:', error));
	}
}

// Initialize theme from localStorage or system preference
if (browser) {
	const savedTheme = localStorage.getItem('leedpdf-theme');

	if (savedTheme) {
		applyTheme(savedTheme === 'dark');
	} else {
		applyTheme(window.matchMedia('(prefers-color-scheme: dark)').matches, true);
	}
}

// Toggle theme function
export const toggleTheme = () => {
	const newTheme = !get(isDarkMode);

	if (browser) {
		localStorage.setItem('leedpdf-theme', newTheme ? 'dark' : 'light');
		applyTheme(newTheme);
	} else {
		isDarkMode.set(newTheme);
	}
};

// Listen for system theme changes
if (browser) {
	const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
	mediaQuery.addEventListener('change', (e) => {
		// Only update if user hasn't manually set a preference
		if (!localStorage.getItem('leedpdf-theme')) {
			applyTheme(e.matches, true);
		}
	});
}
