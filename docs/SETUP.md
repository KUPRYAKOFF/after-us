# Подключение и публикация

## Текущее окружение

- GitHub: `KUPRYAKOFF/after-us`, ветка `main`.
- Supabase: `after-us`, ID `isdzdxmmsgqxsdhjlrop`, организация `KUPRYAKOFF`, регион Seoul.
- В `config.js` записаны URL и публичный publishable key; сервисные ключи здесь не нужны.

## Новая база при переносе

Создать отдельный бесплатный Supabase-проект и выполнить `supabase/schema.sql`, затем `supabase/plot_occupancy.sql` один раз через SQL Editor. Обновить URL и publishable key в `config.js`, а также `connect-src` в CSP внутри `index.html`. Схема не является повторно запускаемым скриптом; для дальнейших изменений делать отдельные миграции.

## Вход через Google

Гостевые публикации работают без Auth-провайдеров. Для аккаунтов необходимы OAuth-учётные данные **этого сайта**:

1. В Google Cloud Console создать OAuth client типа Web application и настроить экран согласия.
2. Authorized JavaScript origin: `https://kupryakoff.github.io`.
3. Authorized redirect URI: `https://isdzdxmmsgqxsdhjlrop.supabase.co/auth/v1/callback`.
4. В Supabase → Authentication → Sign In / Providers → Google включить провайдер, добавить Client ID и Client Secret. Client Secret хранить только в Supabase, никогда в GitHub.
5. В Authentication → URL Configuration задать Site URL `https://kupryakoff.github.io/after-us/` и добавить этот же URL в redirect allowlist. Для разработки добавить `http://127.0.0.1:4173/`.
6. Если Google-приложение в Testing, добавить тестовые аккаунты; для общедоступного входа перевести в Production согласно требованиям Google.
7. Поменять `googleEnabled: false` на `true` в `config.js` и проверить реальный вход, создание могилы и переход по ссылке на профиль.

Анонимные Auth-аккаунты не создаются: гости используют роль `anon`, а авторство публикаций остаётся `NULL`. Поэтому включать anonymous sign-ins не требуется.

## GitHub Pages

В репозитории открыть Settings → Pages → Build and deployment → Source: **GitHub Actions**. Workflow `.github/workflows/pages.yml` проверяет доменную логику, собирает `dist/` и публикует сайт при каждом push в main. Если workflow был запущен до включения Pages, перезапустить после настройки.

Сайт: `https://kupryakoff.github.io/after-us/`. Статическая публикация включает только `index.html`, стили, браузерный JS, `config.js` и assets. Никаких платных серверов или GitHub Secrets для этой версии не требуется.

## Проверки

`node --test tests/*.test.mjs` проверяет 225 адресов, обязательные поля, даты, Unicode-лимиты и увядание. SQL/RLS проверяются на развёрнутой базе отдельными запросами с ролями `anon`/`authenticated`. Реальный Google OAuth требует ручного прохода после настройки провайдера. Не использовать технические тестовые истории в публичной базе: SQL-проверки выполнять транзакционно с ROLLBACK.
