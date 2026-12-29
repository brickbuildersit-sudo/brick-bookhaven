#!/usr/bin/env python3
"""Generate, but never execute, an evidence-only builder from the exact prior source."""
import argparse,hashlib,pathlib
EXPECTED='df868e4bee6651ec22ed114e4d2328e6acfe3a57a49c8a12e39a9f4de6ad8dc7'
def replace_once(text,old,new):
    if text.count(old)!=1: raise ValueError('exact preimage mismatch: '+old[:90])
    return text.replace(old,new)
def prepare(source):
    if hashlib.sha256(source).hexdigest()!=EXPECTED: raise ValueError('original builder hash mismatch')
    s=source.decode('utf8')
    # Only require the exact original compiler, plus read-only evidence tools.
    anchor='mkdir -p "$OUT"; OUT=$(realpath "$OUT")'
    s=replace_once(s,anchor,'''# Strictly match the observed compiler revision, not just its version.
emcc --version | head -1 | grep -F '6.0.6 (ce75e06884093bcefb86a6b8fd56a5d62a4cc245)' >/dev/null || { echo 'Unexpected compiler source revision'; exit 2; }
# The pinned image does not put the LLVM binaries on PATH. Use the compiler's
# own exact configured LLVM_ROOT, not host tools or an unpinned download.
llvm_root=$(em-config LLVM_ROOT)
[[ $(realpath "$llvm_root") == /emsdk/upstream/bin ]] || { echo 'BLOCKED: unexpected configured LLVM_ROOT'; exit 2; }
export PATH="$llvm_root:$PATH"
for exe in python3 wasm-ld llvm-ar llvm-nm llvm-objdump; do command -v "$exe" >/dev/null || { echo "BLOCKED: missing $exe";exit 2; }; done
for option in '-Map' '--trace'; do wasm-ld --help | grep -F -- "$option" >/dev/null || { echo "BLOCKED: linker lacks $option";exit 2; }; done
'''+anchor)
    # patch target-generated link script, not compiler configure, original source or flags.
    s=replace_once(s,'cmake --build "$build" --parallel 2 --target bsdtar --verbose 2>&1 | tee "$OUT/link-commands.txt"', '''python3 /audit/collect-rar-link.py instrument "$build/tar/CMakeFiles/bsdtar.dir/link.txt" "$OUT"
cmake --build "$build" --parallel 2 --target bsdtar --verbose 2>&1 | tee "$OUT/link-commands.txt"
grep -F -- "-Wl,-Map,$OUT/bsdtar-link.map" "$OUT/link-commands.txt" | grep -F -- '-Wl,--trace' >/dev/null
test -s "$OUT/bsdtar-link.map"''')
    # Ensure final output exact bytes, or do not treat linker evidence as the old binary.
    s=replace_once(s,'cp "$src/COPYING" "$OUT/LICENSE"', '''cp "$src/COPYING" "$OUT/LICENSE"
# Same published A/B payloads: the map alone cannot validate a different binary.
printf '%s  %s\\n' \\
 '755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8' "$OUT/bsdtar-core.js" \\
 'efda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8' "$OUT/bsdtar-core.wasm" \\
 '30e556b3959e3985d66efefec5eaac51d4995053caa1d3cffe6eb916f146f229' "$OUT/LICENSE" | sha256sum -c -
# Save raw evidence even if the independent collector rejects the map grammar.
cp "$build/compile_commands.json" "$OUT/compile_commands.json"
grep -E '^(BUILD_SHARED_LIBS|ENABLE_|POSIX_REGEX_LIB:)' "$build/CMakeCache.txt" > "$OUT/CMake-flags.txt"
emcc --version > "$OUT/toolchain.txt"; cmake --version >> "$OUT/toolchain.txt"; "$BUILD_TOOL" --version >> "$OUT/toolchain.txt"
sha256sum /emsdk/upstream/emscripten/tools/system_libs.py > "$OUT/system-libs-source-sha256.txt"
python3 /audit/collect-rar-link.py collect "$OUT" "$build" "$EM_CACHE" "$src"
wasm-ld --version > "$OUT/wasm-ld-version.txt"
llvm-nm --version > "$OUT/llvm-nm-version.txt"
llvm-objdump -h "$wasm" > "$OUT/wasm-sections.txt"''')
    return s.encode()
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('original',type=pathlib.Path);p.add_argument('generated',type=pathlib.Path)
    a=p.parse_args();a.generated.open('xb').write(prepare(a.original.read_bytes()))
    print('PREPARED ONLY',hashlib.sha256(a.generated.read_bytes()).hexdigest(),a.generated)
if __name__=='__main__':main()
