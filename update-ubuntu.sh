#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Академик — Надёжное обновление на Ubuntu (GitHub, локальный ZIP/TAR.GZ или URL)
# Примеры:
#   ./update-ubuntu.sh                         # обновить из GitHub (main)
#   ./update-ubuntu.sh ~/diary-update.zip      # обновить из скачанного ZIP-архива
#   ./update-ubuntu.sh --url https://.../a.zip # обновить по прямой ссылке
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="academik-diary"
DEFAULT_GITHUB_TARBALL="https://github.com/Yaroslavtatar/diary/archive/refs/heads/main.tar.gz"
SOURCE_ARG=""
CUSTOM_URL=""
FORCE_INSTALL="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url)
      CUSTOM_URL="${2:-}"
      shift 2
      ;;
    --force-install)
      FORCE_INSTALL="1"
      shift
      ;;
    -h|--help)
      echo "Использование:"
      echo "  ./update-ubuntu.sh                      Обновить с GitHub (main)"
      echo "  ./update-ubuntu.sh /path/to/file.zip    Обновить из локального ZIP или .tar.gz"
      echo "  ./update-ubuntu.sh --url <URL>          Обновить из архива по ссылке"
      echo "  ./update-ubuntu.sh --force-install      Принудительно переустановить npm-пакеты"
      exit 0
      ;;
    *)
      SOURCE_ARG="$1"
      shift
      ;;
  esac
done

if [[ "$EUID" -eq 0 ]]; then
  SUDO=""
else
  SUDO="sudo"
fi

echo "============================================================"
echo "  Академик — Обновление сервера"
echo "  Каталог: $APP_DIR"
echo "============================================================"

cd "$APP_DIR"

# 1. Читаем .env (PORT и SQLITE_DB_PATH) и убираем случайный NODE_ENV
APP_PORT="3000"
DB_PATH="./data/diary.db"
if [[ -f "$APP_DIR/.env" ]]; then
  sed -i '/^NODE_ENV=/d' "$APP_DIR/.env"
  ENV_PORT="$(grep -E '^PORT=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
  ENV_DB="$(grep -E '^SQLITE_DB_PATH=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
  [[ -n "$ENV_PORT" ]] && APP_PORT="$ENV_PORT"
  [[ -n "$ENV_DB" ]] && DB_PATH="$ENV_DB"
fi

# 2. Резервная копия SQLite перед обновлением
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
  # Храним последние 15 резервных копий
  ls -1t "$BACKUP_DIR"/diary-*.db 2>/dev/null | tail -n +16 | xargs -r rm -f --
  echo "[1/5] Бэкап SQLite создан: $BACKUP_FILE"
else
  echo "[1/5] База SQLite ещё не создана — будет создана при запуске."
fi

PKG_HASH_BEFORE=""
if [[ -f "$APP_DIR/package.json" ]]; then
  PKG_HASH_BEFORE="$(sha256sum "$APP_DIR/package.json" | awk '{print $1}')"
fi

# Вспомогательная функция: безопасное копирование файлов без затирания data/.env/.git/node_modules
sync_from_dir() {
  local SRC_DIR="$1"
  # Если внутри архива одна корневая папка — заходим в неё
  local ENTRY_COUNT
  ENTRY_COUNT="$(find "$SRC_DIR" -mindepth 1 -maxdepth 1 | wc -l | xargs)"
  if [[ "$ENTRY_COUNT" == "1" ]]; then
    local ONLY_ENTRY
    ONLY_ENTRY="$(find "$SRC_DIR" -mindepth 1 -maxdepth 1)"
    if [[ -d "$ONLY_ENTRY" ]]; then
      SRC_DIR="$ONLY_ENTRY"
    fi
  fi

  if command -v rsync >/dev/null 2>&1; then
    rsync -a \
      --exclude='data/' \
      --exclude='.env' \
      --exclude='.git/' \
      --exclude='node_modules/' \
      --exclude='dist/' \
      "$SRC_DIR"/ "$APP_DIR"/
  else
    python3 - "$SRC_DIR" "$APP_DIR" <<'PY'
import os, shutil, sys
src_root, dst_root = sys.argv[1], sys.argv[2]
skip = {'data', '.env', '.git', 'node_modules', 'dist'}
for entry in os.listdir(src_root):
    if entry in skip:
        continue
    s = os.path.join(src_root, entry)
    d = os.path.join(dst_root, entry)
    if os.path.isdir(s):
        shutil.copytree(s, d, dirs_exist_ok=True, ignore=shutil.ignore_patterns('.git', 'node_modules', 'dist', 'data', '.env'))
    else:
        shutil.copy2(s, d)
PY
  fi
}

extract_archive_and_sync() {
  local ARCHIVE_PATH="$1"
  local TMP_DIR
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' RETURN

  case "${ARCHIVE_PATH,,}" in
    *.zip)
      python3 - "$ARCHIVE_PATH" "$TMP_DIR" <<'PY'
