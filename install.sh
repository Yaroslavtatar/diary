#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Академик — Единый скрипт установки, настройки, обновления и удаления (Ubuntu)
# Использование:
#   ./install.sh                         Интерактивное меню управления
#   ./install.sh install                 Быстрая/расширенная установка
#   ./install.sh update                  Обновить с GitHub (main)
#   ./install.sh update файл.zip         Обновить из локального ZIP или .tar.gz
#   ./install.sh update --url <URL>      Обновить из архива по прямой ссылке
#   ./install.sh config                  Меню настроек (домен, порт, пароль, бэкапы)
#   ./install.sh status                  Статус службы и проверка /api/health
#   ./install.sh logs                    Логи сервера
#   ./install.sh uninstall               Полное удаление (деинсталляция)
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_NAME="academik-diary"
RUN_USER="${SUDO_USER:-${USER:-$(id -un)}}"
DEFAULT_GITHUB_TARBALL="https://github.com/Yaroslavtatar/diary/archive/refs/heads/main.tar.gz"

if [[ "$EUID" -eq 0 ]]; then
  SUDO=""
else
  SUDO="sudo"
fi

# ------------------------------------------------------------------------------
# Вспомогательные функции работы с .env, бэкапами и состоянием
# ------------------------------------------------------------------------------
load_env_defaults() {
  APP_PORT="3000"
  DB_PATH="./data/diary.db"
  APP_URL_VAL=""
  PRICE_PASS_VAL=""

  if [[ -f "$APP_DIR/.env" ]]; then
    sed -i '/^NODE_ENV=/d' "$APP_DIR/.env" 2>/dev/null || true
    local v
    v="$(grep -E '^PORT=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
    [[ -n "$v" ]] && APP_PORT="$v"
    v="$(grep -E '^SQLITE_DB_PATH=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
    [[ -n "$v" ]] && DB_PATH="$v"
    v="$(grep -E '^APP_URL=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
    [[ -n "$v" ]] && APP_URL_VAL="$v"
    v="$(grep -E '^PRICE_SETTINGS_PASSWORD=' "$APP_DIR/.env" | tail -n1 | cut -d= -f2- | tr -d '"' | xargs || true)"
    [[ -n "$v" ]] && PRICE_PASS_VAL="$v"
  fi
  ABS_DB_PATH="$APP_DIR/${DB_PATH#./}"
}

write_env_file() {
  mkdir -p "$(dirname "$ABS_DB_PATH")"
  local tmp_env
  tmp_env="$(mktemp)"
  {
    echo "PORT=$APP_PORT"
    echo "SQLITE_DB_PATH=$DB_PATH"
    if [[ -n "$APP_URL_VAL" ]]; then
      echo "APP_URL=$APP_URL_VAL"
    fi
    if [[ -n "$PRICE_PASS_VAL" ]]; then
      echo "PRICE_SETTINGS_PASSWORD=$PRICE_PASS_VAL"
    fi
  } > "$tmp_env"
  mv "$tmp_env" "$APP_DIR/.env"
}

has_systemd() {
  command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]
}

service_exists() {
  has_systemd && systemctl list-unit-files 2>/dev/null | grep -q "^${SERVICE_NAME}.service"
}

service_is_active() {
  has_systemd && systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null
}

backup_sqlite() {
  load_env_defaults
  if [[ -f "$ABS_DB_PATH" ]]; then
    local backup_dir="$APP_DIR/data/backups"
    mkdir -p "$backup_dir"
    local backup_file="$backup_dir/diary-$(date +%Y%m%d-%H%M%S).db"
    if command -v sqlite3 >/dev/null 2>&1; then
      sqlite3 "$ABS_DB_PATH" ".backup '$backup_file'"
    else
      cp "$ABS_DB_PATH" "$backup_file"
    fi
    ls -1t "$backup_dir"/diary-*.db 2>/dev/null | tail -n +16 | xargs -r rm -f --
    echo "[OK] Резервная копия SQLite: $backup_file"
  else
    echo "[i] Файл SQLite ещё не создан — будет инициализирован при первом запуске."
  fi
}

