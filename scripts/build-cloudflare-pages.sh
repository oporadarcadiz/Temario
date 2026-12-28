#!/usr/bin/env bash
# PRIVATE AULA3 PREVIEW ONLY. NEVER MERGE INTO PRODUCTION.
# No public Aula3 HTML or JS is emitted; server-side bundle is gated.
set -euo pipefail
OUT=".cloudflare-dist"
rm -rf "$OUT"; mkdir -p "$OUT"
node scripts/generate-aula3-preview-assets.mjs
printf '%s\n' '{"version":1,"include":["/*"],"exclude":[]}' > "$OUT/_routes.json"
printf '%s\n' '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Vista privada</title><p>Vista privada temporalmente no disponible.</p>' > "$OUT/index.html"
cp "$OUT/index.html" "$OUT/404.html"
printf '%s\n' '/*' '  Cache-Control: private, no-store' '  X-Robots-Tag: noindex, nofollow, noarchive' > "$OUT/_headers"
test "$(find "$OUT" -type f | wc -l)" = 4
# No private material or UI in fail-open static fallback.
echo "Vista previa privada preparada; los recursos de interfaz están sólo en el módulo servidor."
