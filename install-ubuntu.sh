#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Академик — Интерактивный и быстрый установщик на Ubuntu (Node.js уже стоит)
# Запуск: chmod +x install-ubuntu.sh && ./install-ubuntu.sh
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="academik-diary"
RUN_USER="${SUDO_USER:-$USER}"

if [[ "${1:-}" == "--update" ]] && [[ -f "$APP_DIR/update-ubuntu.sh" ]]; then
  exec bash "$APP_DIR/update-ubuntu.sh"
fi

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

# 1. Проверяем предустановленный Node.js и npm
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
echo "  1) Быстрая установка (порт 3000, SQLite, опциональный домен + HTTPS)"
echo "  2) Расширенная настройка (свой порт, путь к БД, выбор шагов)"
echo ""
read -r -p "Твой выбор [1]: " INSTALL_MODE
INSTALL_MODE="${INSTALL_MODE:-1}"

APP_PORT="3000"
DB_PATH="./data/diary.db"
DOMAIN=""
DO_SSL="n"
SSL_EMAIL=""
DO_SYS_DEPS="y"
DO_BUILD="y"
DO_SYSTEMD="y"
DO_UFW="n"

echo ""
read -r -p "Домен для дневника (например diary.site.ru, Enter — без домена): " INPUT_DOMAIN
DOMAIN="$(echo "${INPUT_DOMAIN:-}" | xargs)"

if [[ -n "$DOMAIN" ]]; then
  read -r -p "Выпустить бесплатный HTTPS-сертификат (Let's Encrypt)? [Y/n]: " INPUT_SSL
  DO_SSL="${INPUT_SSL:-y}"
  if [[ "${DO_SSL,,}" == "y" ]]; then
    read -r -p "Email для Let's Encrypt (Enter — пропустить): " INPUT_EMAIL
    SSL_EMAIL="$(echo "${INPUT_EMAIL:-}" | xargs)"
  fi
fi

if [[ "$INSTALL_MODE" == "2" ]]; then
  echo ""
  read -r -p "Порт локального сервера [3000]: " INPUT_PORT
  APP_PORT="${INPUT_PORT:-3000}"

  read -r -p "Путь к базе SQLite [./data/diary.db]: " INPUT_DB
  DB_PATH="${INPUT_DB:-./data/diary.db}"

  read -r -p "Доставить недостающие пакеты сборки (build-essential, python3, sqlite3)? [Y/n]: " INPUT_SYS
  DO_SYS_DEPS="${INPUT_SYS:-y}"

  read -r -p "Выполнить сборку фронтенда (npm run build)? [Y/n]: " INPUT_BUILD
  DO_BUILD="${INPUT_BUILD:-y}"

  read -r -p "Настроить автозапуск через systemd? [Y/n]: " INPUT_SYS_SVC
  DO_SYSTEMD="${INPUT_SYS_SVC:-y}"

  if command -v ufw >/dev/null 2>&1; then
    read -r -p "Открыть порты в UFW? [y/N]: " INPUT_UFW
    DO_UFW="${INPUT_UFW:-n}"
  fi
fi

echo ""
echo "--- Старт установки ---"

# 3. Установка только недостающих системных пакетов (без Node.js)
if [[ "${DO_SYS_DEPS,,}" == "y" ]]; then
  MISSING_PKGS=()
  command -v g++ >/dev/null 2>&1 || MISSING_PKGS+=("build-essential")
  command -v make >/dev/null 2>&1 || MISSING_PKGS+=("make")
  command -v python3 >/dev/null 2>&1 || MISSING_PKGS+=("python3")
  command -v sqlite3 >/dev/null 2>&1 || MISSING_PKGS+=("sqlite3")

  if [[ -n "$DOMAIN" ]] && ! command -v nginx >/dev/null 2>&1; then
    MISSING_PKGS+=("nginx")
  fi
  if [[ -n "$DOMAIN" ]] && [[ "${DO_SSL,,}" == "y" ]] && ! command -v certbot >/dev/null 2>&1; then
    MISSING_PKGS+=("certbot" "python3-certbot-nginx")
  fi

  if [[ "${#MISSING_PKGS[@]}" -gt 0 ]]; then
    echo "[1/6] Установка недостающих пакетов: ${MISSING_PKGS[*]}..."
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${MISSING_PKGS[@]}"
  else
    echo "[1/6] Все нужные системные пакеты уже установлены — пропуск."
  fi
else
  echo "[1/6] Установка системных пакетов пропущена."
fi

