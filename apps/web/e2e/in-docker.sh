#!/bin/bash
# Runs the e2e tests on Linux, where Playwright's WebKit can open the
# database (docs/architecture.md#testing). For Windows, from the repo root,
# in PowerShell or Bash, with playwright test arguments at the end if any:
#
#   docker run --rm --ipc=host -v "${PWD}:/src:ro" mcr.microsoft.com/playwright:v1.65.0-noble bash /src/apps/web/e2e/in-docker.sh
#
# The image's tag is the installed Playwright version; the image has that
# version's browsers and their libraries. The working tree is copied, because
# its node_modules hold Windows binaries.
set -euo pipefail

npm install --global --silent n "pnpm@$(node -p "require('/src/package.json').packageManager.split('@')[1]")"
n 26 > /dev/null
hash -r

mkdir /repo
tar --create --directory /src \
  --exclude=node_modules --exclude=dist --exclude=.git --exclude=./apps/android \
  --exclude=storybook-static --exclude=test-results --exclude=live-bundle \
  --exclude=data --exclude='*.fitnotes' --exclude='.env*' . |
  tar --extract --directory /repo
cd /repo
pnpm install --frozen-lockfile
pnpm build
CI=1 pnpm e2e "$@"
