# Offline book importer dependencies
Vendored **only** browser runtime modules and PDF asset folders (no install scripts).
Pinned npm packages downloaded as immutable tarballs:
- PDF.js `pdfjs-dist@6.5.438` (Apache-2.0), legacy browser runtime/worker, bundled cmaps/standard_fonts/iccs/wasm. npm tarball integrity: sha512-vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==. Upstream https://github.com/mozilla/pdf.js ; package https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz
- fflate `fflate@0.8.4` (MIT), browser ESM module renamed index.mjs without changing its contents. npm tarball integrity: sha512-31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ==. Upstream https://github.com/101arrowz/fflate ; package https://registry.npmjs.org/fflate/-/fflate-0.8.4.tgz

Both license notices and subsidiary PDF font/CMap/WASM license notices are retained in the vendor folders. The app does not contact npm or the internet at runtime. PDF rendering/scripting/printing/forms/OCR and EPUB DRM handling are not provided by this import module: text only.

R33 CBR: libarchive.js 2.0.2 (MIT wrapper, libarchive BSD). Restore via `sh prototype/vendor/prepare-libarchive.sh`. Browser worker and WASM are local; CSP must not allow unsafe-eval. License notices retained. Tested RAR4 fixture before promotion; additional RAR5/compressed archives still require tests.

R40 PageFlip: opt-in BookHaven portrait leaf adapter. When the HTML wrapper has `data-bh-blank-verso=true`, temporary flipping copies contain only a paper face (no source content), The BookHaven adapter mirrors forward geometry for reverse turns while counter-mirroring actual page content, keeping the true adjacent page behind the blank leaf. Unflagged HTML/image pages retain upstream behavior. MIT license remains in `page-flip/LICENSE`.
