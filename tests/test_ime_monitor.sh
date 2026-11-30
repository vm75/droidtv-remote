#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
cat > "$temp/adb" <<'EOF'
#!/usr/bin/env bash
set -eu
[[ "$*" == "-s test-tv shell dumpsys input_method" ]]
case "$TEST_MODE" in
    visible) printf '  mCurMethodId=com.google.android.tv.remote.service/.ImeBridgeService\n  mInputShown=true\n' ;;
    hidden) printf '  mCurMethodId=com.google.android.tv.remote.service/.ImeBridgeService\n  mInputShown=false\n' ;;
    other) printf '  mCurMethodId=other/.Keyboard\n  mInputShown=true\n' ;;
    missing) printf '  mInputShown=true\n' ;;
    ambiguous) printf '  mCurMethodId=com.google.android.tv.remote.service/.ImeBridgeService\n  mInputShown=true\n  mInputShown=false\n' ;;
    failed) exit 1 ;;
esac
printf 'private-input\n'
EOF
chmod +x "$temp/adb"
export PATH="$temp:$PATH"
for mode in visible hidden other missing ambiguous failed; do
    case "$mode" in
        other) expected="hidden reason=other_ime" ;;
        missing|ambiguous) expected="unknown reason=missing_or_ambiguous_state" ;;
        failed) expected="unknown reason=adb_failed" ;;
        *) expected="$mode" ;;
    esac
    output=$(TEST_MODE="$mode" bash "$root/scripts/monitor-ime.sh" --once test-tv)
    [[ "$output" == *"state=$expected" ]]
    [[ "$output" != *private-input* ]]
done
echo "IME monitor tests passed"
