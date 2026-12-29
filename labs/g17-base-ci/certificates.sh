#!/usr/bin/env bash
set -euo pipefail
umask 077
D="${1:?new transient directory for disposable certificates}"
test ! -e "$D"; mkdir -m700 "$D"
for name in trusted wrong; do
  openssl req -new -x509 -newkey rsa:2048 -nodes -sha256 -days 1 \
    -subj "/CN=BookHaven Synthetic BASE-PUBLIC LAB58 $name" \
    -addext 'subjectAltName=IP:127.0.0.1' \
    -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign' \
    -keyout "$D/$name.key" -out "$D/$name.pem" >/dev/null 2>&1
  openssl x509 -in "$D/$name.pem" -outform DER -out "$D/$name.der"
  openssl x509 -in "$D/$name.pem" -noout -checkip 127.0.0.1
  openssl x509 -in "$D/$name.pem" -noout -checkend 3600
done
test "$(sha256sum "$D/trusted.der" | cut -d' ' -f1)" != "$(sha256sum "$D/wrong.der" | cut -d' ' -f1)"
printf 'trusted DER SHA256=%s\n' "$(sha256sum "$D/trusted.der"|cut -d' ' -f1)"
printf 'wrong DER SHA256=%s\n' "$(sha256sum "$D/wrong.der"|cut -d' ' -f1)"
