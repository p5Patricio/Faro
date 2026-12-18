#!/usr/bin/env bash
# Builds the transfer bundle for moving Faro to another WSL machine:
# a fresh database dump with its verification manifest, trained models,
# private documents, Engram memory (when installed), and SHA256SUMS.txt.
#
# Usage:
#   ops/linux/prepare_transfer.sh <destination> [--pg-dump PATH]
#   ops/linux/prepare_transfer.sh --dest <destination> [--pg-dump PATH]
#
# Layout written into <destination> (must be outside the repository, in a
# local folder NOT synced to any cloud; carry it by hand):
#   db/               pg_dump + JSON export (ops.backup_db, --keep 1)
#   db/manifest.json  row counts and md5 per table (ops.transfer manifest)
#   models/ artifacts/ reports/ private/  copied from the repo (excluding .env)
#   engram-faro.json  Engram memory for project faro (if engram is installed)
#   LEEME.md          docs/MIGRACION-NUEVA-PC.md (when present)
#   SHA256SUMS.txt    standard sha256sum manifest for every file in the bundle
#
# Safe to re-run: copies are additive and the old dump is replaced.
# .env is NEVER copied (it holds secrets): carry it by hand. Nothing is
# uploaded anywhere. The DB password reaches pg_dump via PGPASSWORD.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  ops/linux/prepare_transfer.sh <destination> [--pg-dump PATH]
  ops/linux/prepare_transfer.sh --dest <destination> [--pg-dump PATH]

Options:
  --dest PATH     Destination directory outside the repository (required)
  --pg-dump PATH  Optional path to pg_dump binary
  -h, --help      Show this help text and exit
EOF
}

DESTINATION=""
PG_DUMP=""

while (($# > 0)); do
  case "$1" in
    --dest)
      if (($# < 2)); then
        echo "Error: --dest requires a path." >&2
        usage >&2
        exit 1
      fi
      DESTINATION="$2"
      shift 2
      ;;
    --pg-dump)
      if (($# < 2)); then
        echo "Error: --pg-dump requires a path." >&2
        usage >&2
        exit 1
      fi
      PG_DUMP="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "Error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      if [[ -n "$DESTINATION" ]]; then
        echo "Error: unexpected extra argument: $1" >&2
        usage >&2
        exit 1
      fi
      DESTINATION="$1"
      shift
      ;;
  esac
done

if [[ -z "$DESTINATION" ]]; then
  echo "Error: destination directory is required." >&2
  usage >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# Resolve relative destination against the caller's cwd before changing directory.
BUNDLE="$(realpath -m "$DESTINATION")"

if [[ "$BUNDLE" == "$REPO_ROOT" || "$BUNDLE/" == "$REPO_ROOT/"* || "$REPO_ROOT/" == "$BUNDLE/"* ]]; then
  echo "Error: the bundle holds private data and must be a separate folder outside the repository ($REPO_ROOT)." >&2
  exit 1
fi

PY="$REPO_ROOT/.venv/bin/python"
if [[ ! -x "$PY" ]]; then
  echo "Error: missing $PY. Run ops/linux/setup_wsl.sh first." >&2
  exit 1
fi

mkdir -p "$BUNDLE"
cd "$REPO_ROOT"

# 1. Database: dump first, manifest immediately after.
backup_args=(-m ops.backup_db --dest "$BUNDLE/db" --keep 1)
if [[ -n "$PG_DUMP" ]]; then
  backup_args+=(--pg-dump "$PG_DUMP")
fi
echo "==> Creating database backup..."
"$PY" "${backup_args[@]}"

echo "==> Generating verification manifest..."
"$PY" -m ops.transfer manifest --out "$BUNDLE/db/manifest.json"

# 2. Folders that live outside git (additive copy, never copying .env).
for folder in models artifacts reports private; do
  source_dir="$REPO_ROOT/$folder"
  if [[ ! -d "$source_dir" ]]; then
    echo "Warning: skipping $folder/ (not found in the repository)." >&2
    continue
  fi
  echo "==> Copying $folder/ ..."
  mkdir -p "$BUNDLE/$folder"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --exclude='.env' "$source_dir/" "$BUNDLE/$folder/"
  else
    tar --exclude='.env' -C "$source_dir" -cf - . | tar -C "$BUNDLE/$folder" -xf -
  fi
done

# 3. Agent memory.
if command -v engram >/dev/null 2>&1; then
  echo "==> Exporting Engram memory..."
  engram export "$BUNDLE/engram-faro.json" --project faro
else
  echo "Warning: engram is not installed; agent memory is NOT in the bundle." >&2
fi

# 4. Hand-over notes.
guide="$REPO_ROOT/docs/MIGRACION-NUEVA-PC.md"
if [[ -f "$guide" ]]; then
  cp -f "$guide" "$BUNDLE/LEEME.md"
fi

# 5. Checksums last, so they cover everything above (standard sha256sum format).
echo "==> Computing SHA256 checksums..."
(
  cd "$BUNDLE"
  find . -type f ! -path './SHA256SUMS.txt' -printf '%P\n' \
    | LC_ALL=C sort \
    | xargs -r -d '\n' sha256sum > SHA256SUMS.txt
)

# 6. Summary.
echo ""
echo "Bundle ready: $BUNDLE"
for item in "$BUNDLE"/* "$BUNDLE"/.[!.]*; do
  [[ -e "$item" ]] || continue
  size="$(du -sh "$item" | cut -f1)"
  printf '  %-24s %s\n' "$(basename "$item")" "$size"
done
echo ""
echo "IMPORTANT: .env is NOT in the bundle (it holds your secrets)."
echo "Carry it by hand to the new machine; docs/env.template lists the keys."
