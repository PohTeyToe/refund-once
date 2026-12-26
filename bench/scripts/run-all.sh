#!/usr/bin/env bash
# Runs every stack, each with its own Postgres and Redis (Docker Compose project), then tears
# each stack's containers and volumes down. Run after `npm run build`.
#   N=20 bash scripts/run-all.sh           # all 20 stacks at once
#   N=20 JOBS=9 bash scripts/run-all.sh    # for a machine with less room
set -u
N=${N:-20}
JOBS=${JOBS:-20}
mkdir -p runs
i=0
run_stack() {
  local idx=$1 config=$2 arm=$3 points=$4 settle=$5
  local name="ro-${config}-${arm}-${points//,/}"
  name=$(echo "$name" | tr 'A-Z' 'a-z')
  export COMPOSE_PROJECT_NAME=$name PG_PORT=$((7440 + idx)) REDIS_PORT=$((7480 + idx))
  docker compose up -d --wait >/dev/null 2>&1
  npx tsx harness/run.ts --config "$config" --arm "$arm" --points "$points" --n "$N" \
    --base $((8000 + idx * 100)) --pg "$PG_PORT" --redis "$REDIS_PORT" --settle "$settle" \
    > "runs/${config}-${arm}-${points//,/}.out" 2>&1
  docker compose down -v >/dev/null 2>&1
}
start() {
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  i=$((i + 1)); run_stack $i "$@" &
}
# Longest stacks first, so a limited JOBS finishes sooner.
for arm in unguarded guarded; do
  start split $arm K0,K2W 10
  start single $arm K0,K1 5
done
for arm in unguarded guarded; do
  for points in KM K1 K2 K3 K4; do start split $arm $points 10; done
  for points in KM K2 K3; do start single $arm $points 5; done
done
wait
echo "all stacks done"
