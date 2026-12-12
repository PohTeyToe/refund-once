#!/usr/bin/env bash
# Runs every stack side by side, each with its own Postgres and Redis (Docker Compose
# project), then tears each stack's containers and volumes down. Run after `npm run build`.
#   N=20 bash scripts/run-all.sh
set -u
N=${N:-20}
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
for arm in unguarded guarded; do
  for points in K0,K1 K2 K3; do
    i=$((i + 1)); run_stack $i single $arm $points 5 &
  done
  for points in K0,K2W K1 K2 K3 K4; do
    i=$((i + 1)); run_stack $i split $arm $points 10 &
  done
done
wait
echo "all stacks done"
