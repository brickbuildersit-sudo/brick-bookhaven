#!/usr/bin/env bash
# Synthetic public qcms candidate. No production runtime, no cache/artifact upload.
set -euo pipefail
[[ $# == 2 ]] || exit 2
root=$1; repo=$2; mkdir "$root/toolchain" "$root/downloads" "$root/cli"
manifest_url=https://static.rust-lang.org/dist/channel-rust-1.97.1.toml
curl --proto '=https' --proto-redir '=https' -fLsS --max-time 45 "$manifest_url" -o "$root/downloads/rust-manifest.toml"
printf '%s  %s\n' 03569b1886ceb5c05276b50c8431ab111de944cd6140fe1fa7d821dd8e0f29cf "$root/downloads/rust-manifest.toml" | sha256sum -c -
# Official exact release xz hashes from pinned manifest, no rustup floating channel.
while read -r name sha;do
  p="$root/downloads/$name.tar.xz"
  curl --proto '=https' --proto-redir '=https' -fLsS --retry 1 --max-time 180 "https://static.rust-lang.org/dist/2026-07-16/$name.tar.xz" -o "$p"
  printf '%s  %s\n' "$sha" "$p" | sha256sum -c -
  tar -xJf "$p" -C "$root/downloads"
  bash "$root/downloads/$name/install.sh" --prefix="$root/toolchain" --disable-ldconfig
 done <<'RUST'
rustc-1.97.1-x86_64-unknown-linux-gnu 9819d0a32d56bd339585319c80260e332779f5541fd66838ab7e016d6c814819
cargo-1.97.1-x86_64-unknown-linux-gnu e1be5f5ff7f7f80ca506fb65770b759edbdc6d303781ed71c5de8ec8a8394779
rust-std-1.97.1-x86_64-unknown-linux-gnu 1c1e704ae80126b7de34f72ea2825f7fd01736dec20732faed47374b95282fba
rust-std-1.97.1-wasm32-unknown-unknown fa0edb6e9f34faae5735554d62d50875eded839dc707d0f1c01467a918d8453b
RUST
export PATH="$root/toolchain/bin:$PATH" RUSTC="$root/toolchain/bin/rustc"
rustc -Vv | tee "$root/rust-version.txt"
grep -F 'commit-hash: 8bab26f4f68e0e26f0bb7960be334d5b520ea452' "$root/rust-version.txt"
cargo -V
cli="$root/downloads/bindgen.tar.gz"
curl --proto '=https' --proto-redir '=https' -fLsS --retry 1 --max-time 120 https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.126/wasm-bindgen-0.2.126-x86_64-unknown-linux-musl.tar.gz -o "$cli"
printf '%s  %s\n' 064948d58e2d6c0a745216477a639ba696216d6309aaa902939d1b865b1d869d "$cli" | sha256sum -c -
tar -xzf "$cli" --strip-components=1 -C "$root/cli"
"$root/cli/wasm-bindgen" --version | grep -Fx 'wasm-bindgen 0.2.126'
python3 "$repo/labs/g18-qcms-source/prepare-candidate.py" "$root/downloads" "$root/prepared" "$repo/labs/g18-qcms-source/candidate-Cargo.lock"
cat "$root/prepared/input-inventory.json"
