#!/bin/zsh
# Pin a commit into its own release directory and render the launchd plists for the collector and the weekly seed refresh.
# Does not install or load anything: see collector/README.md for that.
#
#   collector/deploy.sh <commit>
#
# Writes:
#   ~/thai-ui-library-collector/releases/<sha12>/          collector, seed refresh scripts and their dependencies at that commit, read-only
#   ~/thai-ui-library-collector/launchd/<label>.plist               MODE=new, daily 06:00 local (Asia/Bangkok)
#   ~/thai-ui-library-collector/launchd/<label>-backfill.plist      MODE=backfill, daily 07:00; waits up to 4 h for the 06:00 run
#   ~/thai-ui-library-collector/launchd/<label>-acceptance.plist    MODE=new, LIMIT=1 every 4 min, separate state
#   ~/thai-ui-library-collector/launchd/com.parin.thai-ui-library.seed-refresh.plist  weekly Monday 10:00 local (Asia/Bangkok)
set -eu
COMMIT=${1:?usage: deploy.sh <commit>}
REPO=${0:A:h:h}
HOME_DIR=/Users/parin
COLLECTOR_HOME=$HOME_DIR/thai-ui-library-collector
LABEL=com.parin.thai-ui-library.collector
NODE=/opt/homebrew/bin/node
MAIN_CHECKOUT=$HOME_DIR/thai-ui-library
DATA=$HOME_DIR/thai-ui-library-data
REFRESH_LABEL=com.parin.thai-ui-library.seed-refresh

SHA=$(git -C $REPO rev-parse --verify "$COMMIT^{commit}")
SHORT=${SHA[1,12]}
RELEASE=$COLLECTOR_HOME/releases/$SHORT
mkdir -p $COLLECTOR_HOME/releases $COLLECTOR_HOME/launchd $COLLECTOR_HOME/logs $COLLECTOR_HOME/acceptance

if [ -d $RELEASE ]; then
  echo "release exists: $RELEASE ($(cat $RELEASE/VERSION))"
else
  tmp=$COLLECTOR_HOME/releases/.$SHORT.tmp
  rm -rf $tmp; mkdir -p $tmp
  git -C $REPO archive $SHA collector db scripts src data/site-editions.tsv package.json package-lock.json | tar -x -C $tmp
  (cd $tmp && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent)
  echo $SHA > $tmp/VERSION
  chmod -R a-w $tmp
  mv $tmp $RELEASE
  echo "release written: $RELEASE"
fi

render() { # <label> <program-specific env xml> <schedule xml> <log prefix>
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$1</string>

    <key>ProgramArguments</key>
    <array>
        <string>$NODE</string>
        <string>$RELEASE/collector/collect.mjs</string>
    </array>

    <key>WorkingDirectory</key>
    <string>$RELEASE</string>

$3

    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key><string>$HOME_DIR</string>
        <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin</string>
        <key>TZ</key><string>Asia/Bangkok</string>
        <key>LANG</key><string>en_US.UTF-8</string>
        <key>COLLECTOR_VERSION</key><string>$SHA</string>
        <key>QUEUE_FILE</key><string>$DATA/seed/queue.jsonl</string>
        <key>BLOCKLIST</key><string>$MAIN_CHECKOUT/data/blocklist.txt:$MAIN_CHECKOUT/data/quarantine.txt</string>
        <key>PLAYWRIGHT_DIR</key><string>$DATA/tooling</string>
        <key>PLAYWRIGHT_BROWSERS_PATH</key><string>$HOME_DIR/Library/Caches/ms-playwright</string>
        <key>MIN_FREE_GB</key><string>20</string>
$2
    </dict>

    <key>StandardOutPath</key>
    <string>$COLLECTOR_HOME/logs/$4.out.log</string>
    <key>StandardErrorPath</key>
    <string>$COLLECTOR_HOME/logs/$4.err.log</string>

    <key>ProcessType</key>
    <string>Standard</string>
    <key>ExitTimeOut</key>
    <integer>30</integer>
</dict>
</plist>
EOF
}

