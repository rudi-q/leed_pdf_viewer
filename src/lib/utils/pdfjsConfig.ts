// Shared pdf.js getDocument options. Asset folders are copied into
// static/pdfjs by scripts/copy-pdfjs-assets.js on install.
export const PDFJS_DOCUMENT_OPTIONS = {
	cMapUrl: '/pdfjs/cmaps/',
	cMapPacked: true,
	// Decoders for JPEG 2000 (openjpeg), JBIG2 and ICC color (qcms)
	wasmUrl: '/pdfjs/wasm/',
	iccUrl: '/pdfjs/iccs/',
	standardFontDataUrl: '/pdfjs/standard_fonts/',
	isEvalSupported: false
} as const;
