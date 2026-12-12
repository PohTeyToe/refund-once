#!/usr/bin/env bash
# Review round 1: reruns the split stacks where the API process is killed (K1, K2, K3,
# both arms) with the API's own log kept and the run's snapshot rows polled, plus one
# variant that raises the Redis Streams pubsub's maxDeliveryAttempts from 5 to 20.
# Same shape as run-all.sh. Run after `npm run build`.
#   N=20 bash scripts/rerun-api-crash.sh
set -u
N=${N:-20}
mkdir -p runs
run_stack() {
  local idx=$1 arm=$2 points=$3 tag=${4:-}
  local name="ro-split-${arm}-${points}${tag:+-$tag}"
  name=$(echo "$name" | tr 'A-Z' 'a-z')
  export COMPOSE_PROJECT_NAME=$name PG_PORT=$((7440 + idx)) REDIS_PORT=$((7480 + idx))
  docker compose up -d --wait >/dev/null 2>&1
  npx tsx harness/run.ts --config split --arm "$arm" --points "$points" --n "$N" \
    --base $((8000 + idx * 100)) --pg "$PG_PORT" --redis "$REDIS_PORT" --settle 10 ${tag:+--tag "$tag"} \
    > "runs/split-${arm}-${tag:-$points}.out" 2>&1
  docker compose down -v >/dev/null 2>&1
}
i=0
for arm in unguarded guarded; do
  for points in K1 K2 K3; do
    i=$((i + 1)); run_stack $i $arm $points &
  done
done
i=$((i + 1)); BENCH_MAX_DELIVERY=20 run_stack $i unguarded K2 variant-mda20 &
wait
echo "all stacks done"
