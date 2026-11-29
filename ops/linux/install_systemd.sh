#!/usr/bin/env bash
# Installs Faro's systemd *user* units (WSL/Linux replacement for the Windows
# Task Scheduler tasks registered by ops/register_*.ps1).
#
#   ops/linux/install_systemd.sh            install/refresh and start everything
#   ops/linux/install_systemd.sh --status   show units and next timer runs
#   ops/linux/install_systemd.sh --remove   stop and remove every Faro unit
#
# Timers use Persistent=true, so a run missed while WSL was off happens at the
# next start (the Windows tasks needed harden_scheduled_tasks.ps1 for this).
# Requires lingering (`loginctl enable-linger $USER`) so units run without an
# open shell, and WSL itself running (see ops/linux/wsl-keepalive.vbs).
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$REPO/ops/linux/systemd"
DEST="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
SERVICES=(faro-api.service faro-ui.service)
TIMERS=(faro-daily-cycle.timer faro-weekly-retrain.timer faro-fundamentals.timer faro-news.timer faro-finance-bot.timer faro-backup.timer)

case "${1:-}" in
  --status)
    systemctl --user --no-pager status "${SERVICES[@]}" | grep -E "●|Active:" || true
    systemctl --user --no-pager list-timers 'faro-*'
    exit 0 ;;
  --remove)
    systemctl --user disable --now "${SERVICES[@]}" "${TIMERS[@]}" 2>/dev/null || true
    rm -f "$DEST"/faro-*.service "$DEST"/faro-*.timer
    systemctl --user daemon-reload
    echo "Faro units removed."
    exit 0 ;;
esac

[ -x "$REPO/.venv/bin/python" ] || { echo "Missing $REPO/.venv (python3 -m venv .venv && .venv/bin/pip install -r requirements.txt)" >&2; exit 1; }
mkdir -p "$DEST" "$REPO/logs"
for unit in "$SRC"/*.service "$SRC"/*.timer; do
  sed "s|@REPO@|$REPO|g" "$unit" > "$DEST/$(basename "$unit")"
done
systemctl --user daemon-reload
systemctl --user enable --now "${TIMERS[@]}"
systemctl --user enable "${SERVICES[@]}"
systemctl --user restart "${SERVICES[@]}"
echo "Faro units installed in $DEST"