# 4. Подготовка .env (ВАЖНО: без NODE_ENV=production, чтобы не ломать Vite build)
echo "[2/6] Подготовка .env и каталога базы SQLite..."
DB_ABS_DIR="$APP_DIR/$(dirname "$DB_PATH")"
mkdir -p "$DB_ABS_DIR"
cat > "$APP_DIR/.env" <<EOF
PORT=$APP_PORT
SQLITE_DB_PATH=$DB_PATH
EOF
if [[ -n "$DOMAIN" ]]; then
  echo "APP_URL=https://$DOMAIN" >> "$APP_DIR/.env"
fi

# 5. Быстрая установка npm-зависимостей
echo "[3/6] Быстрая установка npm-зависимостей..."
cd "$APP_DIR"
npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps

# 6. Сборка фронтенда (сброс NODE_ENV если был в окружении shell)
if [[ "${DO_BUILD,,}" == "y" ]]; then
  echo "[4/6] Сборка фронтенда (vite build)..."
  env -u NODE_ENV npm run build
else
  echo "[4/6] Сборка фронтенда пропущена."
fi

# 7. Настройка systemd (здесь задаём NODE_ENV=production только для запуска сервера)
if [[ "${DO_SYSTEMD,,}" == "y" ]] && command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
  echo "[5/6] Настройка службы systemd ($SERVICE_NAME)..."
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
  echo "[5/6] Служба systemd не настроена — ручной запуск:"
  echo "      cd $APP_DIR && NODE_ENV=production npm start"
fi

# 8. Настройка домена (Nginx + Let's Encrypt SSL)
if [[ -n "$DOMAIN" ]]; then
  echo "[6/6] Настройка Nginx для домена $DOMAIN..."
  NGINX_CONF="/etc/nginx/sites-available/$SERVICE_NAME"
  $SUDO tee "$NGINX_CONF" >/dev/null <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_read_timeout 180s;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

  $SUDO ln -sf "$NGINX_CONF" "/etc/nginx/sites-enabled/$SERVICE_NAME"
  $SUDO nginx -t
  $SUDO systemctl enable nginx >/dev/null 2>&1 || true
  $SUDO systemctl restart nginx

  if command -v ufw >/dev/null 2>&1 && $SUDO ufw status 2>/dev/null | grep -q "Status: active"; then
    $SUDO ufw allow 'Nginx Full' >/dev/null 2>&1 || ($SUDO ufw allow 80/tcp >/dev/null && $SUDO ufw allow 443/tcp >/dev/null)
  fi

  if [[ "${DO_SSL,,}" == "y" ]] && command -v certbot >/dev/null 2>&1; then
    echo "      Выпуск SSL-сертификата Let's Encrypt для $DOMAIN..."
    if [[ -n "$SSL_EMAIL" ]]; then
      $SUDO certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$SSL_EMAIL" --redirect || \
        echo "[!] Не удалось выпустить SSL автоматически (проверь DNS A-запись домена)."
    else
      $SUDO certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect || \
        echo "[!] Не удалось выпустить SSL автоматически (проверь DNS A-запись домена)."
    fi
  fi
else
  echo "[6/6] Домен не указан — пропуск настройки Nginx."
fi

if [[ "${DO_UFW,,}" == "y" ]] && command -v ufw >/dev/null 2>&1; then
  if [[ -n "$DOMAIN" ]]; then
    $SUDO ufw allow 'Nginx Full' >/dev/null 2>&1 || ($SUDO ufw allow 80/tcp >/dev/null && $SUDO ufw allow 443/tcp >/dev/null)
  else
    $SUDO ufw allow "${APP_PORT}/tcp" >/dev/null
  fi
  echo "      Правила UFW обновлены."
fi

chmod +x "$APP_DIR/update-ubuntu.sh" 2>/dev/null || true

echo ""
echo "============================================================"
echo " Готово! Дневник установлен и работает."
if [[ -n "$DOMAIN" ]]; then
  if [[ "${DO_SSL,,}" == "y" ]]; then
    echo " Адрес:       https://${DOMAIN}"
  else
    echo " Адрес:       http://${DOMAIN}"
  fi
else
  echo " Адрес:       http://localhost:${APP_PORT}"
fi
echo " База SQLite: $APP_DIR/${DB_PATH#./}"
echo ""
echo " Обновление проекта в 1 команду: ./update-ubuntu.sh"
echo " Статус службы:                  sudo systemctl status $SERVICE_NAME"
echo " Логи работы:                    sudo journalctl -u $SERVICE_NAME -f"
echo "============================================================"
