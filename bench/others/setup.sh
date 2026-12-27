#!/usr/bin/env bash
# Installs one framework from its lock file. Run in bench/ after `npm install`: bash others/setup.sh crewai
set -eu
case "$1" in
  single) npm run build ;;
  langgraph | temporal) npm ci --prefix others ;;
  ai-sdk) npm ci --prefix others/ai-sdk && npm run build --prefix others/ai-sdk ;;
  *)
    # uv brings Python 3.12 along: https://docs.astral.sh/uv/getting-started/installation/
    uv venv --quiet --python 3.12 "others/$1/.venv"
    uv pip install --quiet --python "others/$1/.venv" -r "others/$1/requirements.txt"
    ;;
esac
# others/temporal/rewind.ts resets the Agents SDK's workflows too.
if [ "$1" = openai-agents ]; then npm ci --prefix others; fi