wait_health() {
  load_env_defaults
  local ok="0"
  for _ in $(seq 1 15); do
    if curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/tmp/academik-health.json 2>/dev/null; then
      ok="1"
      break
    fi
    sleep 1
  done
  if [[ "$ok" == "1" ]]; then
    echo "[OK] Сервер отвечает на порту ${APP_PORT}: $(cat /tmp/academik-health.json)"
    rm -f /tmp/academik-health.json
  else
    echo "[!] Сервер не успел ответить за 15с. Проверь логи: sudo journalctl -u $SERVICE_NAME -n 40"
  fi
}

ensure_node_available() {
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "[!] Node.js или npm не найдены в PATH."
    echo "    Установи Node.js 20+ (или 22 LTS) и повтори запуск."
    exit 1
  fi
  NODE_BIN="$(command -v node)"
  NODE_VER="$(node -v)"
  NODE_MAJOR="$(echo "$NODE_VER" | sed 's/^v//' | cut -d. -f1)"
}

install_missing_sys_deps() {
  local need_nginx="${1:-0}"
  local need_ssl="${2:-0}"
  local missing=()

  command -v g++ >/dev/null 2>&1 || missing+=("build-essential")
  command -v make >/dev/null 2>&1 || missing+=("make")
  command -v python3 >/dev/null 2>&1 || missing+=("python3")
  command -v sqlite3 >/dev/null 2>&1 || missing+=("sqlite3")
  command -v curl >/dev/null 2>&1 || missing+=("curl")

  if [[ "$need_nginx" == "1" ]] && ! command -v nginx >/dev/null 2>&1; then
    missing+=("nginx")
  fi
  if [[ "$need_ssl" == "1" ]] && ! command -v certbot >/dev/null 2>&1; then
    missing+=("certbot" "python3-certbot-nginx")
  fi

  if [[ "${#missing[@]}" -gt 0 ]]; then
    echo "[*] Установка системных пакетов: ${missing[*]}..."
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq
    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}"
  else
    echo "[OK] Нужные системные пакеты уже установлены."
  fi
}

setup_systemd_service() {
  ensure_node_available
  if ! has_systemd; then
    echo "[!] systemd не обнаружен в системе — пропуск настройки службы."
    return 0
  fi

  local exec_cmd
  if [[ "$NODE_MAJOR" -ge 22 ]]; then
    exec_cmd="$NODE_BIN $APP_DIR/server.ts"
  else
    exec_cmd="$APP_DIR/node_modules/.bin/tsx $APP_DIR/server.ts"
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
ExecStart=$exec_cmd
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

  $SUDO systemctl daemon-reload
  $SUDO systemctl enable "$SERVICE_NAME" >/dev/null
  $SUDO systemctl restart "$SERVICE_NAME"
  echo "[OK] Служба $SERVICE_NAME настроена и перезапущена."
}

configure_nginx_domain() {
  local domain="$1"
  local do_ssl="${2:-y}"
  local ssl_email="${3:-}"
  load_env_defaults

  if [[ -z "$domain" ]]; then
    echo "[!] Домен не указан."
    return 1
  fi

  install_missing_sys_deps 1 "$([[ "${do_ssl,,}" == "y" ]] && echo 1 || echo 0)"

  local nginx_conf="/etc/nginx/sites-available/$SERVICE_NAME"
  $SUDO tee "$nginx_conf" >/dev/null <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;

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

  $SUDO ln -sf "$nginx_conf" "/etc/nginx/sites-enabled/$SERVICE_NAME"
  $SUDO nginx -t
  $SUDO systemctl enable nginx >/dev/null 2>&1 || true
  $SUDO systemctl restart nginx

  if command -v ufw >/dev/null 2>&1 && $SUDO ufw status 2>/dev/null | grep -q "Status: active"; then
    $SUDO ufw allow 'Nginx Full' >/dev/null 2>&1 || ($SUDO ufw allow 80/tcp >/dev/null && $SUDO ufw allow 443/tcp >/dev/null)
  fi

  if [[ "${do_ssl,,}" == "y" ]] && command -v certbot >/dev/null 2>&1; then
    echo "[*] Выпуск SSL-сертификата Let's Encrypt для $domain..."
    if [[ -n "$ssl_email" ]]; then
      if $SUDO certbot --nginx -d "$domain" --non-interactive --agree-tos -m "$ssl_email" --redirect; then
        APP_URL_VAL="https://$domain"
      else
        echo "[!] Не удалось выпустить SSL автоматически (проверь DNS A-запись домена)."
        APP_URL_VAL="http://$domain"
      fi
    else
      if $SUDO certbot --nginx -d "$domain" --non-interactive --agree-tos --register-unsafely-without-email --redirect; then
        APP_URL_VAL="https://$domain"
      else
        echo "[!] Не удалось выпустить SSL автоматически (проверь DNS A-запись домена)."
        APP_URL_VAL="http://$domain"
      fi
    fi
  else
    APP_URL_VAL="http://$domain"
  fi
  write_env_file
}

