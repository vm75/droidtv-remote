#!/usr/bin/env bash
# Run as your normal user. Only package installation uses sudo.
set +x
set -euo pipefail

repo=vm75/droidtv-remote
alias_name=droidtv-companion
key_dir="$HOME/.droidtv-signing"
keystore="$key_dir/companion-release.p12"
install_deps=true
upload=false

usage() {
    cat <<'EOF'
Usage: companion/setup-signing.sh [--skip-install] [--upload-secrets]

Install signing dependencies on Arch Linux or Debian, then create or
reuse ~/.droidtv-signing/companion-release.p12.

  --skip-install     Use already-installed keytool and gh.
  --upload-secrets   Also configure the repository's Actions signing secrets.
  -h, --help         Show this help.

Run as your normal user, not root. Never generate a replacement key
for an existing signed release. Restore your original key from backup.
EOF
}

die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

while (($#)); do
    case "$1" in
        --skip-install) install_deps=false ;;
        --upload-secrets) upload=true ;;
        -h|--help) usage; exit 0 ;;
        *) usage >&2; die "Unknown option: $1" ;;
    esac
    shift
done

(( EUID != 0 )) || die "Run as your normal user, not with sudo."
[[ -t 0 ]] || die "Run interactively in a terminal."

if "$install_deps"; then
    command -v sudo >/dev/null || die "Install sudo or dependencies manually and use --skip-install."
    [[ -r /etc/os-release ]] || die "Cannot detect Linux distribution."
    # shellcheck source=/dev/null
    . /etc/os-release
    case " $ID ${ID_LIKE:-} " in
        *" arch "*)
            # Avoid pacman -Sy (partial upgrade). The host should be up to date.
            sudo pacman -S --needed jdk17-openjdk github-cli coreutils ca-certificates
            ;;
        *" debian "*)
            sudo apt-get update
            # Debian 12 defaults to JDK 17; Debian 13 defaults to JDK 21.
            sudo apt-get install default-jdk-headless gh coreutils ca-certificates
            ;;
        *) die "Unsupported distribution: $ID. Install dependencies manually and use --skip-install." ;;
    esac
fi
command -v keytool >/dev/null || die "keytool not found; install a JDK."
command -v gh >/dev/null || die "gh not found; install GitHub CLI."

# Check existing secrets before generating a key when uploading.
if "$upload"; then
    if ! gh auth status --hostname github.com >/dev/null 2>&1; then
        gh auth login --hostname github.com
    fi
    secrets=$(gh secret list --repo "$repo") || die "Cannot list repository secrets."
    if grep -Eq '^COMPANION_KEYSTORE_(BASE64|PASSWORD)[[:space:]]' <<< "$secrets"; then
        [[ -f "$keystore" ]] || die "Signing secrets already exist. Restore the original keystore from backup; do not create a new key."
        printf '%s\n' "Signing secrets already exist. Only continue if this is the original signing key."
        read -r -p "Refresh both secrets using this key? [y/N] " answer
        [[ "$answer" == [yY] || "$answer" == [yY][eE][sS] ]] || die "No secrets changed."
    fi
fi

umask 077
[[ ! -L "$key_dir" && ! -L "$keystore" ]] || die "Signing paths must not be symlinks."
mkdir -p -- "$key_dir"
chmod 700 -- "$key_dir"

if [[ -e "$keystore" ]]; then
    [[ -f "$keystore" ]] || die "Keystore path is not a regular file."
    printf 'Reusing %s\n' "$keystore"
else
    printf '%s\n' "If you already published a signed APK, stop and restore its original key instead."
    read -r -p "Create a new permanent signing key? [y/N] " answer
    [[ "$answer" == [yY] || "$answer" == [yY][eE][sS] ]] || die "No key created."
    tmp_dir=$(mktemp -d "$key_dir/.create.XXXXXXXX")
    trap 'rm -rf -- "$tmp_dir"' EXIT
    keytool -genkeypair \
        -keystore "$tmp_dir/companion-release.p12" \
        -storetype PKCS12 \
        -alias "$alias_name" \
        -keyalg RSA -keysize 3072 -validity 10000
    # A hard link publishes atomically and refuses to replace an existing key.
    ln -- "$tmp_dir/companion-release.p12" "$keystore"
    rm -rf -- "$tmp_dir"
    trap - EXIT
fi
chmod 600 -- "$keystore"

read -r -s -p "Enter keystore password to verify the signing key: " password
printf '\n'
[[ -n "$password" ]] || die "Password cannot be empty."
certificate=$(DROIDTV_STOREPASS="$password" keytool -J-Duser.language=en -J-Duser.country=US \
    -list -v -storetype PKCS12 -keystore "$keystore" \
    -alias "$alias_name" -storepass:env DROIDTV_STOREPASS) || die "Cannot open signing key."
[[ "$certificate" == *PrivateKeyEntry* ]] || die "Alias does not contain a private key."
printf '%s\n' "$certificate"

if "$upload"; then
    # Values go directly to gh over stdin, never as command arguments or logs.
    base64 < "$keystore" | tr -d '\n' | gh secret set COMPANION_KEYSTORE_BASE64 --repo "$repo"
    printf '%s' "$password" | gh secret set COMPANION_KEYSTORE_PASSWORD --repo "$repo"
    printf '\nSigning secrets configured. Re-run the latest dev workflow to publish the APK.\n'
else
    printf '\nTo configure GitHub Actions secrets later, run:\n  %s --skip-install --upload-secrets\n' "$0"
fi
unset password
printf '\nKeep an encrypted backup of %s and store its password separately.\n' "$keystore"
