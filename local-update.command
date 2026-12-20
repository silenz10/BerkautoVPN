#!/bin/bash
cd ~/BerkautoVPN || exit 1

# 1. Коммитим все локальные правки
git add -A
if git diff --cached --quiet; then
  echo "Изменений нет, пушить нечего."
else
  git commit -m "Local update from Mac"
fi

# 2. Подтягиваем чужие изменения и пушим
if git pull --rebase origin main; then
  git push
  echo
  echo "Запушено. GitHub сейчас сам всё пересоберёт."
  open "https://github.com/ТВОЙ_ЛОГИН/BerkautoVPN/actions"
else
  echo
  echo "Конфликт при rebase. Открой терминал и сделай: git rebase --continue"
fi

echo
echo "Нажми любую клавишу, чтобы закрыть."
read -n 1