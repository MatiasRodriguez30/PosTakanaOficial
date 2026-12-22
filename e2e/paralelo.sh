#!/bin/bash
# Corre celular, tablet y PC a la vez, cada uno en su copia, con su API y sus puertos (más partes saturan el servidor). Uso: e2e/paralelo.sh [spec...]
raiz=$(cd "$(dirname "$0")/.." && pwd); tmp=$(mktemp -d /tmp/takana-e2e-par-XXXX); n=0; pids=()
[ -z "$E2E_BACK_DIR" ] && [ -f "$raiz/../back/lugares.py" ] && export E2E_BACK_DIR="$(cd "$raiz/../back" && pwd)"
for p in celular tablet pc; do
  d=$tmp/$p; mkdir -p "$d"; n=$((n+1))
  tar -C "$raiz" --exclude=./node_modules --exclude=./dist --exclude=./.git --exclude=./android --exclude=./test-results -cf - . | tar -C "$d" -xf -
  ln -s "$raiz/node_modules" "$d/node_modules"
  sed -i "s/18071/1817$n/g; s/3179/327$n/g" "$d"/e2e/*.mjs "$d"/e2e/*.js "$d"/e2e/*.py "$d"/playwright.config.js
  (cd "$d" && node_modules/.bin/playwright test --project=$p "$@" >"$tmp/$p.log" 2>&1) & pids+=($!)
done
mal=0; for i in "${pids[@]}"; do wait "$i" || mal=1; done
for p in celular tablet pc; do echo "== $p"; grep -E "^\s+(✘|[0-9]+ (passed|failed|flaky))|^\s+[0-9]+\) " "$tmp/$p.log" || tail -15 "$tmp/$p.log"; done
[ $mal = 0 ] && rm -rf "$tmp" || echo "Detalle en $tmp"
exit $mal
