// Copies pdf.js runtime assets (worker, cMaps, wasm decoders, ICC profiles,
// standard fonts) from node_modules into static/pdfjs so they always match
// the installed pdfjs-dist version. Runs on postinstall.
import { cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'static', 'pdfjs');

if (!existsSync(src)) {
	console.warn('[copy-pdfjs-assets] pdfjs-dist not installed, skipping');
	process.exit(0);
}

for (const dir of ['cmaps', 'wasm', 'iccs', 'standard_fonts']) {
	cpSync(join(src, dir), join(dest, dir), { recursive: true });
}
cpSync(join(src, 'build', 'pdf.worker.mjs'), join(dest, 'pdf.worker.mjs'));

console.log('[copy-pdfjs-assets] synced pdf.js assets to static/pdfjs');
