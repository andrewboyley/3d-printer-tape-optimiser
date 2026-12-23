#!/bin/sh
# Builds and starts the container with compose, then runs the browser tests against it.
set -eu
export TAPE_PORT="${TAPE_PORT:-4180}"
compose() { docker compose -p tape-planner-e2e "$@"; }
trap 'compose down' EXIT
compose up --build --detach --wait
BASE_URL="http://127.0.0.1:$TAPE_PORT" pnpm exec playwright test "$@"
