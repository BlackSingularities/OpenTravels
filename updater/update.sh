#!/bin/sh
# Waits for a request of the app and carries out one fixed procedure: copy of the
# database, new image, health check and, when something fails, the way back.
# The request holds nothing but a version number.
set -u
BOX=/data/data/update
DB=/data/data/travels.db
SERVICE=app

# step, finished (true/false), error code
report() { printf '{"version":"%s","step":"%s","finished":%s,"error":"%s"}' "$VERSION" "$1" "$2" "${3:-}" > "$BOX/status.tmp" && mv "$BOX/status.tmp" "$BOX/status.json"; }

set_version() { # keeps every other line of .env
  touch .env
  grep -v '^APP_VERSION=' .env > "$BOX/env.tmp" || true
  [ -n "$1" ] && echo "APP_VERSION=$1" >> "$BOX/env.tmp"
  cat "$BOX/env.tmp" > .env && rm -f "$BOX/env.tmp"
}

copy_db() { for part in "" -wal -shm; do rm -f "$2$part"; [ -f "$1$part" ] && cp -p "$1$part" "$2$part"; done; return 0; }

update() {
  OLD=$(sed -n 's/^APP_VERSION=//p' .env 2>/dev/null | tail -n1)
  CONTAINER=$(docker compose ps -aq "$SERVICE" | head -n1)
  [ -z "$CONTAINER" ] && { report failed true no_container; return; }
  OLD_IMAGE=$(docker inspect -f '{{.Image}}' "$CONTAINER")

  report download false
  set_version "$VERSION"
  if ! docker compose pull --quiet "$SERVICE"; then
    set_version "$OLD"; report failed true download; return
  fi
  NEW_NAME=$(docker compose config --images "$SERVICE" | head -n1)

  report backup false
  docker compose stop "$SERVICE"
  if ! copy_db "$DB" "$BOX/before.db"; then
    set_version "$OLD"; docker compose start "$SERVICE"; report failed true backup; return
  fi

  report start false
  if docker compose up -d --no-build --no-deps --wait --wait-timeout 240 "$SERVICE"; then
    report done true; return
  fi

  # The old image may have lost its name ("latest" moved), so it is named again.
  docker compose stop "$SERVICE"
  copy_db "$BOX/before.db" "$DB"
  set_version "$OLD"
  OLD_NAME=$(docker compose config --images "$SERVICE" | head -n1)
  docker tag "$OLD_IMAGE" "$OLD_NAME"
  if docker compose up -d --no-build --no-deps --wait --wait-timeout 240 "$SERVICE"; then
    docker rmi "$NEW_NAME" >/dev/null 2>&1
    report failed true rolled_back
  else
    report failed true broken
  fi
}

mkdir -p "$BOX"
while :; do
  touch "$BOX/alive"
  if [ -f "$BOX/request" ]; then
    VERSION=$(head -c 40 "$BOX/request" | tr -d '\n')
    rm -f "$BOX/request"
    if echo "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then update; fi
  fi
  sleep 3
done
