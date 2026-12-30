#!/bin/bash
# Diz onde está o PostgREST; se ainda não estiver neste computador, baixa a versão fixa da página oficial e confere o sha256.
set -euo pipefail
V=12.2.3; SHA=9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c
D="$HOME/.cache/postgrest-$V"; [ -x "$D/postgrest" ] && { echo "$D/postgrest"; exit; }
mkdir -p "$D"; T=$(mktemp "$D/baixando.XXXXXX")
curl -fsSL --retry 3 -o "$T" "https://github.com/PostgREST/postgrest/releases/download/v$V/postgrest-v$V-linux-static-x64.tar.xz"
echo "$SHA  $T" | sha256sum -c --quiet >&2 || { echo "PostgREST baixado não confere com o sha256 esperado: não vai ser usado." >&2; exit 1; }
tar -xJf "$T" -C "$D"; echo "$D/postgrest"
