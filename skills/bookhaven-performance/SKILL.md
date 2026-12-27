---
name: bookhaven-performance
description: Measure BookHaven import, reader and scene performance against an unchanged baseline, without trading visual quality for unmeasured speed.
---

# Bookhaven Performance

Use same fixture and device to compare startup, first page, p95 frame timing, memory, OCR and battery. Capture logs and repeat cold/warm runs, distinguish browser and Android. Avoid full-buffer PDF reads where verified range use works; skip hidden frame work. Keep archive size/pixel checks and supported EPUB/PDF semantics. Do not relax security limits to improve speed. Do not claim performance win without measured data.


## G14/G15 measurement protocol

Agree a physical target (model/API/WebView/RAM), refresh rate, network mode, brightness/temperature, workload and absolute plus relative budgets before analysis. Record baseline and candidate signed lab SHA, fixtures, cold/warm definition, repetition count (suggest ≥30 opening/page transitions per stratum; retain raw samples and p50/p95/max), confidence limitations and thermal state. Use Playwright/Node timers to reproduce browser regressions, actual device ADB dumpsys meminfo (both app + WebView renderer PSS, peak/steady), gfxinfo where meaningful, logcat/ANR, Perfetto traces and repeated battery workloads of fixed duration with screen brightness/audio/network controlled. Battery emulator estimate is NOT_RUN physical energy. Capture idle and active separately; reject CPU work while hidden unless necessary. Probe cold/warm PDF page and curl, TTS/OCR, large CBZ/CBR >64 MiB (synthetic unique content), range bytes requested, maximum concurrent decode buffers and pages, cancellation, restart and low space. Use existing PDF range/streaming and archive guards first; investigate actual trace before a code change. OCR benchmark records native text/scan mix, pages per minute, peak memory, accuracy with known ground truth and cancellation; distinguish no TTS engine/unsupported format from success. Report raw data, outliers and untested devices; no arbitrary pooling or removal of slow attempts.
