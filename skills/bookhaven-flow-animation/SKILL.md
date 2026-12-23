---
name: bookhaven-flow-animation
description: Produce and integrate isolated character and environment animation clips for Bookhaven using approved artwork, Google Flow when available, local alpha extraction, and collision-safe game event states.
---
Read [production](references/production.md) for constraints, plan and evidence.
- Author with exact art, face/body refs, one isolated subject, consistent scale, fixed camera, chroma green plate, contact/return pose, no surrounding props except the one being manipulated. Use a synchronized two-actor clip only during genuine contact. Do not use a whole-room movie as gameplay.
- Use 720p, one output, duration appropriate to action, included credits only. Confirm cost and privacy. Do not purchase, publish or bypass provider denials. Reuse existing approved source when possible; do not upload personal photos.
- Download original, keep SHA/provenance. Postprocess only: chroma matte, local segmentation, fixed scale/anchor, atlas pack and actual drawn/video frames, never optical-flow morph or cutout deformation. Inspect edge, pose timing, contacts, background/identity consistency.
- Define root/pivots, state machine and independent z-layer per actor, support, furniture and environment effects. Route behind furniture with geometry and reservations. Store action manifest, duration, loop, compatible states. Do not render paired subjects twice. Buttons use reusable finite DOM event animation and accessible selection rather than videos.
- Test no collisions, state interruption, coverage, memory and runtime, quality at mobile scale. Missing/blocked clip stays explicitly missing; never claim completion because code passes. Keep offline APK without provider dependency. Verify installer signature, asset inclusion and report device tests not run.
