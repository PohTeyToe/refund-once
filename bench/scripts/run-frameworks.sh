#!/usr/bin/env bash
# The same crashes on Mastra (one process) and the frameworks in others/stacks.ts, each with the four
# guards. Every stack gets its own databases (a Docker Compose project), removed at the end. The model
# and the payment service each take 250 ms to answer. Install a framework first with
# `bash others/setup.sh <name>`; Mastra needs the 1.91.0 packages and `npm run build`.
#   bash scripts/run-frameworks.sh                                # the whole table, hours
#   CONFIGS=langgraph POINTS="K2 OLD" N=5 bash scripts/run-frameworks.sh
# POINTS also takes runs that are not in the table:
#   DOWN8, DOWN30  the payment service is down for the first 8 or 30 seconds; the order key only
#   INSTANT        K2 with a model and a payment service that answer at once: does the save lose the race?
#   STEP_ID        ai-sdk with the Workflow SDK's step id as the key
#   LIMITS         openai-agents in a 30 s outage with other limits on the refund tool; 3 runs each
# .github/workflows/measure.yml runs one framework and point per job and puts the table together.
set -u
N=${N:-20}
JOBS=${JOBS:-2}
CONFIGS=${CONFIGS:-single langgraph temporal crewai pydantic-ai openai-agents ai-sdk}
POINTS=${POINTS:-K0 KM K1 KP K2 K3 KR OLD DUP}
mkdir -p runs
i=0
failed=$(mktemp)
# run_stack <index> <config> <arm> <point> <tag> <latency ms> [NAME=value for the worker]...
run_stack() {
  local idx=$1 config=$2 arm=$3 point=$4 tag=$5 latency=$6
  shift 6
  [ $# -gt 0 ] && export "$@"
  local pg=$((7840 + idx)) redis=$((8040 + idx)) temporal=$((8240 + idx)) services=(postgres) profile=()
  case "$config" in temporal | openai-agents) services+=(temporal); profile=(--profile temporal) ;; esac
  # The AI SDK's Postgres World notices a dead worker after about 45 s.
  local deadline=45; [ "$config" = ai-sdk ] && deadline=120
  export COMPOSE_PROJECT_NAME=$(echo "ro-$config-$arm-$tag" | tr 'A-Z' 'a-z')
  export PG_PORT=$pg REDIS_PORT=$redis TEMPORAL_PORT=$temporal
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
    case "$config/$point" in
      */DOWN*) start "$config" order "$point" "variant-$point" 250 ;;
      langgraph/INSTANT)
        start langgraph key K2 variant-instant-async 0 LANGGRAPH_DURABILITY=async
        start langgraph key K2 variant-instant-sync 0 LANGGRAPH_DURABILITY=sync
        start langgraph order K2 variant-instant-async 0 LANGGRAPH_DURABILITY=async
        ;;
      ai-sdk/INSTANT)
        start ai-sdk key K2 variant-instant 0
        start ai-sdk key K2 variant-instant-step-id 0 BENCH_CALL_ID=step
        start ai-sdk key K2 variant-instant-no-run-ahead 0 WORKFLOW_RUN_AHEAD_DEPTH=0
        start ai-sdk order K2 variant-instant 0
        ;;
      */INSTANT) start "$config" key K2 variant-instant 0 ;;
      ai-sdk/STEP_ID)
        start ai-sdk key OLD variant-step-id-old 250 BENCH_CALL_ID=step
        start ai-sdk key K2 variant-step-id-k2 250 BENCH_CALL_ID=step
        ;;
      openai-agents/LIMITS)
        start openai-agents order DOWN30 variant-DOWN30-20s-per-attempt 250 N=3 BENCH_TOOL_TIMEOUT_SEC=20
        start openai-agents order DOWN30 variant-DOWN30-three-attempts 250 N=3 BENCH_TOOL_ATTEMPTS=3
        ;;
      # A CrewAI tool never learns its tool call id, so the two guards that need it can't be built.
      crewai/*) for arm in unguarded order; do start crewai "$arm" "$point" "$point" 250; done ;;
      *) for arm in unguarded key guarded order; do start "$config" "$arm" "$point" "$point" 250; done ;;
    esac
  done
done
wait
[ -s "$failed" ] && echo "These stacks did not finish:" && cat "$failed" && exit 1
echo "all stacks done"
