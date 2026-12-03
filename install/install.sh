#!/bin/sh
# BayLeaf in Chrome: install and auto-update for macOS and Linux.
#
#   Install:    curl -fsSL https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.sh | sh
#   Uninstall:  curl -fsSL https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.sh | sh -s -- --uninstall
#
# It downloads the latest release from GitHub, checks its SHA-256, and puts the extension in
# ~/.bayleaf-in-chrome/extension. A daily crontab entry (your user only) runs this script again
# and swaps in new releases; the open side panel then reloads itself. Chrome only auto-updates
# Web Store extensions, which is why this script exists.
set -eu

REPO="OswaldSnook/bayleaf-in-chrome"
ROOT="$HOME/.bayleaf-in-chrome"
EXT="$ROOT/extension"
LOG="$ROOT/update.log"
MARK="# bayleaf-in-chrome updater"
MODE="install"
for arg in "$@"; do
  case "$arg" in
    --update) MODE="update" ;;
    --uninstall) MODE="uninstall" ;;
    --no-auto-update) NOAUTO=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done
NOAUTO="${NOAUTO:-0}"

say() { [ "$MODE" = "update" ] || echo "$@"; }
fail() {
  if [ "$MODE" = "update" ]; then mkdir -p "$ROOT"; echo "$(date -u '+%Y-%m-%d %H:%M:%SZ') update failed: $*" >> "$LOG"; exit 0; fi
  echo "Error: $*" >&2; exit 1
}
need() { command -v "$1" >/dev/null 2>&1 || fail "needs '$1' (please install it)"; }

remove_cron() {
  if command -v crontab >/dev/null 2>&1; then
    (crontab -l 2>/dev/null | grep -v "$MARK") | crontab - 2>/dev/null || true
  fi
}

if [ "$MODE" = "uninstall" ]; then
  remove_cron
  rm -rf "$ROOT"
  echo "Removed the updater and the files. In Chrome, open chrome://extensions and remove BayLeaf in Chrome."
  exit 0
fi

need curl; need unzip
if command -v sha256sum >/dev/null 2>&1; then SHA="sha256sum"; elif command -v shasum >/dev/null 2>&1; then SHA="shasum -a 256"; else fail "needs sha256sum or shasum"; fi

json=$(curl -fsSL -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$REPO/releases/latest") || fail "could not reach GitHub"
tag=$(printf '%s' "$json" | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1)
echo "$tag" | grep -Eq '^v?[0-9]+(\.[0-9]+){1,3}$' || fail "unexpected release tag '$tag'"
version=${tag#v}
zipname="bayleaf-in-chrome-$tag.zip"
base="https://github.com/$REPO/releases/download/$tag"

installed=""
if [ -f "$EXT/manifest.json" ]; then
  installed=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$EXT/manifest.json" | head -n 1)
fi

if [ "$installed" = "$version" ]; then
  say "BayLeaf in Chrome $version is already installed in $EXT"
else
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  say "Downloading BayLeaf in Chrome $version..."
  curl -fsSL -o "$tmp/$zipname" "$base/$zipname" || fail "could not download $zipname"
  curl -fsSL -o "$tmp/SHA256SUMS.txt" "$base/SHA256SUMS.txt" || fail "could not download SHA256SUMS.txt"
  expected=$(grep " \*\{0,1\}$zipname\$" "$tmp/SHA256SUMS.txt" | awk '{print $1}' | head -n 1)
  [ -n "$expected" ] || fail "SHA256SUMS.txt has no line for $zipname"
  actual=$(cd "$tmp" && $SHA "$zipname" | awk '{print $1}')
  [ "$expected" = "$actual" ] || fail "checksum mismatch for $zipname; nothing was changed"
  mkdir -p "$tmp/stage"
  unzip -q "$tmp/$zipname" -d "$tmp/stage"
  [ -f "$tmp/stage/manifest.json" ] || fail "the release zip has no manifest.json at its root"
  grep -q "\"version\": *\"$version\"" "$tmp/stage/manifest.json" || fail "the zip's manifest version does not match $tag"
  # Replace the contents of the same folder Chrome already loads, so the extension keeps its identity.
  mkdir -p "$EXT"
  find "$EXT" -mindepth 1 -delete
  cp -R "$tmp/stage/." "$EXT/"
  if [ -n "$installed" ]; then say "Updated BayLeaf in Chrome $installed -> $version."; else say "Installed BayLeaf in Chrome $version."; fi
  mkdir -p "$ROOT"; echo "$(date -u '+%Y-%m-%d %H:%M:%SZ') installed $version (was ${installed:-none})" >> "$LOG"
fi

# Keep a copy of this script for the daily update, from the same release.
curl -fsSL -o "$ROOT/update.sh.new" "$base/install.sh" && mv "$ROOT/update.sh.new" "$ROOT/update.sh" && chmod +x "$ROOT/update.sh" || true

if [ "$MODE" = "install" ] && [ "$NOAUTO" = "0" ] && [ -f "$ROOT/update.sh" ]; then
  if command -v crontab >/dev/null 2>&1; then
    minute=$(awk 'BEGIN { srand(); print int(rand() * 60) }')
    (crontab -l 2>/dev/null | grep -v "$MARK"; echo "$minute 12 * * * /bin/sh \"$ROOT/update.sh\" --update $MARK") | crontab -
    say "Auto-update is on: a daily crontab entry checks GitHub for new releases."
  else
    say "No crontab here, so auto-update is off. Run this installer again to update."
  fi
fi

if [ "$MODE" = "install" ] && [ -z "$installed" ]; then
  echo ""
  echo "One last step, in Chrome (only needed once):"
  echo "  1. Open chrome://extensions and turn on Developer mode (top right)."
  echo "  2. Click \"Load unpacked\" and choose this folder:"
  echo "     $EXT"
  echo "  3. Pin BayLeaf, then open it with Alt+B."
fi