render $LABEL "\
        <key>MODE</key><string>new</string>
        <key>CAPTURE_STATE_DIR</key><string>$DATA/state</string>
        <key>QUARANTINE</key><string>$DATA/state/quarantine.txt</string>
        <key>LIMIT</key><string>15</string>
        <key>WATCHDOG_MIN</key><string>270</string>" "\
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key><integer>6</integer>
        <key>Minute</key><integer>0</integer>
    </dict>" collector > $COLLECTOR_HOME/launchd/$LABEL.plist

# Same release, state and capture folder as the new-sites job (a run only ever takes the lock when the other has finished).
render $LABEL-backfill "\
        <key>MODE</key><string>backfill</string>
        <key>CAPTURE_STATE_DIR</key><string>$DATA/state</string>
        <key>QUARANTINE</key><string>$DATA/state/quarantine.txt</string>
        <key>LIMIT</key><string>15</string>
        <key>LOCK_WAIT_MIN</key><string>240</string>
        <key>WATCHDOG_MIN</key><string>270</string>" "\
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key><integer>7</integer>
        <key>Minute</key><integer>0</integer>
    </dict>" collector-backfill > $COLLECTOR_HOME/launchd/$LABEL-backfill.plist

ACC=$COLLECTOR_HOME/acceptance/launchd-$SHORT
render $LABEL-acceptance "\
        <key>MODE</key><string>new</string>
        <key>CAPTURE_OUT</key><string>$ACC/out</string>
        <key>CAPTURE_STATE_DIR</key><string>$ACC/state</string>
        <key>QUARANTINE</key><string>$ACC/state/quarantine.txt</string>
        <key>LIMIT</key><string>1</string>
        <key>WATCHDOG_MIN</key><string>10</string>" "\
    <key>RunAtLoad</key>
    <true/>
    <key>StartInterval</key>
    <integer>240</integer>" acceptance-$SHORT > $COLLECTOR_HOME/launchd/$LABEL-acceptance.plist

cat > $COLLECTOR_HOME/launchd/$REFRESH_LABEL.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$REFRESH_LABEL</string>

    <key>ProgramArguments</key>
    <array>
        <string>$NODE</string>
        <string>$RELEASE/scripts/refresh-seed-queue.mjs</string>
        <string>--queue</string>
        <string>$DATA/seed/queue.jsonl</string>
        <string>--blocklist</string>
        <string>$MAIN_CHECKOUT/data/blocklist.txt</string>
        <string>--seeds</string>
        <string>$MAIN_CHECKOUT/data/seed/clusters.jsonl</string>
        <string>--overrides</string>
        <string>$MAIN_CHECKOUT/data/seed/category-overrides.txt</string>
        <string>--crux-dir</string>
        <string>$DATA/seed/crux</string>
    </array>

    <key>WorkingDirectory</key>
    <string>$RELEASE</string>

    <key>StartCalendarInterval</key>
    <dict>
        <key>Weekday</key><integer>1</integer>
        <key>Hour</key><integer>10</integer>
        <key>Minute</key><integer>0</integer>
    </dict>

    <key>EnvironmentVariables</key>
    <dict>
        <key>HOME</key><string>$HOME_DIR</string>
        <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin</string>
        <key>TZ</key><string>Asia/Bangkok</string>
        <key>LANG</key><string>en_US.UTF-8</string>
    </dict>

    <key>StandardOutPath</key>
    <string>$COLLECTOR_HOME/logs/seed-refresh.out.log</string>
    <key>StandardErrorPath</key>
    <string>$COLLECTOR_HOME/logs/seed-refresh.err.log</string>

    <key>ProcessType</key>
    <string>Standard</string>
    <key>ExitTimeOut</key>
    <integer>30</integer>
</dict>
</plist>
EOF

plutil -lint $COLLECTOR_HOME/launchd/$LABEL.plist $COLLECTOR_HOME/launchd/$LABEL-backfill.plist $COLLECTOR_HOME/launchd/$LABEL-acceptance.plist $COLLECTOR_HOME/launchd/$REFRESH_LABEL.plist
echo "pinned $SHA"
