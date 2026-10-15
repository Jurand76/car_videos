#!/usr/bin/env bash
# Wgrywa kopię produkcji (baza + pliki z Mikrusa) do lokalnego Dockera.
# Uruchom z katalogu autka:  bash scripts/restore-local.sh
# UWAGA: nadpisuje lokalną bazę i lokalne pliki uploadów.
set -euo pipefail
cd "$(dirname "$0")/.."

# Firmowy certyfikat SSL dla buildu API (pip za proxy)
if ! ls photos/api/certs/*.crt >/dev/null 2>&1; then
  if [ -f "$HOME/corp-ca.pem" ]; then
    cp "$HOME/corp-ca.pem" photos/api/certs/corp-ca.crt && echo "Skopiowano ~/corp-ca.pem do photos/api/certs/"
  else
    echo "UWAGA: brak certyfikatu firmowego w photos/api/certs/*.crt — pip w buildzie API może nie przejść."
  fi
fi

DATA="../data"
DUMP="$(ls -t "$DATA"/carphotos_*.dump | head -1)"
echo "Dump: $DUMP"

docker compose --env-file project.env up -d postgres
echo "Czekam na Postgresa..."
until docker compose --env-file project.env exec -T postgres pg_isready -U carphotos >/dev/null 2>&1; do sleep 1; done

docker compose --env-file project.env exec -T postgres \
  pg_restore -U carphotos -d carphotos --clean --if-exists --no-owner --no-privileges < "$DUMP"
echo "Baza wgrana."

docker compose --env-file project.env run --rm --no-deps \
  -v "$(cd "$DATA/storage" && pwd)":/src:ro --entrypoint sh api \
  -c 'mkdir -p /app/storage && cp -a /src/. /app/storage/'
echo "Pliki wgrane. Teraz: npm run dev  →  http://localhost:3010/login"
