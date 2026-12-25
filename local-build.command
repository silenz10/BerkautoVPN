#!/bin/bash
cd "$(dirname "$0")"

echo "=== 0. git stash (если есть изменения) ==="
if ! git diff --quiet || ! git diff --cached --quiet; then
  git stash push -u -m "auto-stash-$(date +%s)"
  STASHED=1
fi

echo "=== 1. git pull --rebase ==="
git pull --rebase origin main
if [ $? -ne 0 ]; then
  echo "Конфликт при pull. Разрешите и запустите снова."
  read -n 1 -s -r -p "Нажмите клавишу..."
  exit 1
fi

if [ "$STASHED" = "1" ]; then
  echo "=== 1.5. git stash pop ==="
  git stash pop
  if [ $? -ne 0 ]; then
    echo "Конфликт при stash pop. Разрешите и запустите снова."
    read -n 1 -s -r -p "Нажмите клавишу..."
    exit 1
  fi
fi

echo "=== 2. BUILD_MODE=local node build.js ==="
BUILD_MODE=local node build.js
if [ $? -ne 0 ]; then
  echo "Сборка упала. Исправьте и запустите снова."
  read -n 1 -s -r -p "Нажмите клавишу..."
  exit 1
fi

echo "=== 3. git add / commit / push ==="
git add auto.json auto.txt local-extra.json raw-links.txt raw-links.json build.js local-build.command
if git diff --cached --quiet; then
  echo "Нечего коммитить."
else
  git commit -m "Local build: $(date '+%Y-%m-%d %H:%M:%S')"
  git push origin main
fi

echo "=== Готово ==="
read -n 1 -s -r -p "Нажмите клавишу..."