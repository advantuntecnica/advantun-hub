#!/usr/bin/env bash
set -euo pipefail

BUMP_MINOR=false
BUMP_PATCH=false
SKIP_BUILD=false
NOTES=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bump-minor) BUMP_MINOR=true; shift ;;
    --bump-patch) BUMP_PATCH=true; shift ;;
    --skip-build) SKIP_BUILD=true; shift ;;
    --notes) NOTES="${2:-}"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

PKG_PATH="$ROOT_DIR/package.json"
LOCAL_UPDATER_CFG="$ROOT_DIR/.github-updater.local.json"
BUNDLED_UPDATER_CFG="$ROOT_DIR/assets/updater-config.json"

if [[ ! -f "$PKG_PATH" ]]; then
  echo "package.json not found at $PKG_PATH" >&2
  exit 1
fi

if [[ -f "$LOCAL_UPDATER_CFG" ]]; then
  cp -f "$LOCAL_UPDATER_CFG" "$BUNDLED_UPDATER_CFG"
else
  echo "Advertencia: falta $LOCAL_UPDATER_CFG (el auto-updater privado de GitHub requiere assets/updater-config.json)." >&2
fi

CURRENT_VERSION="$(node -p "require('./package.json').version")"
IFS='.' read -r V_MAJOR V_MINOR V_PATCH <<< "$CURRENT_VERSION"
V_MINOR="${V_MINOR:-0}"
V_PATCH="${V_PATCH:-0}"

if [[ "$BUMP_MINOR" == "true" ]]; then
  V_MINOR=$((V_MINOR + 1))
  V_PATCH=0
elif [[ "$BUMP_PATCH" == "true" ]]; then
  V_PATCH=$((V_PATCH + 1))
fi

NEW_VERSION="${V_MAJOR}.${V_MINOR}.${V_PATCH}"
if [[ "$NEW_VERSION" != "$CURRENT_VERSION" ]]; then
  node -e '
    const fs = require("fs");
    const p = process.argv[1];
    const v = process.argv[2];
    const raw = fs.readFileSync(p, "utf8");
    const updated = raw.replace(/("version"\s*:\s*")([^"]+)(")/, `$1${v}$3`);
    fs.writeFileSync(p, updated, "utf8");
  ' "$PKG_PATH" "$NEW_VERSION"
  echo "Version actualizada en package.json: $CURRENT_VERSION -> $NEW_VERSION"
fi

if [[ "$SKIP_BUILD" != "true" ]]; then
  echo "Preparando herramientas embebidas para Linux (The Dude 7.14.3, WinBox 3/4, PuTTY)..."
  node scripts/prepare-bundled-tools.mjs --platform linux
  echo "Compilando y empaquetando Advantun Hub v$NEW_VERSION para Linux (.deb + .AppImage)..."
  npm run build
  npx electron-builder --linux --config.electronDist="node_modules/electron/dist"
fi

DEB_PATH="$(find "$ROOT_DIR/release" -maxdepth 1 -type f -name "*${NEW_VERSION}*.deb" | head -n 1 || true)"
APPIMAGE_PATH="$(find "$ROOT_DIR/release" -maxdepth 1 -type f -name "*${NEW_VERSION}*.AppImage" | head -n 1 || true)"

if [[ -z "$DEB_PATH" && -z "$APPIMAGE_PATH" ]]; then
  echo "No se encontraron instaladores Linux (.deb / .AppImage) en $ROOT_DIR/release para v$NEW_VERSION" >&2
  exit 1
fi

SHORT_VER="$NEW_VERSION"
if [[ "$V_PATCH" == "0" ]]; then
  SHORT_VER="${V_MAJOR}.${V_MINOR}"
fi
TAG="v${NEW_VERSION}"
RELEASE_NOTES="${NOTES:-Advantun Hub v${SHORT_VER}.}"

# Preserve existing latest.json fields (such as Windows MSI sha256) if this tag already has a GitHub Release
MANIFEST_DIR="/tmp/advantun-manifest-${NEW_VERSION}-$$"
mkdir -p "$MANIFEST_DIR"
MANIFEST_PATH="$MANIFEST_DIR/latest.json"
EXISTING_MANIFEST="$MANIFEST_DIR/existing-latest.json"

RELEASE_EXISTS=false
if gh release view "$TAG" >/dev/null 2>&1; then
  RELEASE_EXISTS=true
  gh release download "$TAG" -p "latest.json" -O "$EXISTING_MANIFEST" >/dev/null 2>&1 || true
fi

node -e '
  const fs = require("fs");
  const path = require("path");
  const crypto = require("crypto");

  const [outPath, existingPath, version, shortVersion, notes, debPath, appImagePath] = process.argv.slice(1);
  let base = {};
  if (existingPath && fs.existsSync(existingPath)) {
    try { base = JSON.parse(fs.readFileSync(existingPath, "utf8")); } catch {}
  }

  const statHash = (p) => {
    if (!p || !fs.existsSync(p)) return undefined;
    const hash = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
    return {
      fileName: path.basename(p),
      sizeBytes: fs.statSync(p).size,
      sha256: hash,
    };
  };

  const linuxDeb = statHash(debPath);
  const linuxAppImage = statHash(appImagePath);
  const platforms = { ...(base.platforms || {}) };
  if (linuxDeb) platforms.linuxDeb = linuxDeb;
  if (linuxAppImage) platforms.linuxAppImage = linuxAppImage;

  const primary = base.fileName ? { fileName: base.fileName, sizeBytes: base.sizeBytes, sha256: base.sha256 } : (linuxDeb || linuxAppImage || {});
  const manifest = {
    version,
    shortVersion,
    ...primary,
    notes: notes || base.notes,
    publishedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    platforms,
  };
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
' "$MANIFEST_PATH" "$EXISTING_MANIFEST" "$NEW_VERSION" "$SHORT_VER" "$RELEASE_NOTES" "$DEB_PATH" "$APPIMAGE_PATH"

UPLOAD_ARGS=()
[[ -n "$DEB_PATH" ]] && UPLOAD_ARGS+=("$DEB_PATH")
[[ -n "$APPIMAGE_PATH" ]] && UPLOAD_ARGS+=("$APPIMAGE_PATH")
UPLOAD_ARGS+=("$MANIFEST_PATH")

echo "Publicando artefactos Linux en GitHub Release $TAG..."
if [[ "$RELEASE_EXISTS" == "true" ]]; then
  gh release upload "$TAG" "${UPLOAD_ARGS[@]}" --clobber
else
  gh release create "$TAG" "${UPLOAD_ARGS[@]}" --title "Advantun Hub $TAG" --notes "$RELEASE_NOTES" --latest
fi

rm -rf "$MANIFEST_DIR"

RELEASE_URL="$(gh release view "$TAG" --json url --jq .url)"
echo ""
echo "Instaladores Linux publicados en GitHub Release!"
echo "  Version  : $TAG"
[[ -n "$DEB_PATH" ]] && echo "  DEB      : $DEB_PATH"
[[ -n "$APPIMAGE_PATH" ]] && echo "  AppImage : $APPIMAGE_PATH"
echo "  Release  : $RELEASE_URL"