# ------------------------------------------------------------------------------
# 1. Установка / Переустановка
# ------------------------------------------------------------------------------
action_install() {
  ensure_node_available
  load_env_defaults

  echo ""
  echo "============================================================"
  echo "  Академик — Установка дневника (Ubuntu + SQLite)"
  echo "  Node.js: $NODE_VER | Каталог: $APP_DIR"
  echo "============================================================"
  echo ""
  echo "Выбери режим установки:"
  echo "  1) Быстрая установка (порт 3000, SQLite, опциональный домен + HTTPS)"
  echo "  2) Расширенная настройка (свой порт, путь к БД, пароль админки, UFW)"
  echo ""
  read -r -p "Твой выбор [1]: " install_mode
  install_mode="${install_mode:-1}"

  local domain="" do_ssl="n" ssl_email="" do_sys="y" do_build="y" do_systemd="y" do_ufw="n"

  echo ""
  read -r -p "Домен для дневника (например cp.uwus.ru, Enter — без домена): " domain
  domain="$(echo "${domain:-}" | xargs)"

  if [[ -n "$domain" ]]; then
    read -r -p "Выпустить бесплатный HTTPS-сертификат (Let's Encrypt)? [Y/n]: " do_ssl
    do_ssl="${do_ssl:-y}"
    if [[ "${do_ssl,,}" == "y" ]]; then
      read -r -p "Email для Let's Encrypt (Enter — пропустить): " ssl_email
      ssl_email="$(echo "${ssl_email:-}" | xargs)"
    fi
  fi

  if [[ "$install_mode" == "2" ]]; then
    echo ""
    read -r -p "Порт сервера [${APP_PORT}]: " input_port
    APP_PORT="${input_port:-$APP_PORT}"

    read -r -p "Путь к базе SQLite [${DB_PATH}]: " input_db
    DB_PATH="${input_db:-$DB_PATH}"
    ABS_DB_PATH="$APP_DIR/${DB_PATH#./}"

    read -r -p "Пароль админки (Enter — оставить по умолчанию crytek): " input_pass
    if [[ -n "$input_pass" ]]; then
      PRICE_PASS_VAL="$input_pass"
    fi

    read -r -p "Установить недостающие системные пакеты (build-essential, python3, sqlite3)? [Y/n]: " do_sys
    do_sys="${do_sys:-y}"

    read -r -p "Собрать фронтенд (vite build)? [Y/n]: " do_build
    do_build="${do_build:-y}"

    read -r -p "Настроить автозапуск systemd? [Y/n]: " do_systemd
    do_systemd="${do_systemd:-y}"

    if command -v ufw >/dev/null 2>&1; then
      read -r -p "Открыть порты в UFW? [y/N]: " do_ufw
      do_ufw="${do_ufw:-n}"
    fi
  fi

  echo ""
  if [[ "${do_sys,,}" == "y" ]]; then
    install_missing_sys_deps \
      "$([[ -n "$domain" ]] && echo 1 || echo 0)" \
      "$([[ -n "$domain" && "${do_ssl,,}" == "y" ]] && echo 1 || echo 0)"
  fi

  if [[ -n "$domain" ]]; then
    APP_URL_VAL="$([[ "${do_ssl,,}" == "y" ]] && echo "https://$domain" || echo "http://$domain")"
  fi
  write_env_file
  echo "[OK] Файл .env и каталог SQLite готовы."

  cd "$APP_DIR"
  echo "[*] Установка npm-зависимостей..."
  npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps

  if [[ "${do_build,,}" == "y" ]]; then
    echo "[*] Сборка фронтенда..."
    rm -rf "$APP_DIR/dist"
    env -u NODE_ENV npm run build
  fi

  if [[ "${do_systemd,,}" == "y" ]]; then
    setup_systemd_service
  fi

  if [[ -n "$domain" ]]; then
    configure_nginx_domain "$domain" "$do_ssl" "$ssl_email"
  fi

  if [[ "${do_ufw,,}" == "y" ]] && command -v ufw >/dev/null 2>&1; then
    if [[ -n "$domain" ]]; then
      $SUDO ufw allow 'Nginx Full' >/dev/null 2>&1 || ($SUDO ufw allow 80/tcp >/dev/null && $SUDO ufw allow 443/tcp >/dev/null)
    else
      $SUDO ufw allow "${APP_PORT}/tcp" >/dev/null
    fi
    echo "[OK] Правила UFW обновлены."
  fi

  chmod +x "$APP_DIR/install.sh" 2>/dev/null || true
  wait_health

  echo ""
  echo "============================================================"
  echo " Готово! Академик установлен."
  echo " Адрес:       ${APP_URL_VAL:-http://localhost:${APP_PORT}}"
  echo " База SQLite: $ABS_DB_PATH"
  echo " Меню:        ./install.sh"
  echo "============================================================"
}

