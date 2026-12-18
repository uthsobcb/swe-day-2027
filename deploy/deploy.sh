#!/usr/bin/env bash
# Deploys origin/main on this server. CI runs it through an SSH key whose only allowed command is
# this script (see docs/deployment.md, "CI/CD"); it is also safe to run by hand.
# Wrapped in main() so bash parses it fully before `git reset` replaces this file.
set -euo pipefail

main() {
  cd "$(dirname "$(readlink -f "$0")")/.."
  exec 9>/tmp/sweday-deploy.lock
  flock -n 9 || { echo "Another deploy is running."; exit 1; }

  git fetch -q origin main
  git reset -q --hard origin/main # untracked deploy/.env stays
  echo "Deploying $(git log --oneline -1)"
  cd deploy

  docker image inspect sweday-app:latest >/dev/null 2>&1 && docker tag sweday-app:latest sweday-app:previous
  docker compose build -q app
  docker compose up -d --wait mongo
  # Both are idempotent: missing indexes are created, pending migrations applied.
  docker compose run --rm --no-deps -T app npm run -s db:indexes
  docker compose run --rm --no-deps -T app npm run -s db:migrate

  if rollout; then
    docker compose up -d --no-deps cron
    docker image prune -f >/dev/null
    echo "Deployed."
    exit 0
  fi
  # ponytail: rolls back the code only; a migration that already ran stays applied. Write migrations backwards-compatible.
  docker image inspect sweday-app:previous >/dev/null 2>&1 && docker tag sweday-app:previous sweday-app:latest
  echo "New version is unhealthy; the previous one is still serving."
  exit 1
}

# Starts the new container next to the old one and removes the old one only once the new one is healthy,
# so the site stays up (Traefik sends traffic to healthy containers only).
# ponytail: changing the app's traefik.* labels makes Traefik drop the conflicting routes while both run (a few seconds).
rollout() {
  local old new
  old=$(docker compose ps -q app)
  docker compose up -d --no-deps --no-build --no-recreate --scale app=$(($(wc -w <<<"$old") + 1)) app
  new=$(docker compose ps -aq app | grep -vxF "${old:-none}")
  if ! healthy "$new"; then
    docker logs --tail 40 "$new" || true
    docker rm -f "$new" >/dev/null
    return 1
  fi
  [ -z "$old" ] && return 0
  # Drain first: /tmp/drain fails the health check, so Traefik stops using the old container before it stops.
  local c
  for c in $old; do docker exec "$c" touch /tmp/drain || true; done
  for c in $old; do
    for _ in $(seq 1 20); do
      [ "$(docker inspect -f '{{.State.Health.Status}}' "$c")" = unhealthy ] && break
      sleep 2
    done
  done
  sleep 3 # Traefik applies changes within 2s
  docker stop $old >/dev/null
  docker rm $old >/dev/null
}

healthy() {
  for _ in $(seq 1 40); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null)" = healthy ] && return 0
    sleep 3
  done
  return 1
}

main "$@"
