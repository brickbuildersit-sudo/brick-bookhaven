# G17 composed host37 Windows build evidence (2026-12-28)
Base b016c1c43908da3a2071c6b23c6b8125e1c03992.
First Windows stage passed but javac -encoding UTF-8 rejected cp1252 generated sources (bytes F3/E1 at Spanish messages). Exact cause was implicit Python Path.write_text/read_text Windows host encoding. Corrected these three stage generators explicitly to UTF-8 and LF; no functional controller changes. Fresh separate stage built with pinned SDK35, locked AndroidX, isolated JDK17, exact synthetic fixture bytes. No reinstall or state reset.
Fresh build:
- org.brick.bookhaven.nativegamelab37, size 4723926 bytes
- SHA256 2bdee91a8b7fcb35108736ef379788e21bc9293769594f612739addc49458ebe
- disposable signer SHA256 2ddcac7e50b1537718d9f1a3a7fa1c2d6fa2a1a28ce00d946149da303822dbb2
- 168 owned classes including generated R classes, zero legacy markers; v2/v3 single signer verified; permissions exactly empty, zipalign passed.
Elevated read-only preflight found private port5039 PID20776 and emulator PID8292/qemu6372 on 5580/5581, occupied. No emulator started, stopped or modified; APK runtime NOT_RUN. Code-only checkpoint, no production, no score change. All resources are synthetic, APK kept within isolated Legion lab; no APK/key committed.