# ------------------------------------------------------------------------------
# 2. Обновление (GitHub / ZIP / TAR.GZ / URL)
# ------------------------------------------------------------------------------
sync_from_dir() {
  local src_dir="$1"
  local entry_count
  entry_count="$(find "$src_dir" -mindepth 1 -maxdepth 1 | wc -l | xargs)"
  if [[ "$entry_count" == "1" ]]; then
    local only_entry
    only_entry="$(find "$src_dir" -mindepth 1 -maxdepth 1)"
    if [[ -d "$only_entry" ]]; then
      src_dir="$only_entry"
    fi
  fi

  if command -v rsync >/dev/null 2>&1; then
    rsync -a \
      --exclude='data/' \
      --exclude='.env' \
      --exclude='.git/' \
      --exclude='node_modules/' \
      --exclude='dist/' \
      "$src_dir"/ "$APP_DIR"/
  else
    python3 - "$src_dir" "$APP_DIR" <<'PY'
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
  local archive_path="$1"
  local tmp_dir
  tmp_dir="$(mktemp -d)"

  case "${archive_path,,}" in
    *.zip)
      python3 - "$archive_path" "$tmp_dir" <<'PY'
import os, sys, zipfile
archive_path, dest_dir = sys.argv[1], os.path.realpath(sys.argv[2])
with zipfile.ZipFile(archive_path, 'r') as zf:
    for info in zf.infolist():
        if info.is_dir():
            continue
        if (info.external_attr >> 16) & 0o170000 == 0o120000:
            raise SystemExit(f'Refusing symlink in zip: {info.filename}')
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
      tar -xzf "$archive_path" -C "$tmp_dir"
      ;;
    *)
      rm -rf "$tmp_dir"
      echo "[!] Нужен архив .zip или .tar.gz: $archive_path"
      return 1
      ;;
  esac

  sync_from_dir "$tmp_dir"
  rm -rf "$tmp_dir"
}

