#!/bin/bash
# Reproduce the signal, not necessarily the random Ogg serial/container bytes.
set -euo pipefail
: "${1:?fresh output directory}"
mkdir -p "$1"
test ! -e "$1/herbs.ogg" && test ! -e "$1/snow-queen.ogg"
ffmpeg -v error -f lavfi -i 'sine=frequency=440:sample_rate=22050:duration=4' -c:a libvorbis -q:a 3 "$1/herbs.ogg"
ffmpeg -v error -f lavfi -i 'sine=frequency=660:sample_rate=22050:duration=4' -c:a libvorbis -q:a 3 "$1/snow-queen.ogg"
