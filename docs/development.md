# Разработка

Frontend: Angular 22, standalone-компоненты, signals и FormsModule.
Backend: PHP 8.4+, PDO SQLite, JSON API. Зависимостей Composer нет.
Схема создаётся `backend/src/Database.php` из `backend/schema.sql` при первом
обращении; данные хранятся в `var/project-desk.sqlite`.

## Локально без Docker

Нужны PHP с `pdo_sqlite`, Node 22.23.3+ и npm. В двух терминалах:

```bash
# Из корня репозитория
php -S 127.0.0.1:8098 backend/router.php
```

```bash
cd frontend
npm ci
npm start
```

Frontend доступен на http://localhost:4200, `/api` проксируется на порт 8098.

```bash
php backend/tests/smoke.php
cd frontend
npm run build
```

Smoke-тест API поднимает отдельный сервер и использует временную SQLite,
после завершения теста временная БД удаляется. Проверяются основные сценарии
API, включая создание комментариев. Время начального заполнения тестовой БД
задаётся относительно момента запуска теста, поэтому относительные сроки
демонстрационных задач сохраняют ожидаемые значения при каждом запуске.

`DB_PATH` позволяет указать отдельную БД; `SEED_NOW` задаёт исходную дату
только при первоначальном создании БД. Текущее серверное время возвращается
в `/api/context` отдельно от даты создания демонстрационных данных (`seeded_at`).
Это не остановленные часы приложения.

## Docker

`docker compose up --build -d --wait` собирает frontend и отдаёт его тем же PHP
сервером, что обслуживает API. Это сервер для локального тестового задания;
production web-сервер и настоящая аутентификация в комплект не входят.

`make up`, `make test`, `make down` — сокращения команд Compose.
`docker compose build` пересобирает код; существующая БД остаётся в volume.

## Структура

- `frontend/src/app.*` — текущие экраны проектов и карточка задачи.
- `frontend/src/api.ts`, `models.ts` — клиент API и типы.
- `backend/router.php` — API и выдача собранного frontend.
- `backend/src/Application.php` — маршруты, проверки доступа и изменения данных.
- `backend/src/Database.php`, `schema.sql` — создание БД и демонстрационный набор.
- `backend/tests/smoke.php` — проверка существующих сценариев API.

Ошибки изменений API возвращаются с HTTP-статусом и полем `error`.
Конфликт версии при редактировании — 409: откройте задачу заново.
Собранный frontend, node_modules, БД и секреты игнорируются Git.