action_update() {
  local source_arg=""
  local custom_url=""
  local force_install="0"

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --url)
        custom_url="${2:-}"
        shift 2
        ;;
      --force-install)
        force_install="1"
        shift
        ;;
      *)
        source_arg="$1"
        shift
        ;;
    esac
  done

  ensure_node_available
  load_env_defaults
  cd "$APP_DIR"

  echo ""
  echo "============================================================"
  echo "  Академик — Обновление (база SQLite и .env сохраняются)"
  echo "============================================================"

  backup_sqlite

  local pkg_before=""
  [[ -f "$APP_DIR/package.json" ]] && pkg_before="$(sha256sum "$APP_DIR/package.json" | awk '{print $1}')"

  if [[ -n "$source_arg" ]]; then
    if [[ ! -f "$source_arg" ]]; then
      echo "[!] Архив не найден: $source_arg"
      exit 1
    fi
    echo "[*] Распаковка локального архива: $source_arg"
    extract_archive_and_sync "$source_arg"
  elif [[ -n "$custom_url" ]]; then
    echo "[*] Скачивание архива: $custom_url"
    local tmp_dl dl_ext="tar.gz"
    tmp_dl="$(mktemp -d)"
    [[ "${custom_url,,}" == *.zip* ]] && dl_ext="zip"
    curl -fsSL "$custom_url" -o "$tmp_dl/update.$dl_ext"
    extract_archive_and_sync "$tmp_dl/update.$dl_ext"
    rm -rf "$tmp_dl"
  elif [[ -d "$APP_DIR/.git" ]] && command -v git >/dev/null 2>&1; then
    echo "[*] Синхронизация с GitHub (origin/main)..."
    git fetch --depth 1 origin main
    git reset --hard origin/main
  else
    echo "[*] Скачивание свежего архива из GitHub (main)..."
    local tmp_dl
    tmp_dl="$(mktemp -d)"
    curl -fsSL "$DEFAULT_GITHUB_TARBALL" -o "$tmp_dl/main.tar.gz"
    extract_archive_and_sync "$tmp_dl/main.tar.gz"
    rm -rf "$tmp_dl"
  fi

  chmod +x "$APP_DIR/install.sh" 2>/dev/null || true

  local pkg_after=""
  [[ -f "$APP_DIR/package.json" ]] && pkg_after="$(sha256sum "$APP_DIR/package.json" | awk '{print $1}')"

  if [[ "$force_install" == "1" ]] || [[ ! -d "$APP_DIR/node_modules" ]] || [[ "$pkg_before" != "$pkg_after" ]]; then
    echo "[*] Обновление npm-зависимостей..."
    npm install --no-audit --no-fund --prefer-offline || npm install --no-audit --no-fund --legacy-peer-deps
  else
    echo "[OK] Зависимости не изменились — быстрый пропуск npm install."
  fi

  echo "[*] Чистая сборка фронтенда (vite build)..."
  rm -rf "$APP_DIR/dist"
  env -u NODE_ENV npm run build

  if service_exists; then
    echo "[*] Перезапуск службы $SERVICE_NAME..."
    $SUDO systemctl restart "$SERVICE_NAME"
    if has_systemd && systemctl is-active --quiet nginx 2>/dev/null; then
      $SUDO systemctl reload nginx >/dev/null 2>&1 || true
    fi
    wait_health
  else
    echo "[i] Служба $SERVICE_NAME не установлена. Запусти вручную: NODE_ENV=production npm start"
  fi
}

action_update_menu() {
  echo ""
  echo "Как обновить сервер?"
  echo "  1) С GitHub (Yaroslavtatar/diary, ветка main)"
  echo "  2) Из локального ZIP / TAR.GZ файла (например, скачанного из AI Studio)"
  echo "  3) По прямой ссылке (--url)"
  echo "  0) Назад"
  read -r -p "Выбор [1]: " u_choice
  u_choice="${u_choice:-1}"

  case "$u_choice" in
    1) action_update ;;
    2)
      read -r -p "Укажи путь к файлу (.zip или .tar.gz): " zip_path
      zip_path="$(echo "${zip_path:-}" | xargs)"
      [[ -n "$zip_path" ]] && action_update "$zip_path"
      ;;
    3)
      read -r -p "Вставь URL архива: " url_path
      url_path="$(echo "${url_path:-}" | xargs)"
      [[ -n "$url_path" ]] && action_update --url "$url_path"
      ;;
    0) return 0 ;;
    *) echo "[!] Неверный выбор." ;;
  esac
}

