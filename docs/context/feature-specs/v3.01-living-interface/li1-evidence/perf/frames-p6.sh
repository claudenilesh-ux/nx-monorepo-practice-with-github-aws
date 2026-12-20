#!/bin/zsh
# Pass 6: interleaved base (dev cab022d) / LI-1 runs of perf-frames.mjs on both 05 §1 web configurations.
# Quiet-host gate: before each run wait (max 20 min) for 1-min load <= 12 (one per core); if not reached, stop and record.
REPO=${REPO:-$(git rev-parse --show-toplevel)}   # the LI-1 checkout; base = dev cab022d detached at $W/base
source $HOME/.archloom/li1-work/node22.sh
W=$HOME/.archloom/li1-work
EV=$REPO/docs/context/feature-specs/v3.01-living-interface/li1-evidence/perf
OUT=$EV/web-frames-p6.result.txt
typeset -A DIR; DIR[base]=$W/base/apps/next-app; DIR[li1]=$REPO/apps/next-app
mkdir -p $W/traces-p6
quiet() { for t in {1..120}; do l=$(sysctl -n vm.loadavg | awk '{print $2}'); (( l <= 12 )) && return 0; sleep 10; done; return 1; }
for cfg in desktop mobile4x; do for i in 1 2 3; do for b in base li1; do
  if ! quiet; then echo "{\"build\":\"$b\",\"config\":\"$cfg\",\"error\":\"host not quiet within 20 min: $(sysctl -n vm.loadavg)\"}" >> $OUT; echo STOPPED; exit 1; fi
  $W/serve.sh ${DIR[$b]} > $W/next-$b.log 2>&1 & SP=$!
  for t in {1..90}; do curl -s -o /dev/null http://localhost:3000/sign-in && break; sleep 1; done
  sleep 5
  TP=-; [ $i = 1 ] && TP=$W/traces-p6/$b-$cfg
  (cd $W && node $EV/perf-frames.mjs $b $cfg $TP 9701) >> $OUT 2>> $W/frames.err
  kill $SP; sleep 1; pkill -P $SP 2>/dev/null; lsof -nP -iTCP:3000 -sTCP:LISTEN -t | xargs -r ps -o pid=,command= -p | grep "$W\|worktrees/li1" | awk '{print $1}' | xargs -r kill
  sleep 3
done; done; done
echo DONE
