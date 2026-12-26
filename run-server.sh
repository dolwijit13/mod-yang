#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT"

# Ensure rbenv shims and Homebrew PostgreSQL/tools are on PATH
export PATH="$HOME/.rbenv/shims:/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

BACKEND_DIR="$REPO_ROOT/backend"
FRONTEND_DIR="$REPO_ROOT/frontend"
BACKEND_PORT=3001
FRONTEND_PORT=3000

BACKEND_PID=""
FRONTEND_PID=""

stop_tree() {
  local pid="$1"
  if [[ -z "$pid" ]]; then
    return
  fi
  if kill -0 "$pid" 2>/dev/null; then
    local children
    children="$(pgrep -P "$pid" 2>/dev/null || true)"
    for child in $children; do
      stop_tree "$child"
    done
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  local exit_code=$?
  trap - INT TERM EXIT
  echo ""
  echo "[run-server] Stopping backend and frontend..."
  stop_tree "$BACKEND_PID"
  stop_tree "$FRONTEND_PID"
  wait "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  # Wait briefly for sockets to release cleanly
  for _ in $(seq 1 10); do
    if ! lsof -nP -iTCP:"$BACKEND_PORT" -sTCP:LISTEN >/dev/null 2>&1 && \
       ! lsof -nP -iTCP:"$FRONTEND_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
      break
    fi
    sleep 0.2
  done
  echo "[run-server] Stopped."
  exit "$exit_code"
}
trap cleanup INT TERM EXIT

# 1. Local-only safety checks & .env reminders
if [[ -f "$BACKEND_DIR/.env" ]]; then
  db_url_line="$(grep -E '^[[:space:]]*DATABASE_URL=' "$BACKEND_DIR/.env" | tail -n 1 || true)"
  if [[ -n "$db_url_line" ]]; then
    db_url_val="${db_url_line#*=}"
    db_url_val="${db_url_val#\"}"
    db_url_val="${db_url_val%\"}"
    db_url_val="${db_url_val#\'}"
    db_url_val="${db_url_val%\'}"
    if [[ -n "$db_url_val" && "$db_url_val" != *"localhost"* && "$db_url_val" != *"127.0.0.1"* ]]; then
      echo "[error] Safety guard: backend/.env sets DATABASE_URL to a non-local host." >&2
      echo "[error] Comment out DATABASE_URL or point it to localhost/127.0.0.1 before running locally." >&2
      exit 1
    fi
  fi
else
  echo "[warn] backend/.env not found. Copy it first for Google Login:"
  echo "       cp backend/.env.example backend/.env"
fi

if [[ ! -f "$FRONTEND_DIR/.env.local" ]]; then
  echo "[warn] frontend/.env.local not found. Copy it first for Google Login:"
  echo "       cp frontend/.env.example frontend/.env.local"
fi

if { [[ -f "$BACKEND_DIR/.env" ]] && grep -q "your-google-client-id" "$BACKEND_DIR/.env"; } || \
   { [[ -f "$FRONTEND_DIR/.env.local" ]] && grep -q "your-google-client-id" "$FRONTEND_DIR/.env.local"; }; then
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

# 3. Check port conflicts
for port in "$BACKEND_PORT" "$FRONTEND_PORT"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "[error] Port $port is already in use:" >&2
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >&2 || true
    exit 1
  fi
done

# 4. Prepare local database
echo "[run-server] Preparing local database..."
(cd "$BACKEND_DIR" && bundle exec rails db:prepare)

# 5. Start backend and frontend bound strictly to 127.0.0.1
echo "=================================================="
echo "  mod-yang local servers starting"
echo "  Frontend: http://localhost:$FRONTEND_PORT"
echo "  Backend:  http://127.0.0.1:$BACKEND_PORT/api/v1/health"
echo "  Press Ctrl+C to stop both servers."
echo "=================================================="

(
  cd "$BACKEND_DIR"
  exec env RAILS_ENV=development PORT="$BACKEND_PORT" BIND_HOST=127.0.0.1 \
    bundle exec rails server -b 127.0.0.1 -p "$BACKEND_PORT" 2>&1 \
    | sed -u 's/^/[backend] /'
) &
BACKEND_PID=$!

(
  cd "$FRONTEND_DIR"
  exec npm run dev 2>&1 \
    | sed -u 's/^/[frontend] /'
) &
FRONTEND_PID=$!

# Monitor both background processes; exit and clean up if either dies unexpectedly
while true; do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    wait "$BACKEND_PID" || true
    echo "[error] Backend process exited unexpectedly." >&2
    exit 1
  fi
  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    wait "$FRONTEND_PID" || true
    echo "[error] Frontend process exited unexpectedly." >&2
    exit 1
  fi
  sleep 1
done
