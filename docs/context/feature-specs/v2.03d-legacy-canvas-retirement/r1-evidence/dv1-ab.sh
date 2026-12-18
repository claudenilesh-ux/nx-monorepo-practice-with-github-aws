#!/bin/zsh
# A/B for DV-1: check-ops.spec.ts with dev's catalog.ts (A) vs R1's (B). Each round runs A then B;
# load averages are sampled once, before each pair, so equal load within a pair is not shown.
# catalog.ts is the only canvas-core file R1 changes. The file is restored from HEAD on exit.
set -u
W=$(git rev-parse --show-toplevel); F=libs/canvas-core/src/lib/catalog.ts
cd $W; trap 'git checkout HEAD -- $F' EXIT
run(){ (cd libs/canvas-core && TS_NODE_COMPILER_OPTIONS='{"moduleResolution":"node10","module":"commonjs","customConditions":null}' \
  node --experimental-vm-modules ../../node_modules/jest/bin/jest.js src/lib/check-ops.spec.ts --verbose 2>&1) | sed 's/\x1b\[[0-9;]*m//g' | grep -E "C3.2a P2 |Tests:|✕" | sed "s/^/$1 /"; }
for i in 1 2 3; do
  echo "# round $i $(uptime | sed 's/.*load averages: //')"
  git show origin/dev:$F > $F; run "A-dev r$i"
  git checkout HEAD -- $F;     run "B-r1  r$i"
done
git diff --quiet -- $F && echo "catalog.ts restored to HEAD"
