#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

# Ensure Homebrew PostgreSQL/tools are on PATH
export PATH="/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

FRONTEND_DIR="$REPO_ROOT/frontend"
FRONTEND_PORT=3000
LOCAL_DB_NAME="${PGDATABASE:-mod_yang_development}"

# 1. Local-only safety check for DATABASE_URL in frontend/.env.local
if [[ -f "$FRONTEND_DIR/.env.local" ]]; then
  db_url_line="$(grep -E '^[[:space:]]*DATABASE_URL=' "$FRONTEND_DIR/.env.local" | tail -n 1 || true)"
  if [[ -n "$db_url_line" ]]; then
    db_url_val="${db_url_line#*=}"
    db_url_val="${db_url_val#\"}"
    db_url_val="${db_url_val%\"}"
    db_url_val="${db_url_val#\'}"
    db_url_val="${db_url_val%\'}"
    if [[ -n "$db_url_val" && "$db_url_val" != *"localhost"* && "$db_url_val" != *"127.0.0.1"* ]]; then
      echo "[error] Safety guard: frontend/.env.local sets DATABASE_URL to a non-local host." >&2
      echo "[error] Comment out DATABASE_URL or point it to localhost/127.0.0.1 before running locally." >&2
      exit 1
    fi
  fi
else
  echo "[warn] frontend/.env.local not found. Copy it first for Google Login:"
  echo "       cp frontend/.env.example frontend/.env.local"
fi

if [[ -f "$FRONTEND_DIR/.env.local" ]] && grep -q "your-google-client-id" "$FRONTEND_DIR/.env.local"; then
  echo "[warn] Placeholder Google OAuth credentials detected — update GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and ALLOWED_GOOGLE_EMAIL to sign in."
fi

# 2. Ensure PostgreSQL is running locally
if ! command -v pg_isready >/dev/null 2>&1; then
  echo "[error] pg_isready not found. Install PostgreSQL 16 via: brew install postgresql@16" >&2
  exit 1
fi

check_pg() {
  pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1 || pg_isready -h localhost -p 5432 >/dev/null 2>&1
}

if ! check_pg; then
  if command -v brew >/dev/null 2>&1; then
    echo "[run-server] Starting PostgreSQL 16 via Homebrew..."
    brew services start postgresql@16 >/dev/null
    for _ in $(seq 1 20); do
      if check_pg; then
        break
      fi
      sleep 0.5
    done
  fi
  if ! check_pg; then
    echo "[error] PostgreSQL is not accepting connections on localhost:5432." >&2
    exit 1
  fi
fi

# 3. Ensure local database & baseline schema exist
if ! psql -h 127.0.0.1 -p 5432 -lqt | cut -d \| -f 1 | grep -qw "$LOCAL_DB_NAME"; then
  echo "[run-server] Creating local database $LOCAL_DB_NAME..."
  createdb -h 127.0.0.1 -p 5432 "$LOCAL_DB_NAME"
fi
psql -h 127.0.0.1 -p 5432 -d "$LOCAL_DB_NAME" -v ON_ERROR_STOP=1 -f "$FRONTEND_DIR/drizzle/0000_baseline.sql" >/dev/null

# 4. Check port conflict
if lsof -nP -iTCP:"$FRONTEND_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "[error] Port $FRONTEND_PORT is already in use:" >&2
  lsof -nP -iTCP:"$FRONTEND_PORT" -sTCP:LISTEN >&2 || true
  exit 1
fi

# 5. Start Next.js bound strictly to 127.0.0.1
echo "=================================================="
echo "  mod-yang local server starting (Next.js + Postgres)"
echo "  App:    http://localhost:$FRONTEND_PORT"
echo "  Health: http://127.0.0.1:$FRONTEND_PORT/api/v1/health"
echo "  DB:     postgresql://127.0.0.1:5432/$LOCAL_DB_NAME"
echo "  Press Ctrl+C to stop."
echo "=================================================="

cd "$FRONTEND_DIR"
exec npm run dev
