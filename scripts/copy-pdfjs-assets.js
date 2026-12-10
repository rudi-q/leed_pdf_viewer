// Copies pdf.js runtime assets (worker, cMaps, wasm decoders, ICC profiles,
// standard fonts) from node_modules into static/pdfjs so they always match
// the installed pdfjs-dist version. Runs on postinstall.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'static', 'pdfjs');

if (!existsSync(src)) {
	console.warn('[copy-pdfjs-assets] pdfjs-dist not installed, skipping');
	process.exit(0);
}

// quickjs-eval.* is pdf.js's JavaScript scripting sandbox. The app never enables
// scripting, so it isn't shipped.
const keep = (path) => !/quickjs-eval\.[^/\\]+$/.test(path);

for (const dir of ['cmaps', 'wasm', 'iccs', 'standard_fonts']) {
	// Recreate each folder so files dropped by a pdfjs-dist update don't linger
	// (CI then sees them as deletions).
	rmSync(join(dest, dir), { recursive: true, force: true });
	cpSync(join(src, dir), join(dest, dir), { recursive: true, filter: keep });
}
cpSync(join(src, 'build', 'pdf.worker.mjs'), join(dest, 'pdf.worker.mjs'));

console.log('[copy-pdfjs-assets] synced pdf.js assets to static/pdfjs');
