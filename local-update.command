#!/bin/bash
cd ~/BerkautoVPN || exit 1
echo "🦅 BerkVPN - Локальная сборка"
node build.js
if [ $? -ne 0 ]; then echo "Ошибка"; read -n 1; exit 1; fi
git add auto-local.json auto-local.txt
git commit -m "Local update $(date '+%Y-%m-%d %H:%M')"
git pull --rebase origin main
git push
echo "Готово."
read -n 1