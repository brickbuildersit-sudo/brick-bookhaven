# Local optical character recognition: third-party software

Tesseract.js v6.0.1 (Apache-2.0), Tesseract.js-core v6.0.0 (Apache-2.0), and Spanish/English language data packaged by @tesseract.js-data 1.0.0 (4.0.0_best_int integer-optimized LSTM model data, Apache-2.0 upstream; the language npm package metadata declares MIT). Copyright respective upstream authors. The build recipe `tools/prepare-ocr-vendor.sh` pins registry source versions and verifies SHA-512 integrity before bundling the two LSTM core variants and language models; no runtime external requests are allowed. Upstream license texts and distribution/worker third-party notices accompany the bundled code.

- https://github.com/naptha/tesseract.js/tree/v6.0.1
- https://github.com/naptha/tesseract.js-core
- https://github.com/naptha/tessdata
- https://github.com/tesseract-ocr/tessdata_best
- https://tesseract-ocr.github.io/tessdoc/Data-Files
- https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md

OCR is approximate recognition, not translation, and is only invoked on explicit preparation of a locally held PDF when body text is absent. Original PDF remains authoritative. No cloud services or charges. Models and WASM are reproducibly generated at build time and are not committed as large binaries.
