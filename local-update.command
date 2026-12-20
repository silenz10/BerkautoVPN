#!/bin/bash
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
export HOME="/Users/alexberk"
cd /Users/alexberk/BerkautoVPN || exit 1
echo "🦅 BerkVPN - Локальная сборка"
/usr/local/bin/node build.js
if [ $? -ne 0 ]; then
  echo "Ошибка сборки"
  exit 1
fi
git add -A
git commit -m "Local update $(date '+%Y-%m-%d %H:%M')" || echo "Нет изменений"
git pull --rebase origin main
git push
echo "Готово."