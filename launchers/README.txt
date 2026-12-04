Pulse Overlay — portable build
==============================

1. Запускайте "Pulse Overlay.cmd", а не .exe напрямую.
   Лаунчер добавляет --no-sandbox, необходимый в restricted/VDI-сессиях.

2. Если Windows SmartScreen показывает предупреждение:
   More info -> Run anyway. Сборка не подписана.

3. Данные и профиль Chromium лежат в папке pulse-profile рядом с приложением.
   Удалите её, чтобы сбросить настройки.

4. Горячая клавиша скрытия/показа: Ctrl+Shift+Space.
   Настройки также доступны из меню в системном трее.

5. Для работы нужен обычный интерактивный рабочий стол Windows.
   Без explorer.exe/dwm.exe (headless-сессия) Chrome/Electron не создаст окно.