# ------------------------------------------------------------------------------
# 3. Настройки и обслуживание
# ------------------------------------------------------------------------------
action_config_menu() {
  while true; do
    load_env_defaults
    echo ""
    echo "============================================================"
    echo "  Настройки сервера Академик"
    echo "  Порт: $APP_PORT | URL: ${APP_URL_VAL:-localhost:$APP_PORT}"
    echo "  БД:   $ABS_DB_PATH"
    echo "  Пароль админки: $([[ -n "$PRICE_PASS_VAL" ]] && echo "свой (.env)" || echo "по умолчанию (crytek)")"
    echo "============================================================"
    echo "  1) Настроить домен + HTTPS (Nginx и Let's Encrypt)"
    echo "  2) Изменить порт сервера (сейчас $APP_PORT)"
    echo "  3) Задать/сменить пароль админки (цены и обновления)"
    echo "  4) Создать резервную копию SQLite сейчас"
    echo "  5) Восстановить SQLite из резервной копии"
    echo "  6) Перезапустить сервер и проверить статус"
    echo "  7) Показать последние 50 строк логов"
    echo "  0) Назад в главное меню"
    read -r -p "Выбор: " c_choice

    case "$c_choice" in
      1)
        read -r -p "Домен (например cp.uwus.ru): " dom
        dom="$(echo "${dom:-}" | xargs)"
        if [[ -n "$dom" ]]; then
          read -r -p "Выпустить HTTPS-сертификат Let's Encrypt? [Y/n]: " ssl
          ssl="${ssl:-y}"
          local em=""
          if [[ "${ssl,,}" == "y" ]]; then
            read -r -p "Email (Enter — пропустить): " em
            em="$(echo "${em:-}" | xargs)"
          fi
          configure_nginx_domain "$dom" "$ssl" "$em"
        fi
        ;;
      2)
        read -r -p "Новый порт [${APP_PORT}]: " np
        np="$(echo "${np:-}" | xargs)"
        if [[ "$np" =~ ^[0-9]+$ ]] && [[ "$np" -ge 80 ]] && [[ "$np" -le 65535 ]]; then
          APP_PORT="$np"
          write_env_file
          if [[ -f "/etc/nginx/sites-available/$SERVICE_NAME" ]]; then
            $SUDO sed -i -E "s|proxy_pass http://127\.0\.0\.1:[0-9]+;|proxy_pass http://127.0.0.1:${APP_PORT};|" "/etc/nginx/sites-available/$SERVICE_NAME"
            $SUDO nginx -t && $SUDO systemctl reload nginx
          fi
          service_exists && $SUDO systemctl restart "$SERVICE_NAME" && wait_health
        else
          echo "[!] Некорректный номер порта."
        fi
        ;;
      3)
        read -r -p "Новый пароль (пусто — сбросить на crytek): " new_pass
        PRICE_PASS_VAL="$(echo "${new_pass:-}" | xargs)"
        write_env_file
        echo "[OK] Пароль обновлён в .env."
        service_exists && $SUDO systemctl restart "$SERVICE_NAME"
        ;;
      4)
        backup_sqlite
        ;;
      5)
        local backup_dir="$APP_DIR/data/backups"
        if [[ ! -d "$backup_dir" ]] || [[ -z "$(ls -A "$backup_dir"/diary-*.db 2>/dev/null || true)" ]]; then
          echo "[i] Резервных копий в $backup_dir пока нет."
        else
          echo "Доступные копии:"
          ls -1t "$backup_dir"/diary-*.db | nl -w2 -s') '
          read -r -p "Введи полный путь к файлу для восстановления: " bfile
          bfile="$(echo "${bfile:-}" | xargs)"
          if [[ -f "$bfile" ]]; then
            service_exists && $SUDO systemctl stop "$SERVICE_NAME"
            backup_sqlite
            cp "$bfile" "$ABS_DB_PATH"
            rm -f "${ABS_DB_PATH}-wal" "${ABS_DB_PATH}-shm"
            service_exists && $SUDO systemctl start "$SERVICE_NAME" && wait_health
            echo "[OK] База восстановлена."
          else
            echo "[!] Файл не найден."
          fi
        fi
        ;;
      6)
        if service_exists; then
          $SUDO systemctl restart "$SERVICE_NAME"
          wait_health
          $SUDO systemctl --no-pager --lines=6 status "$SERVICE_NAME" || true
        else
          echo "[i] Служба $SERVICE_NAME не установлена."
        fi
        ;;
      7)
        if service_exists; then
          $SUDO journalctl -u "$SERVICE_NAME" -n 50 --no-pager
        else
          echo "[i] Служба $SERVICE_NAME не установлена."
        fi
        ;;
      0) return 0 ;;
      *) echo "[!] Неверный выбор." ;;
    esac
  done
}

