#!/bin/bash
cd ~/BerkautoVPN || exit 1
echo "🦅 BerkVPN - Локальная сборка"
node build.js
if [ $? -ne 0 ]; then
  echo "Ошибка сборки"
  read -n 1
  exit 1
fi
git add -A
git commit -m "Local update $(date '+%Y-%m-%d %H:%M')" || echo "Нет изменений"
git pull --rebase origin main
git push
echo "Готово. Нажми любую клавишу, чтобы закрыть."
read -n 1