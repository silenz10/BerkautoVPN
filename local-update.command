#!/bin/bash
cd ~/BerkautoVPN
git pull --rebase origin main
node build.js --local
git add auto-local.json auto-local.txt
git commit -m "Local update from Mac"
git push
echo "Готово. Нажми любую клавишу, чтобы закрыть."
read -n 1