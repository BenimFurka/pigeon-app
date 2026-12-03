#!/usr/bin/env bash

# sync vendor/pigeon-shared with github.com/BenimFurka/pigeon-shared

set -euo pipefail

cd "$(dirname "$0")/../vendor/pigeon-shared"

git fetch origin

if [[ "${1:-}" == "--reset" ]]; then
	git reset --hard origin/main
	echo "ok"
	exit 0
fi

if [[ -n "$(git status --porcelain)" ]]; then
	echo "Warn: local changes" >&2
fi

git pull --ff-only origin main
