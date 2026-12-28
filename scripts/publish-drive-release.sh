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
CFG_PATH="$ROOT_DIR/.drive-release.json"

if [[ ! -f "$PKG_PATH" ]]; then
  echo "package.json not found at $PKG_PATH" >&2
  exit 1
fi
if [[ ! -f "$CFG_PATH" ]]; then
  echo ".drive-release.json not found at $CFG_PATH" >&2
  exit 1
fi

PARENT_FOLDER_ID="$(node -p "require('./.drive-release.json').parentFolderId")"
MANIFEST_FILE_ID="$(node -p "require('./.drive-release.json').manifestFileId")"
FOLDER_PREFIX="$(node -p "require('./.drive-release.json').folderPrefix")"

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
  echo "Compilando host nativo X11 para Linux..."
  npm run build:linux-host
  echo "Preparando herramientas embebidas para Linux (The Dude 7.14.3, WinBox 3/4, PuTTY)..."
  node scripts/prepare-bundled-tools.mjs --platform linux
  echo "Compilando y empaquetando Advantun Hub v$NEW_VERSION para Linux (.deb + .AppImage)..."
  npm run build
  npx electron-builder --linux --publish never --config.electronDist="node_modules/electron/dist"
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
FOLDER_NAME="${FOLDER_PREFIX}${SHORT_VER}"

retry_gdrive() {
  local max_attempts=8
  local attempt=1
  local out=""
  while [[ $attempt -le $max_attempts ]]; do
    if out=$(gdrive "$@" 2>&1); then
      printf '%s' "$out"
      return 0
    fi
    if echo "$out" | grep -qE 'RATE_LIMIT_EXCEEDED|rateLimitExceeded' && [[ $attempt -lt $max_attempts ]]; then
      echo "Drive API ocupado (intento $attempt/$max_attempts), reintentando en 10s..." >&2
      sleep 10
      attempt=$((attempt + 1))
      continue
    fi
    echo "gdrive fallo: $out" >&2
    return 1
  done
}

find_id_in_list_json() {
  node -e '
    const [raw, targetName] = process.argv.slice(1);
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed) ? parsed : (parsed.files || parsed.items || []);
    const hit = items.find((i) => i && i.name === targetName);
    if (hit && hit.id) process.stdout.write(String(hit.id));
  ' "$1" "$2"
}

extract_id_from_output() {
  printf '%s' "$1" | sed -n 's/.*ID:[[:space:]]*\([A-Za-z0-9_-]*\).*/\1/p' | head -n 1
}

echo "Buscando o creando carpeta en Google Drive: $FOLDER_NAME..."
PARENT_LIST_JSON="$(retry_gdrive readonly ls "$PARENT_FOLDER_ID" --json)"
FOLDER_ID="$(find_id_in_list_json "$PARENT_LIST_JSON" "$FOLDER_NAME")"

if [[ -n "$FOLDER_ID" ]]; then
  echo "Reutilizando carpeta existente ID: $FOLDER_ID"
else
  MKDIR_OUT="$(retry_gdrive mutate mkdir "$FOLDER_NAME" --parent "$PARENT_FOLDER_ID")"
  FOLDER_ID="$(extract_id_from_output "$MKDIR_OUT")"
  if [[ -z "$FOLDER_ID" ]]; then
    echo "No se pudo leer el ID de la carpeta creada: $MKDIR_OUT" >&2
    exit 1
  fi
fi

FOLDER_LIST_JSON="$(retry_gdrive readonly ls "$FOLDER_ID" --json)"

upload_or_update() {
  local file_path="$1"
  local base_name
  base_name="$(basename "$file_path")"
  local existing_id
  existing_id="$(find_id_in_list_json "$FOLDER_LIST_JSON" "$base_name")"
  if [[ -n "$existing_id" ]]; then
    echo "Actualizando $base_name en Drive (file ID: $existing_id)..." >&2
    retry_gdrive mutate update "$existing_id" "$file_path" >/dev/null
    printf '%s' "$existing_id"
  else
    echo "Subiendo $base_name a Drive (carpeta ID: $FOLDER_ID)..." >&2
    local out new_id
    out="$(retry_gdrive mutate upload "$file_path" --parent "$FOLDER_ID")"
    new_id="$(extract_id_from_output "$out")"
    if [[ -z "$new_id" ]]; then
      echo "No se pudo leer el ID del archivo subido ($base_name): $out" >&2
      exit 1
    fi
    printf '%s' "$new_id"
  fi
}

