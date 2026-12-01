#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Академик — Интерактивный и быстрый установщик на Ubuntu (Node.js уже стоит)
# Запуск: chmod +x install-ubuntu.sh && ./install-ubuntu.sh
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="academik-diary"
RUN_USER="${SUDO_USER:-$USER}"

if [[ "$EUID" -eq 0 ]]; then
  SUDO=""
else
  SUDO="sudo"
fi

echo "============================================================"
echo "  Академик — Установка школьного дневника (Ubuntu + SQLite)"
echo "  Каталог: $APP_DIR"
echo "============================================================"
echo ""

# 1. Проверяем предустановленный Node.js и npm (не устанавливаем заново)
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[!] Node.js или npm не найдены в PATH."
  echo "    Убедись, что Node.js установлен заранее, и повтори запуск."
  exit 1
fi

NODE_BIN="$(command -v node)"
NODE_VER="$(node -v)"
NODE_MAJOR="$(echo "$NODE_VER" | sed 's/^v//' | cut -d. -f1)"
echo "[OK] Найден предустановленный Node.js: $NODE_VER"
echo ""

# 2. Выбор режима установки
echo "Выбери режим установки:"
echo "  1) Быстрая установка (порт 3000, SQLite ./data/diary.db, всё автоматически)"
echo "  2) Настроить параметры вручную (порт, путь к БД, systemd, фаервол)"
echo ""
read -r -p "Твой выбор [1]: " INSTALL_MODE
INSTALL_MODE="${INSTALL_MODE:-1}"

APP_PORT="3000"
DB_PATH="./data/diary.db"
DO_SYS_DEPS="y"
DO_BUILD="y"
DO_SYSTEMD="y"
DO_UFW="n"

if [[ "$INSTALL_MODE" == "2" ]]; then
  echo ""
  read -r -p "Порт веб-сервера [3000]: " INPUT_PORT
  APP_PORT="${INPUT_PORT:-3000}"

  read -r -p "Путь к базе SQLite [./data/diary.db]: " INPUT_DB
  DB_PATH="${INPUT_DB:-./data/diary.db}"

  read -r -p "Проверить/доставить пакеты сборки (build-essential, python3, sqlite3)? [Y/n]: " INPUT_SYS
  DO_SYS_DEPS="${INPUT_SYS:-y}"

  read -r -p "Выполнить сборку фронтенда (npm run build)? [Y/n]: " INPUT_BUILD
  DO_BUILD="${INPUT_BUILD:-y}"

  read -r -p "Настроить автозапуск через systemd? [Y/n]: " INPUT_SYS_SVC
  DO_SYSTEMD="${INPUT_SYS_SVC:-y}"

  if command -v ufw >/dev/null 2>&1; then
    read -r -p "Открыть порт $APP_PORT в UFW? [y/N]: " INPUT_UFW
    DO_UFW="${INPUT_UFW:-n}"
  fi
fi

echo ""
echo "--- Старт установки ---"

# 3. Быстрая проверка и установка только недостающих системных пакетов (без Node.js)
if [[ "${DO_SYS_DEPS,,}" == "y" ]]; then
  MISSING_PKGS=()
  command -v g++ >/dev/null 2>&1 || MISSING_PKGS+=("build-essential")
  command -v make >/dev/null 2>&1 || MISSING_PKGS+=("make")
  command -v python3 >/dev/null 2>&1 || MISSING_PKGS+=("python3")
  command -v sqlite3 >/dev/null 2>&1 || MISSING_PKGS+=("sqlite3")

  if [[ "${#MISSING_PKGS[@]}" -gt 0 ]]; then
    echo "[1/5] Установка недостающих пакетов: ${MISSING_PKGS[*]}..."
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${MISSING_PKGS[@]}"
  else
    echo "[1/5] Системные зависимости (build-essential, python3, sqlite3) уже установлены — пропуск."
  fi
else
  echo "[1/5] Установка системных пакетов пропущена."
fi

# 4. Настройка .env и каталога для SQLite
echo "[2/5] Подготовка .env и каталога базы SQLite..."
DB_ABS_DIR="$APP_DIR/$(dirname "$DB_PATH")"
mkdir -p "$DB_ABS_DIR"
cat > "$APP_DIR/.env" <<EOF
PORT=$APP_PORT
SQLITE_DB_PATH=$DB_PATH
NODE_ENV=production
EOF

# 5. Быстрая установка npm-зависимостей (без лишних проверок audit/fund)
echo "[3/5] Быстрая установка npm-зависимостей..."
cd "$APP_DIR"
npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps

# 6. Сборка фронтенда
if [[ "${DO_BUILD,,}" == "y" ]]; then
  echo "[4/5] Сборка фронтенда (vite build)..."
  npm run build
else
  echo "[4/5] Сборка фронтенда пропущена."
fi

# 7. Настройка systemd (поддержка Node 22+ и Node 18/20 через tsx)
if [[ "${DO_SYSTEMD,,}" == "y" ]] && command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
  echo "[5/5] Настройка службы systemd ($SERVICE_NAME)..."
  if [[ "$NODE_MAJOR" -ge 22 ]]; then
    EXEC_CMD="$NODE_BIN $APP_DIR/server.ts"
  else
    EXEC_CMD="$APP_DIR/node_modules/.bin/tsx $APP_DIR/server.ts"
  fi

  $SUDO tee "/etc/systemd/system/${SERVICE_NAME}.service" >/dev/null <<EOF
[Unit]
Description=Academik School Diary (Express + SQLite)
After=network.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
EnvironmentFile=$APP_DIR/.env
ExecStart=$EXEC_CMD
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

  $SUDO systemctl daemon-reload
  $SUDO systemctl enable "$SERVICE_NAME" >/dev/null
  $SUDO systemctl restart "$SERVICE_NAME"
  echo "      Служба $SERVICE_NAME запущена."
else
  echo "[5/5] Служба systemd не настроена — запуск вручную:"
  echo "      cd $APP_DIR && NODE_ENV=production npm start"
fi

if [[ "${DO_UFW,,}" == "y" ]] && command -v ufw >/dev/null 2>&1; then
  $SUDO ufw allow "${APP_PORT}/tcp" >/dev/null
  echo "      Порт $APP_PORT открыт в UFW."
fi

echo ""
echo "============================================================"
echo " Готово! Дневник установлен и работает."
echo " Адрес:       http://localhost:${APP_PORT}"
echo " База SQLite: $APP_DIR/${DB_PATH#./}"
echo ""
echo " Управление службой:"
echo "   Статус:      sudo systemctl status $SERVICE_NAME"
echo "   Логи:        sudo journalctl -u $SERVICE_NAME -f"
echo "   Перезапуск:  sudo systemctl restart $SERVICE_NAME"
echo "============================================================"
