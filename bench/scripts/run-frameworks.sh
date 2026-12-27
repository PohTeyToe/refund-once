#!/usr/bin/env bash
# The same crashes on Mastra (one process), LangGraph and Temporal, side by side. Every stack gets its
# own databases (Docker Compose project), removed at the end. The model and the payment service each
# take 250 ms to answer. Needs the 1.91.0 packages and build in bench/ and `npm install` in others/.
#   N=10 bash scripts/run-frameworks.sh          # everything
#   ONLY=langgraph bash scripts/run-frameworks.sh   # stacks whose name contains this
set -u
N=${N:-10}
JOBS=${JOBS:-3}
ONLY=${ONLY:-}
mkdir -p runs
i=0
run_stack() {
  local idx=$1 config=$2 arm=$3 points=$4 latency=$5 tag=$6 durability=${7:-async}
  local name="ro-$config-$arm-$tag" pg=$((7840 + idx)) redis=$((7880 + idx)) temporal=$((7920 + idx))
  export COMPOSE_PROJECT_NAME=$name PG_PORT=$pg REDIS_PORT=$redis TEMPORAL_PORT=$temporal LANGGRAPH_DURABILITY=$durability
  local profile=() services=(postgres)
  [ "$config" = temporal ] && profile=(--profile temporal) && services=(postgres temporal)
  docker compose "${profile[@]}" up -d --wait "${services[@]}" >/dev/null 2>&1
  npx tsx harness/run.ts --config "$config" --arm "$arm" --points "$points" --n "$N" --fresh-orders --latency "$latency" --tag "$tag" \
    --base $((12000 + idx * 100)) --pg "$pg" --redis "$redis" --temporal "$temporal" --settle 5 > "runs/$config-$arm-$tag.out" 2>&1
  docker compose "${profile[@]}" down -v >/dev/null 2>&1
}
start() {
  i=$((i + 1))
  [[ "$1-$2-$5" == *"$ONLY"* ]] || return 0
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  run_stack $i "$@" &
}
# Recovery takes Mastra about 17 s a run (its 15 s claim has to lapse), so its points are split in two.
for arm in unguarded key guarded order; do
  start single $arm K0,KM,K1,KP,K2 250 crash-a
  start single $arm K3,KR,OLD,DUP 250 crash-b
done
for config in langgraph temporal; do
  for arm in unguarded key guarded order; do start $config $arm K0,KM,K1,KP,K2,K3,KR,OLD,DUP 250 crash; done
done
# LangGraph saves in the background by default. With services that answer at once, does the save lose the race?
start langgraph key K2 0 variant-instant-async async
start langgraph key K2 0 variant-instant-sync sync
start langgraph order K2 0 variant-instant-async async
wait
echo "all stacks done"
