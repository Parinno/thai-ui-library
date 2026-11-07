#!/bin/zsh
# Failure, concurrency and interruption proofs for the collector. Every proof gets its own
# output and state under $ACC, so production state is never read or written.
# Real public captures are kept to LIMIT 1-2.
#
#   run-proofs.sh <collector/collect.mjs> <acceptance dir> [proof ...]
set -u
setopt nonomatch  # an unmatched glob in wait_for stays literal instead of erroring
COLLECT=$1
ACC=$2
shift 2
PROOFS=(${@:-progression empty lock sigterm sigkill disk-start disk-mid denied watchdog})
NODE=/opt/homebrew/bin/node
REAL_QUEUE=/Users/parin/thai-ui-library/data/seed/queue.jsonl
REAL_LISTS=/Users/parin/thai-ui-library/data/blocklist.txt:/Users/parin/thai-ui-library/data/quarantine.txt
HERE=${0:A:h}

collect() { # <dir> [VAR=value ...]  runs one collector in the foreground
  local dir=$1; shift
  mkdir -p $dir
  env MODE=new CAPTURE_OUT=$dir/out CAPTURE_STATE_DIR=$dir/state QUEUE_FILE=$REAL_QUEUE BLOCKLIST=$REAL_LISTS \
    COLLECTOR_VERSION=${COLLECTOR_VERSION:-proof} "$@" $NODE $COLLECT >> $dir/stdout.log 2>> $dir/stderr.log
  echo $?
}
collect_bg() { # same, in the background; the caller reads the pid from $!
  local dir=$1; shift
  mkdir -p $dir
  env MODE=new CAPTURE_OUT=$dir/out CAPTURE_STATE_DIR=$dir/state QUEUE_FILE=$REAL_QUEUE BLOCKLIST=$REAL_LISTS \
    COLLECTOR_VERSION=${COLLECTOR_VERSION:-proof} "$@" $NODE $COLLECT >> $dir/stdout.log 2>> $dir/stderr.log &
}
summary() { # <dir>  one line per run record, oldest first
  for f in $(ls $1/state/runs/*.json 2>/dev/null | sort); do
    $NODE -e 'const r=require(process.argv[1]);const c=r.counts;console.log([r.runId,r.status,"exit="+r.exitCode,"sel="+c.selected,"cap="+c.captured,"fail="+c.failed,"denied="+c.denied,"quar="+c.quarantined,"retries="+c.retries,"skipped="+JSON.stringify(c.skipped),"reason="+(r.stopReason||"-"),"sites="+r.sites.map(s=>s.host+":"+s.outcome+"x"+s.attempts).join(",")].join(" "))' $f
  done
}
wait_for() { # <seconds> <shell test>
  local i; for i in $(seq 1 $1); do eval "$2" && return 0; sleep 1; done; return 1
}
sites_done() { $NODE -e 'try{console.log(require(process.argv[1]).sites.length)}catch{console.log(0)}' $1/out/results.json; }
report() { echo "## $1"; echo "$2"; summary $3; echo; }

for proof in $PROOFS; do
  D=$ACC/$proof
  rm -rf $D; mkdir -p $D
  case $proof in
    progression) # two launches in a row take the next hosts, never the same one twice
      e1=$(collect $D LIMIT=1); e2=$(collect $D LIMIT=1)
      report "progression: two runs, LIMIT=1 each" "exits: $e1 $e2; ledger: $(cat $D/state/captured-hosts.json | tr -d '\n ')" $D ;;
    empty) # every queued host already in the ledger
      mkdir -p $D/state; head -1 $REAL_QUEUE > $D/queue.jsonl
      $NODE -e 'const h=new URL(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).url).hostname.replace(/^www\./,"");require("fs").writeFileSync(process.argv[2],JSON.stringify({[h]:{capturedOn:"2026-01-01",kinds:{home:"x"},complete:true}}))' $D/queue.jsonl $D/state/captured-hosts.json
      e=$(collect $D QUEUE_FILE=$D/queue.jsonl)
      report "empty: queue fully captured" "exit: $e" $D ;;
    lock) # a second run while the first holds the lock
      collect_bg $D LIMIT=1; p=$!
      wait_for 60 "[ -f $D/state/capture-batch.lock ]"
      e2=$(collect $D LIMIT=1)
      wait $p; e1=$?
      report "lock: second run while first is live" "first exit: $e1; second exit: $e2; lock after: $(ls $D/state/capture-batch.lock 2>/dev/null || echo released)" $D ;;
    sigterm) # SIGTERM after the first site, then a resume run the same day
      collect_bg $D LIMIT=2; p=$!
      wait_for 400 "[ \$(sites_done $D) -ge 1 ]"
      kill -TERM $p; wait $p; e1=$?
      e2=$(collect $D LIMIT=1)
      report "sigterm: killed after site 1 of 2, then resumed" "killed exit: $e1; resume exit: $e2; results sites: $(sites_done $D)" $D ;;
    sigkill) # SIGKILL mid-site: no chance to clean up; next run must recover
      collect_bg $D LIMIT=1; p=$!
      wait_for 90 "ls $D/out/shots/*__probe.jpg >/dev/null 2>&1"
      kill -KILL $p; wait $p 2>/dev/null; e1=137
      lock_left=$(cat $D/state/capture-batch.lock 2>/dev/null || echo none)
      e2=$(collect $D LIMIT=1)
      report "sigkill: killed mid-site, next run recovers" "killed exit: $e1; lock left behind: $lock_left; recovery exit: $e2; lock after: $(ls $D/state/capture-batch.lock 2>/dev/null || echo released)" $D ;;
    disk-start) # free disk under the floor before starting
      e=$(collect $D LIMIT=1 MIN_FREE_GB=100000)
      report "disk-start: floor above free space" "exit: $e; shots dir: $(ls -d $D/out/shots 2>/dev/null || echo none)" $D ;;
    disk-mid) # free disk falls under the floor after site 1: must not report success
      free=$($NODE -e 'const s=require("fs").statfsSync(process.argv[1]);console.log((s.bavail*s.bsize/1024**3).toFixed(2))' $HOME)
      floor=$($NODE -e 'console.log((+process.argv[1]-2).toFixed(2))' $free)
      collect_bg $D LIMIT=2 MIN_FREE_GB=$floor; p=$!
      wait_for 400 "[ \$(sites_done $D) -ge 1 ]"
      dd if=/dev/zero of=$D/ballast.bin bs=1m count=4096 2>/dev/null
      wait $p; e=$?
      rm -f $D/ballast.bin
      report "disk-mid: ${free} GB free, floor ${floor} GB, 4 GiB ballast written after site 1" "exit: $e" $D ;;
    denied) # 403, 503 (transient, retried) and a challenge page, on loopback
      P1=47101 P2=47102 P3=47103
      PORT_DENY=$P1 PORT_FLAKY=$P2 PORT_CHALLENGE=$P3 $NODE $HERE/fake-sites.mjs > $D/fake-sites.log 2>&1 &
      fs=$!; sleep 1
      printf '%s\n' "http://127.0.0.1:$P1/" "http://localhost:$P2/" "http://[::1]:$P3/" > $D/queue.jsonl
      e1=$(collect $D QUEUE_FILE=$D/queue.jsonl BLOCKLIST=/dev/null)
      e2=$(collect $D QUEUE_FILE=$D/queue.jsonl BLOCKLIST=/dev/null)
      kill $fs
      report "denied: 403 / 503 / challenge, then a second run the same day" "exits: $e1 $e2; requests per site: $(grep -o '"name":"[a-z]*"' $D/fake-sites.log | sort | uniq -c | tr -s ' ' | tr '\n' ';'); quarantine: $(grep -v '^#' $D/state/quarantine.txt | tr '\n' ';'); hard-fails: $(cat $D/state/hard-fails.json | tr -d '\n ')" $D ;;
    watchdog) # whole-run limit hit mid-run
      e=$(collect $D LIMIT=2 WATCHDOG_MIN=1.5)
      report "watchdog: 1.5 min limit on a 2-site run" "exit: $e" $D ;;
  esac
done
