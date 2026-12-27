#!/usr/bin/env bash
# Installs one framework from its lock file. Run in bench/: bash others/setup.sh crewai
set -eu
case "$1" in
  single) ;;
  langgraph | temporal) npm ci --prefix others ;;
  ai-sdk) npm ci --prefix others/ai-sdk && npm run build --prefix others/ai-sdk ;;
  *)
    python3 -m venv "others/$1/.venv"
    "others/$1/.venv/bin/pip" install --quiet -r "others/$1/requirements.txt"
    ;;
esac
# others/temporal/rewind.ts resets the Agents SDK's workflows too.
if [ "$1" = openai-agents ]; then npm ci --prefix others; fi
