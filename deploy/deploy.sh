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
  docker compose up -d app cron

  if healthy; then
    docker image prune -f >/dev/null
    echo "Deployed."
    exit 0
  fi
  # ponytail: rolls back the code only; a migration that already ran stays applied. Write migrations backwards-compatible.
  echo "New version is unhealthy; rolling back."
  docker compose logs app --tail 40 || true
  docker image inspect sweday-app:previous >/dev/null 2>&1 && docker tag sweday-app:previous sweday-app:latest
  docker compose up -d --no-build --force-recreate app
  healthy && echo "Rolled back to the previous image."
  exit 1
}

healthy() {
  for _ in $(seq 1 40); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' sweday-app-1 2>/dev/null)" = healthy ] && return 0
    sleep 3
  done
  return 1
}

main "$@"
