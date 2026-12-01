#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Академик — Обновление проекта в 1 команду на Ubuntu с сохранением базы SQLite
# Репозиторий: https://github.com/Yaroslavtatar/diary
# Запуск: ./update-ubuntu.sh
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="academik-diary"
REPO_TARBALL_URL="https://github.com/Yaroslavtatar/diary/archive/refs/heads/main.tar.gz"

if [[ "$EUID" -eq 0 ]]; then
  SUDO=""
else
  SUDO="sudo"
fi

echo "============================================================"
echo "  Академик — Быстрое обновление проекта"
echo "  Каталог: $APP_DIR"
echo "============================================================"

cd "$APP_DIR"

# 1. Резервная копия SQLite перед обновлением
DB_PATH="./data/diary.db"
if [[ -f "$APP_DIR/.env" ]]; then
  # Убираем NODE_ENV из .env, если он остался от старой версии установщика
  sed -i '/^NODE_ENV=/d' "$APP_DIR/.env"
  ENV_DB="$(grep -E '^SQLITE_DB_PATH=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' || true)"
  if [[ -n "$ENV_DB" ]]; then
    DB_PATH="$ENV_DB"
  fi
fi

ABS_DB_PATH="$APP_DIR/${DB_PATH#./}"
if [[ -f "$ABS_DB_PATH" ]]; then
  BACKUP_DIR="$APP_DIR/data/backups"
  mkdir -p "$BACKUP_DIR"
  BACKUP_FILE="$BACKUP_DIR/diary-$(date +%Y%m%d-%H%M%S).db"
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$ABS_DB_PATH" ".backup '$BACKUP_FILE'"
  else
    cp "$ABS_DB_PATH" "$BACKUP_FILE"
  fi
  echo "[1/4] Резервная копия SQLite создана: $BACKUP_FILE"
else
  echo "[1/4] Файл SQLite ещё не создан — будет инициализирован при запуске."
fi

# 2. Загрузка обновлений из https://github.com/Yaroslavtatar/diary
if [[ -d "$APP_DIR/.git" ]] && command -v git >/dev/null 2>&1; then
  echo "[2/4] Загрузка обновлений через Git..."
  git pull --ff-only origin main
else
  echo "[2/4] Загрузка свежего архива из GitHub (data/ и .env сохраняются)..."
  curl -fsSL "$REPO_TARBALL_URL" | tar -xz --strip-components=1 -C "$APP_DIR"
  chmod +x "$APP_DIR/install-ubuntu.sh" "$APP_DIR/update-ubuntu.sh" 2>/dev/null || true
fi

# 3. Установка зависимостей и сборка фронтенда
echo "[3/4] Установка зависимостей и сборка фронтенда..."
npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps
env -u NODE_ENV npm run build

# 4. Перезапуск службы systemd
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files | grep -q "^${SERVICE_NAME}.service"; then
  echo "[4/4] Перезапуск службы $SERVICE_NAME..."
  $SUDO systemctl restart "$SERVICE_NAME"
  $SUDO systemctl --no-pager --lines=5 status "$SERVICE_NAME" || true
else
  echo "[4/4] Служба $SERVICE_NAME не найдена. Перезапусти сервер вручную:"
  echo "      cd $APP_DIR && NODE_ENV=production npm start"
fi

echo ""
echo "============================================================"
echo " Обновление завершено! База SQLite сохранена."
echo "============================================================"