# ------------------------------------------------------------------------------
# 4. Деинсталляция (полное удаление)
# ------------------------------------------------------------------------------
action_uninstall() {
  load_env_defaults
  echo ""
  echo "============================================================"
  echo "  Академик — Удаление (деинсталляция)"
  echo "============================================================"
  echo "Будет выполнено:"
  echo "  - Остановка и удаление службы systemd ($SERVICE_NAME)"
  echo "  - Удаление конфигурации Nginx ($SERVICE_NAME)"
  echo "  - Опционально: удаление базы данных SQLite, .env и сборки"
  echo ""
  read -r -p "Точно удалить службу и конфиги сервера? [y/N]: " confirm_un
  if [[ "${confirm_un,,}" != "y" ]]; then
    echo "Отменено."
    return 0
  fi

  if has_systemd; then
    if systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
      $SUDO systemctl stop "$SERVICE_NAME"
    fi
    if systemctl is-enabled --quiet "$SERVICE_NAME" 2>/dev/null; then
      $SUDO systemctl disable "$SERVICE_NAME" >/dev/null
    fi
    if [[ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]]; then
      $SUDO rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
      $SUDO systemctl daemon-reload
      echo "[OK] Служба systemd удалена."
    fi
  fi

  if [[ -L "/etc/nginx/sites-enabled/$SERVICE_NAME" ]] || [[ -f "/etc/nginx/sites-available/$SERVICE_NAME" ]]; then
    $SUDO rm -f "/etc/nginx/sites-enabled/$SERVICE_NAME" "/etc/nginx/sites-available/$SERVICE_NAME"
    if command -v nginx >/dev/null 2>&1 && nginx -t >/dev/null 2>&1; then
      $SUDO systemctl reload nginx >/dev/null 2>&1 || true
    fi
    echo "[OK] Конфигурация Nginx удалена."
  fi

  read -r -p "Удалить также базу SQLite (data/), .env, dist/ и node_modules/? [y/N]: " wipe_data
  if [[ "${wipe_data,,}" == "y" ]]; then
    rm -rf "$APP_DIR/data" "$APP_DIR/.env" "$APP_DIR/dist" "$APP_DIR/node_modules"
    echo "[OK] Данные, база SQLite и сборка удалены."
  else
    echo "[OK] База данных (data/) и .env сохранены."
  fi

  read -r -p "Удалить весь каталог проекта ($APP_DIR)? [y/N]: " wipe_all
  if [[ "${wipe_all,,}" == "y" ]]; then
    local parent_dir
    parent_dir="$(dirname "$APP_DIR")"
    cd "$parent_dir"
    rm -rf "$APP_DIR"
    echo "[OK] Каталог $APP_DIR полностью удалён."
    exit 0
  fi
}

action_status() {
  load_env_defaults
  echo "Каталог: $APP_DIR"
  echo "Порт:    $APP_PORT | URL: ${APP_URL_VAL:-http://localhost:$APP_PORT}"
  echo "SQLite:  $ABS_DB_PATH ($([[ -f "$ABS_DB_PATH" ]] && du -h "$ABS_DB_PATH" | awk '{print $1}' || echo 'не создана'))"
  if service_exists; then
    $SUDO systemctl --no-pager --lines=8 status "$SERVICE_NAME" || true
  else
    echo "Служба $SERVICE_NAME не установлена."
  fi
  curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" 2>/dev/null && echo "" || echo "Сервер не отвечает на порту $APP_PORT."
}

# ------------------------------------------------------------------------------
# Главное меню и разбор аргументов
# ------------------------------------------------------------------------------
main_menu() {
  while true; do
    load_env_defaults
    local svc_state="не установлена"
    if service_is_active; then
      svc_state="работает (порт $APP_PORT)"
    elif service_exists; then
      svc_state="остановлена"
    fi

    echo ""
    echo "============================================================"
    echo "  Академик — Управление сервером"
    echo "  Служба: $svc_state"
    echo "  Адрес:  ${APP_URL_VAL:-http://localhost:$APP_PORT}"
    echo "============================================================"
    echo "  1) Установить / Переустановить"
    echo "  2) Обновить сайт (GitHub / ZIP / URL)"
    echo "  3) Настройки и обслуживание (домен, порт, пароль, бэкапы)"
    echo "  4) Статус и проверка здоровья"
    echo "  5) Полное удаление (деинсталляция)"
    echo "  0) Выход"
    read -r -p "Выбор: " m_choice

    case "$m_choice" in
      1) action_install ;;
      2) action_update_menu ;;
      3) action_config_menu ;;
      4) action_status ;;
      5) action_uninstall ;;
      0) exit 0 ;;
      *) echo "[!] Выбери пункт от 0 до 5." ;;
    esac
  done
}

case "${1:-}" in
  "")
    main_menu
    ;;
  install)
    action_install
    ;;
  update)
    shift
    action_update "$@"
    ;;
  config|settings)
    action_config_menu
    ;;
  status)
    action_status
    ;;
  logs)
    $SUDO journalctl -u "$SERVICE_NAME" -f
    ;;
  uninstall|remove)
    action_uninstall
    ;;
  -h|--help|help)
    sed -n '5,14p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    ;;
  *)
    echo "[!] Неизвестная команда: $1"
    echo "    Используй: ./install.sh [install|update|config|status|logs|uninstall]"
    exit 1
    ;;
esac
