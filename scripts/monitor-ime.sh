#!/usr/bin/env bash
# Read-only ground truth for IME protocol experiments. Run on the ADB host.
set -euo pipefail

once=false
if [[ ${1:-} == --once ]]; then
    once=true
    shift
fi
if [[ $# -gt 1 || ${1:-} == -* ]]; then
    echo "Usage: $0 [--once] [adb-serial]" >&2
    exit 2
fi
adb_cmd=(adb)
if [[ $# -eq 1 ]]; then
    adb_cmd+=(-s "$1")
fi
command -v adb >/dev/null || { echo "adb is required" >&2; exit 1; }
command -v timeout >/dev/null || { echo "GNU timeout is required" >&2; exit 1; }

while true; do
    if snapshot=$(timeout 5s "${adb_cmd[@]}" shell dumpsys input_method 2>/dev/null); then
        state=$(printf '%s\n' "$snapshot" | awk '
            /^[[:space:]]*mCurMethodId=/ {
                method = $1
                sub(/^mCurMethodId=/, "", method)
                methods++
            }
            /^[[:space:]]*mInputShown=/ {
                shown = $1
                sub(/^mInputShown=/, "", shown)
                shows++
            }
            END {
                if (methods != 1 || shows != 1 || (shown != "true" && shown != "false") || method == "" || method == "null")
                    print "unknown reason=missing_or_ambiguous_state"
                else if (method != "com.google.android.tv.remote.service/.ImeBridgeService" && method != "com.google.android.tv.remote.service/com.google.android.tv.remote.service.ImeBridgeService")
                    print "hidden reason=other_ime"
                else if (shown == "true")
                    print "visible"
                else
                    print "hidden"
            }')
    else
        state="unknown reason=adb_failed"
    fi
    printf 'IME_OVERLAY utc=%s state=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)" "$state"
    if $once; then
        break
    fi
    sleep 1
done
