#!/usr/bin/env bash
# The same crashes on Mastra (one process), LangGraph and Temporal, each with the four guards. Every
# stack gets its own databases (a Docker Compose project), removed at the end. The model and the
# payment service each take 250 ms to answer. Needs `npm install --prefix others`, and for Mastra the
# 1.91.0 packages and `npm run build`.
#   bash scripts/run-frameworks.sh                                # everything, 20 runs per cell, hours
#   CONFIGS=langgraph POINTS="K2 OLD" N=5 bash scripts/run-frameworks.sh
#   CONFIGS= INSTANT=1 bash scripts/run-frameworks.sh             # only LangGraph with instant answers
# .github/workflows/measure.yml runs one framework and point per job and puts the table together.
set -u
N=${N:-20}
JOBS=${JOBS:-2}
CONFIGS=${CONFIGS-single langgraph temporal}
POINTS=${POINTS:-K0 KM K1 KP K2 K3 KR OLD DUP}
INSTANT=${INSTANT:-}
mkdir -p runs
i=0
failed=$(mktemp)
run_stack() {
  local idx=$1 config=$2 arm=$3 point=$4 tag=$5 latency=$6 durability=${7:-async}
  local pg=$((7840 + idx)) redis=$((8040 + idx)) temporal=$((8240 + idx)) services=(postgres) profile=()
  [ "$config" = temporal ] && services+=(temporal) && profile=(--profile temporal)
  export COMPOSE_PROJECT_NAME=$(echo "ro-$config-$arm-$tag" | tr 'A-Z' 'a-z')
  export PG_PORT=$pg REDIS_PORT=$redis TEMPORAL_PORT=$temporal LANGGRAPH_DURABILITY=$durability
  docker compose "${profile[@]}" up -d --wait "${services[@]}" >/dev/null 2>&1
  npx tsx harness/run.ts --config "$config" --arm "$arm" --points "$point" --n "$N" --fresh-orders --latency "$latency" --tag "$tag" \
    --base $((12000 + idx * 30)) --pg "$pg" --redis "$redis" --temporal "$temporal" --settle 5 > "runs/$config-$arm-$tag.out" 2>&1 \
    || echo "$config $arm $tag" >> "$failed"
  docker compose "${profile[@]}" down -v >/dev/null 2>&1
}
start() {
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do wait -n; done
  i=$((i + 1))
  run_stack $i "$@" &
}
for config in $CONFIGS; do
  for point in $POINTS; do
    for arm in unguarded key guarded order; do start "$config" "$arm" "$point" "$point" 250; done
  done
done
# LangGraph saves in the background by default. With services that answer at once, does the save lose the race?
if [ -n "$INSTANT" ]; then
  start langgraph key K2 variant-instant-async 0 async
  start langgraph key K2 variant-instant-sync 0 sync
  start langgraph order K2 variant-instant-async 0 async
fi
wait
[ -s "$failed" ] && echo "These stacks did not finish:" && cat "$failed" && exit 1
echo "all stacks done"