DEB_ID=""
APPIMAGE_ID=""
[[ -n "$DEB_PATH" ]] && DEB_ID="$(upload_or_update "$DEB_PATH")"
[[ -n "$APPIMAGE_PATH" ]] && APPIMAGE_ID="$(upload_or_update "$APPIMAGE_PATH")"

if [[ -n "$MANIFEST_FILE_ID" ]]; then
  TEMP_DIR="/tmp/advantun-drive-manifest-${NEW_VERSION}-$$"
  mkdir -p "$TEMP_DIR"
  EXISTING_MANIFEST="$TEMP_DIR/existing-latest.json"
  NEW_MANIFEST="$TEMP_DIR/latest.json"

  retry_gdrive readonly download "$MANIFEST_FILE_ID" --out "$EXISTING_MANIFEST" >/dev/null || true

  node -e '
    const fs = require("fs");
    const path = require("path");
    const crypto = require("crypto");

    const [outPath, existingPath, version, shortVersion, notesArg, debPath, debId, appImagePath, appImageId] = process.argv.slice(1);
    let prev = null;
    if (existingPath && fs.existsSync(existingPath)) {
      try { prev = JSON.parse(fs.readFileSync(existingPath, "utf8")); } catch {}
    }

    const sameVersion = prev && prev.version === version;
    const platforms = {};

    const makeEntry = (p, fileId) => {
      if (!p || !fileId || !fs.existsSync(p)) return undefined;
      const hash = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
      return {
        fileId,
        fileName: path.basename(p),
        downloadUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
        sizeBytes: fs.statSync(p).size,
        sha256: hash,
      };
    };

    if (sameVersion && prev.platforms && prev.platforms.win32) {
      platforms.win32 = prev.platforms.win32;
    }

    const linuxDeb = makeEntry(debPath, debId);
    const linuxAppImage = makeEntry(appImagePath, appImageId);
    if (linuxDeb) platforms.linuxDeb = linuxDeb;
    else if (sameVersion && prev.platforms && prev.platforms.linuxDeb) platforms.linuxDeb = prev.platforms.linuxDeb;

    if (linuxAppImage) platforms.linuxAppImage = linuxAppImage;
    else if (sameVersion && prev.platforms && prev.platforms.linuxAppImage) platforms.linuxAppImage = prev.platforms.linuxAppImage;

    const topWin = platforms.win32 || (sameVersion && prev.fileId ? {
      fileId: prev.fileId,
      fileName: prev.fileName,
      downloadUrl: prev.downloadUrl,
      sizeBytes: prev.sizeBytes,
      sha256: prev.sha256,
    } : undefined);

    const primary = topWin || linuxDeb || linuxAppImage || {};
    const finalNotes = notesArg || (sameVersion && prev.notes ? prev.notes : `Advantun Hub v${shortVersion} publicado en Google Drive.`);

    const manifest = {
      version,
      shortVersion,
      ...primary,
      notes: finalNotes,
      publishedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      platforms,
    };
    fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  ' "$NEW_MANIFEST" "$EXISTING_MANIFEST" "$NEW_VERSION" "$SHORT_VER" "$NOTES" "$DEB_PATH" "$DEB_ID" "$APPIMAGE_PATH" "$APPIMAGE_ID"

  echo "Actualizando latest.json en Drive (ID: $MANIFEST_FILE_ID)..."
  retry_gdrive mutate update "$MANIFEST_FILE_ID" "$NEW_MANIFEST" --mime-type application/json >/dev/null
  rm -rf "$TEMP_DIR"
fi

echo ""
echo "Instaladores Linux publicados en Google Drive y sincronizados con el auto-actualizador!"
echo "  Version     : v$SHORT_VER ($NEW_VERSION)"
echo "  Carpeta     : $FOLDER_NAME"
echo "  Link        : https://drive.google.com/drive/folders/$FOLDER_ID"
[[ -n "$DEB_ID" ]] && echo "  DEB ID      : $DEB_ID"
[[ -n "$APPIMAGE_ID" ]] && echo "  AppImage ID : $APPIMAGE_ID"
