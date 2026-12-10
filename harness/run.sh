#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
HARNESS_DIR="$ROOT_DIR/harness"
COMPOSE_FILE="$HARNESS_DIR/docker-compose.yml"
RESULTS_DIR="$HARNESS_DIR/results"
HH_INPUT="${HANDMADE_HAVEN_PATH:-$ROOT_DIR/../Handmade-Haven}"
if command -v cygpath >/dev/null 2>&1; then
  HH_INPUT="$(cygpath -u "$HH_INPUT")"
fi
if [[ ! -d "$HH_INPUT" ]]; then
  echo "Handmade Haven checkout not found: $HH_INPUT" >&2
  echo "Set HANDMADE_HAVEN_PATH to its local checkout; no scenario traffic was sent." >&2
  exit 2
fi
HH_PATH="$(cd "$HH_INPUT" && pwd -P)"
HH_DOCKER_PATH="$HH_PATH"
HARNESS_DOCKERFILE="$HARNESS_DIR/hh.Dockerfile"
if command -v cygpath >/dev/null 2>&1; then
  HH_DOCKER_PATH="$(cygpath -m "$HH_PATH")"
  HARNESS_DOCKERFILE="$(cygpath -m "$HARNESS_DOCKERFILE")"
fi
if [[ ! -f "$HH_PATH/package.json" || ! -f "$HH_PATH/package-lock.json" ]]; then
  echo "Handmade Haven must contain package.json and package-lock.json: $HH_PATH" >&2
  exit 2
fi

mkdir -p "$RESULTS_DIR"
RUN_ID="$(date +%s)-$$"
PROJECT="sentinel-harness-$RUN_ID"
RUN_ENV="$(mktemp "${TMPDIR:-/tmp}/sentinel-harness-env.XXXXXX")"
chmod 600 "$RUN_ENV"
COMPOSE=(docker compose --project-directory "$ROOT_DIR" --env-file "$RUN_ENV" -p "$PROJECT" -f "$COMPOSE_FILE")

cleanup() {
  "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$RUN_ENV" "$RESULTS_DIR/.run-state.json"
}
trap cleanup EXIT INT TERM

cat > "$RESULTS_DIR/latest.json" <<'JSON'
{
  "status": "not_run",
  "mode": "local",
  "reason": "The stack did not reach the scenario test stage.",
  "honesty": "The results measure Sentinel against scenarios we wrote, not real-world detection accuracy."
}
JSON
cat > "$RESULTS_DIR/latest.md" <<'MD'
# Sentinel scenario results

Status: **not run**. The local stack did not reach the scenario test stage.

The results measure Sentinel against scenarios we wrote, not real-world detection accuracy.
MD

write_env() {
  local enabled="$1"
  cat > "$RUN_ENV" <<EOF
HANDMADE_HAVEN_PATH=$HH_DOCKER_PATH
HARNESS_HH_DOCKERFILE=$HARNESS_DOCKERFILE
SENTINEL_APP_ID=$APP_ID
SENTINEL_API_KEY=$APP_KEY
SENTINEL_ENABLED=$enabled
EOF
}

APP_ID=""
APP_KEY=""
write_env false

wait_url() {
  local url="$1"
  local label="$2"
  for attempt in $(seq 1 90); do
    if curl --fail --silent --show-error --max-time 2 "$url" >/dev/null 2>&1; then
      echo "$label is healthy"
      return 0
    fi
    sleep 1
  done
  echo "$label did not become healthy: $url" >&2
  return 1
}

docker --version >/dev/null
docker compose version >/dev/null
echo "Building local-only Sentinel + Handmade Haven stack"
"${COMPOSE[@]}" up -d --build mongo postgres sentinel-backend
wait_url "http://127.0.0.1:8000/v1/health" "Sentinel"

"${COMPOSE[@]}" exec -T sentinel-backend python -m alembic upgrade head
"${COMPOSE[@]}" exec -T sentinel-backend python -c "from app.db.database import SessionLocal; from app.models.user import User; db=SessionLocal(); owner=db.query(User).filter_by(email='harness-owner@example.test').first(); db.add(User(full_name='Harness Owner', email='harness-owner@example.test', password_hash='local-fixture-only')) if owner is None else None; db.commit(); db.close()"
SEED_OUTPUT="$("${COMPOSE[@]}" exec -T sentinel-backend python scripts/seed.py)"
APP_ID="$(printf '%s\n' "$SEED_OUTPUT" | sed -n 's/^Application ID: //p' | tail -n 1)"
APP_KEY="$(printf '%s\n' "$SEED_OUTPUT" | sed -n 's/^Application key (shown once): //p' | tail -n 1)"
unset SEED_OUTPUT
if [[ -z "$APP_ID" || -z "$APP_KEY" ]]; then
  echo "Backend seed did not return an application ID and one-time key." >&2
  exit 1
fi
write_env false

"${COMPOSE[@]}" up -d --build hh-backend
wait_url "http://127.0.0.1:5000/" "Handmade Haven"
"${COMPOSE[@]}" run --rm scenario-runner python run.py --prepare

write_env true
"${COMPOSE[@]}" up -d --no-deps --force-recreate hh-backend
wait_url "http://127.0.0.1:5000/" "Handmade Haven with Sentinel enabled"

"${COMPOSE[@]}" run --rm scenario-runner python run.py --local
