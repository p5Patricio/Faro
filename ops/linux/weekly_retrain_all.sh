#!/usr/bin/env bash
# Five-step sequential --scopes local weekly chain run by
# faro-weekly-retrain.timer. A failing step does not stop the chain.
set -u
cd "$(dirname "$0")/../.."
PY=.venv/bin/python

log() { echo "[$(date -Iseconds)] $*"; }

log "Step 1/5: materialize fundamental_v1 features"
$PY -m ops.materialize_fundamentals_batch --out artifacts/weekly_materialize_fundamentals.json

log "Step 2/5: materialize technical_alpha_v1 features"
$PY -m ops.materialize_technical_alpha_batch --out artifacts/weekly_materialize_technical_alpha.json

log "Step 3/5: materialize sentiment_v1 features"
$PY -m ops.materialize_sentiment_batch --out artifacts/weekly_materialize_sentiment.json

log "Step 4/5: retrain fundamental_v1 (local scope)"
$PY -m ops.retrain_batched --feature-set fundamental_v1 --targets-file config/targets.stocks.json --scopes local

log "Step 5/5: technical_v2 full retraining cycle (local scope)"
$PY -m ops.run_local_scheduler --job full_retrain --scopes local

log "Weekly retraining chain complete"
