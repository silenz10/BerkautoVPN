#!/bin/bash
cd ~/BerkautoVPN || exit 1

# 1. Коммитим ВСЁ локальное, если есть что коммитить
git add -A
if git diff --cached --quiet; then
  echo "Нет изменений для коммита."
else
  git commit -m "Local update from Mac"
fi

# 2. Подтягиваем удалённое (rebase перенесёт твой коммит поверх)
if ! git pull --rebase origin main; then
  echo "Конфликт! Разреши его, затем: git rebase --continue"
  exit 1
fi

# 3. Собираем и пушим
node build.js
git add auto.json auto.txt
if git diff --cached --quiet; then
  echo "Сборка ничего не изменила."
else
  git commit -m "Rebuild auto.json/auto.txt"
fi
git push

echo "Готово. Нажми любую клавишу, чтобы закрыть."
read -n 1