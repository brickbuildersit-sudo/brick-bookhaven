# G17 composed native game: foreground voice boundary (laboratory only)

Base: c509ca70af250dbdd3e0b39dd6bd3a11f0396eb3. Canonical 70/100 unchanged. No promotion, runtime default, production, private media or personal device changes.

## Actual source composition
- Existing NativeCapabilityDispatcher and the new storage host use the same ForegroundSpeechDispatch typed validation for speak/silence/cancel/localSpeak/localStop. The existing standalone adapter retains its prior capability policy.
- The opt-in `BOOKHAVEN_NATIVE_FOREGROUND_SPEECH=1` stages real NativeSpeechController from pinned original blob through shared typed callback overlay. Removes native legacy interfaces, MainActivity and ReaderService coupling, media service, export/voice-install entry points. Foreground callbacks are native typed events; audio remains dependent on local installed voice, not synthetic success. The private original WAV helper code is not exposed; scope manifest has no permissions. A dedicated package nativegamelab35 permits TTS_SERVICE discovery only, no network or service privileges.
- Exact-origin main-frame/owner/navigation nonce, strict JSON, monotonic IDs, raw rate-limit and bounded response retained in SecureNativeChannel; storage continues its existing single background queue + lease lifecycle. Separate bounded foreground dispatch bucket on UI thread means pending storage does not automatically block all speech/cancel. On channel close, storage revokes owner and foreground controller closes. No second authoritative reading-position store, real Drive, updater, music assets or background controls introduced.
- Before game import, secure voice snapshot is required, bounded and validated; explicit minimal JS compatibility facade (not a native registered object) routes speech to typed commands; no legacy bridge/voice fallback is installed. Foreground command rejection for utterance emits typed error, not success. Current stop rejection still cannot confirm termination if raw/voice rate admission is exhausted; host teardown stops speech. This needs runtime cancellation/pressure validation.
- This profile is deliberately **not** combined with Drive/mixed/range profiles yet. It is not an assertion that the entire G17 native host is migrated. Existing product default stays untouched.

## Executed checks
1. Actual stage of BookHaven game/native SQLite source with foreground profile; default stage separately excludes all new native capabilities. Older standalone adapter's full staging succeeds.
2. SDK35 ECJ compile of final composed staged Java with AndroidX exact locked artifacts (platform archive SHA256 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0; ECJ 3.40.0 SHA256 05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b). 0 errors, 60 warnings (dead code of fixed lab profiles, Android deprecated inset, unused unreachable original helpers, other existing warnings). Compiled owned constant pool check **151 classes; legacy registration/annotations/eval/legacy Activity ABSENT; secure channel PRESENT**. This is static analysis, not DAST/runtime.
3. Node actual secure wire-client + foreground facade tests 11/11 (wrong generation/replay/type/snapshot/close/stale events, denied utterance, no facade update/Drive/position capability).
4. Java actual dispatcher positive/8 negative no-effect tests on JVM org.json:20240303 exact JAR SHA256 3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed. Native TTS engine NOT_RUN. Test JSON dependency is desktop-only, not shipped.
5. No Android device/emulator accessed in this cut; no APK installation or audio playback. Actual API26/35, narrator runtime, combined storage + real TTS event sequencing under pressure, denial/cancellation and frame DAST remain NOT_RUN.

## Reproduce
- Restore pinned public vendor; run `BOOKHAVEN_NATIVE_FOREGROUND_SPEECH=1 node labs/native-durable-media/game-vertical/stage-android.mjs CHECKOUT PUBLIC_VENDOR/pdfjs EMPTY_STAGE`.
- Download platform and ECJ from existing pinned public build inputs, exact AndroidX dependencies lock. Extract AAR classes.jar to compile classpath. ECJ -8 -proc:none -encoding UTF-8 with SDK35 + all locked compile JARs, compile stage/src recursively (no APK). Run `python labs/native-durable-media/game-vertical/verify-secure-host.py CLASSES`.
- `node --test labs/native-durable-media/game-vertical/foreground-game-speech.test.mjs android-build/lab/g17-real-adapter/tests/secure-native.test.mjs`.
- Compile `android-build/lab/g17-real-adapter/tests/ForegroundSpeechDispatchTest.java` and shared dispatcher with ECJ + exact desktop JSON JAR; run its main.

## Next acceptance
Combine the existing actual typed Drive fixture, media/update contract and storage host without adding another owner or legacy fallback. Test actual user entry on dedicated isolated API35 and API26 where available, including active narration while storage runs, voice absence/failure, stop/error, stale lifecycle/iframe origin/replay, unsupported feature and no side effects. Preserve real main and production release. Gate remains PARTIAL.