import os, sys, zipfile
archive_path, dest_dir = sys.argv[1], os.path.realpath(sys.argv[2])
with zipfile.ZipFile(archive_path, 'r') as zf:
    for info in zf.infolist():
        if info.is_dir():
            continue
        name = info.filename.replace('\\', '/').lstrip('/')
        if not name or '..' in name.split('/'):
            raise SystemExit(f'Unsafe zip entry: {info.filename}')
        target = os.path.realpath(os.path.join(dest_dir, name))
        if not target.startswith(dest_dir + os.sep):
            raise SystemExit(f'Path traversal in zip: {info.filename}')
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with zf.open(info, 'r') as src, open(target, 'wb') as dst:
            dst.write(src.read())
PY
      ;;
    *.tar.gz|*.tgz)
      tar -xzf "$ARCHIVE_PATH" -C "$TMP_DIR"
      ;;
    *)
      echo "[!] Неподдерживаемый формат архива: $ARCHIVE_PATH (нужен .zip или .tar.gz)"
      exit 1
      ;;
  esac

  sync_from_dir "$TMP_DIR"
}

# 3. Получение нового кода (локальный архив / URL / GitHub)
if [[ -n "$SOURCE_ARG" ]]; then
  if [[ ! -f "$SOURCE_ARG" ]]; then
    echo "[!] Файл не найден: $SOURCE_ARG"
    exit 1
  fi
  echo "[2/5] Распаковка локального архива: $SOURCE_ARG"
  extract_archive_and_sync "$SOURCE_ARG"
elif [[ -n "$CUSTOM_URL" ]]; then
  echo "[2/5] Скачивание архива: $CUSTOM_URL"
  TMP_DL="$(mktemp -d)"
  DL_EXT="tar.gz"
  [[ "${CUSTOM_URL,,}" == *.zip* ]] && DL_EXT="zip"
  curl -fsSL "$CUSTOM_URL" -o "$TMP_DL/update.$DL_EXT"
  extract_archive_and_sync "$TMP_DL/update.$DL_EXT"
  rm -rf "$TMP_DL"
elif [[ -d "$APP_DIR/.git" ]] && command -v git >/dev/null 2>&1; then
  echo "[2/5] Жёсткая синхронизация с GitHub (origin/main, data/ и .env сохраняются)..."
  git fetch --depth 1 origin main
  git reset --hard origin/main
else
  echo "[2/5] Скачивание свежего архива из GitHub (main)..."
  TMP_DL="$(mktemp -d)"
  curl -fsSL "$DEFAULT_GITHUB_TARBALL" -o "$TMP_DL/main.tar.gz"
  extract_archive_and_sync "$TMP_DL/main.tar.gz"
  rm -rf "$TMP_DL"
fi

chmod +x "$APP_DIR/install-ubuntu.sh" "$APP_DIR/update-ubuntu.sh" 2>/dev/null || true

# 4. Зависимости (только если изменился package.json или нет node_modules)
PKG_HASH_AFTER=""
if [[ -f "$APP_DIR/package.json" ]]; then
  PKG_HASH_AFTER="$(sha256sum "$APP_DIR/package.json" | awk '{print $1}')"
fi

if [[ "$FORCE_INSTALL" == "1" ]] || [[ ! -d "$APP_DIR/node_modules" ]] || [[ "$PKG_HASH_BEFORE" != "$PKG_HASH_AFTER" ]]; then
  echo "[3/5] Обновление npm-зависимостей..."
  npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps
else
  echo "[3/5] Зависимости не изменились — быстрый пропуск npm install."
fi

# 5. Полная пересборка фронтенда
echo "[4/5] Чистая сборка фронтенда (vite build)..."
rm -rf "$APP_DIR/dist"
env -u NODE_ENV npm run build

# 6. Перезапуск systemd + проверка health
if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files | grep -q "^${SERVICE_NAME}.service"; then
  echo "[5/5] Перезапуск службы $SERVICE_NAME..."
  $SUDO systemctl restart "$SERVICE_NAME"
  if systemctl is-active --quiet nginx 2>/dev/null; then
    $SUDO systemctl reload nginx >/dev/null 2>&1 || true
  fi

  HEALTH_OK="0"
  for _ in $(seq 1 15); do
    if curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/tmp/academik-health.json 2>/dev/null; then
      HEALTH_OK="1"
      break
    fi
    sleep 1
  done

  if [[ "$HEALTH_OK" == "1" ]]; then
    echo "      Сервер ответил: $(cat /tmp/academik-health.json)"
    rm -f /tmp/academik-health.json
  else
    echo "[!] Сервер не успел ответить за 15с. Проверь логи: sudo journalctl -u $SERVICE_NAME -n 40"
  fi
else
  echo "[5/5] Служба $SERVICE_NAME не найдена. Запусти вручную:"
  echo "      cd $APP_DIR && NODE_ENV=production npm start"
fi

echo ""
echo "============================================================"
echo " Обновление завершено! База SQLite и .env сохранены."
echo "============================================================"
