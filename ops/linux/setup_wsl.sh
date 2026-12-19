#!/usr/bin/env bash
# Idempotent bootstrap for Faro on a fresh WSL (Ubuntu-24.04) environment.
#
# Installs/verifies:
#   - Python 3.14 (python3.14, python3.14-venv, python3.14-dev) from deadsnakes PPA
#   - PostgreSQL 18 from PGDG apt repo with cluster `18 main` on port 5433
#     and a peer-auth role for the current Linux user
#   - Node.js 24 from NodeSource
#   - git and gh (GitHub CLI)
#   - Project .venv (Python 3.14) with requirements-dev.txt
#   - Frontend dependencies via `cd ui && npm ci`
#
# Never creates or modifies .env and never touches secrets.
#
# Usage:
#   ops/linux/setup_wsl.sh
#   ops/linux/setup_wsl.sh --help
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: ops/linux/setup_wsl.sh

Idempotently installs Faro's WSL (Ubuntu-24.04) system and project dependencies:
  - Python 3.14 (deadsnakes PPA)
  - PostgreSQL 18 (PGDG apt repo, cluster `18 main` on port 5433)
  - Node.js 24 (NodeSource)
  - git and gh
  - .venv with Python 3.14 + requirements-dev.txt
  - ui/ node_modules via npm ci

Does not write .env or touch any secrets.
EOF
}

if (($# > 0)); then
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "Error: apt-get not found. This script targets Ubuntu-24.04 on WSL." >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CODENAME="$(. /etc/os-release && echo "${VERSION_CODENAME:-noble}")"
TARGET_USER="$(id -un)"

echo "==> Step 1/7: Base apt tools"
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg lsb-release software-properties-common build-essential

echo "==> Step 2/7: Python 3.14 (deadsnakes PPA)"
if dpkg -s python3.14 python3.14-venv python3.14-dev >/dev/null 2>&1; then
  echo "Python 3.14 packages already installed."
else
  sudo add-apt-repository -y ppa:deadsnakes/ppa
  sudo apt-get update
  sudo apt-get install -y python3.14 python3.14-venv python3.14-dev
fi

echo "==> Step 3/7: PostgreSQL 18 (PGDG repo, cluster '18 main' on port 5433)"
if dpkg -s postgresql-18 >/dev/null 2>&1; then
  echo "postgresql-18 already installed."
else
  sudo install -d -m 0755 /usr/share/postgresql-common/pgdg
  sudo curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${CODENAME}-pgdg main" \
    | sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y postgresql-18
fi

cluster_port="$(pg_lsclusters -h | awk '$1=="18" && $2=="main" {print $3}')"
if [[ -z "$cluster_port" ]]; then
  echo "Creating PostgreSQL cluster 18 main on port 5433..."
  sudo pg_createcluster --port 5433 --start 18 main
elif [[ "$cluster_port" != "5433" ]]; then
  echo "Updating PostgreSQL cluster 18 main port from ${cluster_port} to 5433..."
  sudo sed -i -E 's/^[#[:space:]]*port[[:space:]]*=.*/port = 5433/' /etc/postgresql/18/main/postgresql.conf
  sudo pg_ctlcluster 18 main restart
else
  echo "PostgreSQL cluster 18 main already configured on port 5433."
  sudo pg_ctlcluster 18 main start || true
fi

if sudo -u postgres psql -p 5433 -v user="$TARGET_USER" -tAc "SELECT 1 FROM pg_roles WHERE rolname = :'user'" | grep -q 1; then
  echo "PostgreSQL role '${TARGET_USER}' already exists."
else
  echo "Creating PostgreSQL role '${TARGET_USER}' for peer auth..."
  sudo -u postgres createuser -p 5433 --createdb "$TARGET_USER"
fi

echo "==> Step 4/7: Node.js 24 (NodeSource)"
if command -v node >/dev/null 2>&1 && node -v | grep -q '^v24\.'; then
  echo "Node.js 24 already installed ($(node -v))."
else
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | sudo gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" \
    | sudo tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y nodejs
fi

echo "==> Step 5/7: git and gh"
if ! command -v git >/dev/null 2>&1; then
  sudo apt-get install -y git
else
  echo "git already installed ($(git --version))."
fi

if command -v gh >/dev/null 2>&1; then
  echo "gh already installed ($(gh --version | head -n 1))."
else
  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg \
    | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
  sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
    | sudo tee /etc/apt/sources.list.d/github-cli.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y gh
fi

echo "==> Step 6/7: Python .venv (Python 3.14) and requirements-dev.txt"
cd "$REPO_ROOT"
if [[ ! -x .venv/bin/python ]]; then
  python3.14 -m venv .venv
else
  venv_version="$(.venv/bin/python --version 2>&1)"
  if [[ "$venv_version" != Python\ 3.14.* ]]; then
    echo "Error: existing .venv uses '${venv_version}', expected Python 3.14. Remove .venv and re-run this script." >&2
    exit 1
  fi
fi
.venv/bin/python -m pip install --upgrade pip
.venv/bin/pip install -r requirements-dev.txt

echo "==> Step 7/7: Frontend dependencies (ui/)"
(cd "$REPO_ROOT/ui" && npm ci)

echo ""
echo "==> Bootstrap complete"
echo "  Python:     $(.venv/bin/python --version)"
echo "  PostgreSQL: $(/usr/lib/postgresql/18/bin/pg_config --version)"
echo "  Node.js:    $(node --version)"
echo "  git:        $(git --version)"
echo "  gh:         $(gh --version | head -n 1)"
echo ""
echo "Next manual steps (this script never writes .env or touches secrets):"
echo "  1. cp docs/env.template .env   # then fill in secrets manually"
echo "  2. createdb -p 5433 ia_inversiones_test"
echo "  3. loginctl enable-linger \"${TARGET_USER}\""
echo "  4. ops/linux/install_systemd.sh"
