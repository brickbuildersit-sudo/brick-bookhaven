# P1g-a: Narration lifecycle controller

Base e0b865ea8625a0b660eeef0354d73a31a098f78c; experimental only. The new reader-narration-controller owns sentence queue creation, local language/voice selection and inventory presentation, speech-driver creation/rebuild/destroy, seek and resume anchor, media metadata, progress events, boundary/end continuation, and sleep timer. The text reader provides UI callbacks and native speech/media/scheduling ports. Epoch guards invalidate old callbacks and deferred completion when a driver is replaced or closed. Text session retains its existing persisted record. Page-turn, renderer, native TTS adapter, assets and schemas not changed.

244/244 Node app+Worker tests pass; three new tests check saved cursor and local regional selection, stale callbacks and deferred completion invalidation, boundary stepping and cancellable timer. Strict JSDoc, dependency and global access rules added. Existing Chromium fixed-source/synthetic speech test will re-run in CI.

Criterion 07 remains PARTIAL: graphics/rendering/gesture/curl integration still to separate. No production promotion.
