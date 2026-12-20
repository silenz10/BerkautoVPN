#!/bin/bash
cd ~/BerkautoVPN || exit 1

echo "========================================"
echo "🦅 BerkVPN - Локальная сборка с пингом"
echo "========================================"
echo ""

# 1. Запускаем сборку локально (с пингом!)
echo "⏳ Запуск node build.js..."
echo "   Параллельный пинг: 60 потоков"
echo "   Максимальный пинг: 700 мс"
echo ""
node build.js

if [ $? -ne 0 ]; then
    echo ""
    echo "❌ Ошибка при сборке! Проверь вывод выше."
    echo "Нажми любую клавишу, чтобы закрыть."
    read -n 1
    exit 1
fi

echo ""
echo "✅ Сборка завершена. Файлы обновлены:"
ls -lh auto-local.json auto-local.txt config.json 2>/dev/null
echo ""

# 2. Коммитим все локальные правки
echo "📦 Коммитим изменения..."
git add -A
if git diff --cached --quiet; then
    echo "ℹ️  Изменений нет, пушить нечего."
else
    git commit -m "Local build with ping - $(date '+%Y-%m-%d %H:%M')"
    echo "✅ Закоммичено"
fi

echo ""

# 3. Подтягиваем чужие изменения и пушим
echo "🔄 Синхронизация с GitHub..."
if git pull --rebase origin main; then
    git push
    echo ""
    echo "✅ Готово! GitHub Actions пересоберёт всё автоматически."
    open "https://github.com/silenz10/BerkautoVPN/actions"
else
    echo ""
    echo "⚠️  Конфликт при rebase."
    echo "Открой Терминал и выполни:"
    echo "  cd ~/BerkautoVPN"
    echo "  git rebase --continue"
fi

echo ""
echo "Нажми любую клавишу, чтобы закрыть."
read -n 1