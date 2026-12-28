#!/usr/bin/env bash
# The same crashes on Mastra (one process) and the frameworks in others/stacks.ts, each with the four
# guards. Every stack gets its own databases (a Docker Compose project), removed at the end. The model
# and the payment service each take 250 ms to answer. Install a framework first with
# `bash others/setup.sh <name>`; Mastra needs the 1.91.0 packages and `npm run build`.
#   bash scripts/run-frameworks.sh                                # everything, 20 runs per cell, hours
#   CONFIGS=langgraph POINTS="K2 OLD" N=5 bash scripts/run-frameworks.sh
#   CONFIGS= INSTANT=1 bash scripts/run-frameworks.sh             # only LangGraph with instant answers
#   CONFIGS= STEP_ID=1 bash scripts/run-frameworks.sh             # only the AI SDK with its step id as the key
# .github/workflows/measure.yml runs one framework and point per job and puts the table together.
set -u
N=${N:-20}
JOBS=${JOBS:-2}
CONFIGS=${CONFIGS-single langgraph temporal crewai pydantic-ai openai-agents ai-sdk}
POINTS=${POINTS:-K0 KM K1 KP K2 K3 KR OLD DUP}
INSTANT=${INSTANT:-}
STEP_ID=${STEP_ID:-}
mkdir -p runs
i=0
failed=$(mktemp)
run_stack() {
  local idx=$1 config=$2 arm=$3 point=$4 tag=$5 latency=$6 durability=${7:-async}
  local pg=$((7840 + idx)) redis=$((8040 + idx)) temporal=$((8240 + idx)) services=(postgres) profile=()
  case "$config" in temporal | openai-agents) services+=(temporal); profile=(--profile temporal) ;; esac
  # The AI SDK's Postgres World notices a dead worker after about 45 s.
  local deadline=45; [ "$config" = ai-sdk ] && deadline=120
  export COMPOSE_PROJECT_NAME=$(echo "ro-$config-$arm-$tag" | tr 'A-Z' 'a-z')
  export PG_PORT=$pg REDIS_PORT=$redis TEMPORAL_PORT=$temporal LANGGRAPH_DURABILITY=$durability
  # Docker Hub answers with an error now and then.
  for wait in 0 15 60; do
    sleep $wait
    docker compose "${profile[@]}" up -d --wait "${services[@]}" >/dev/null 2>&1 && break
  done
  npx tsx harness/run.ts --config "$config" --arm "$arm" --points "$point" --n "$N" --fresh-orders --latency "$latency" --tag "$tag" \
    --base $((12000 + idx * 30)) --pg "$pg" --redis "$redis" --temporal "$temporal" --settle 5 --deadline "$deadline" > "runs/$config-$arm-$tag.out" 2>&1 \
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
    if [[ "$point" == DOWN* ]]; then
      # What each framework does with the order guard's 14 seconds of waiting. Not in the table.
      start "$config" order "$point" "variant-$point" 250
      continue
    fi
    for arm in unguarded key guarded order; do
      # A CrewAI tool never learns its tool call id, so the two guards that need it can't be built.
      [ "$config" = crewai ] && { [ "$arm" = key ] || [ "$arm" = guarded ]; } && continue
      start "$config" "$arm" "$point" "$point" 250
    done
  done
done
# LangGraph saves in the background by default. With services that answer at once, does the save lose the race?
if [ -n "$INSTANT" ]; then
  start langgraph key K2 variant-instant-async 0 async
  start langgraph key K2 variant-instant-sync 0 sync
  start langgraph order K2 variant-instant-async 0 async
fi
# The Workflow SDK's docs use the step id as the key instead of the tool call id.
if [ -n "$STEP_ID" ]; then
  export BENCH_CALL_ID=step
  start ai-sdk key OLD variant-step-id-old 250
  start ai-sdk key K2 variant-step-id-k2 250
fi
wait
[ -s "$failed" ] && echo "These stacks did not finish:" && cat "$failed" && exit 1
echo "all stacks done"
