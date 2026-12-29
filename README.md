# spectr — платформа заказов «дистрибьютор — торговая точка»

> «spectr» — рабочее название репозитория, а не бренд. Название продукта ещё не выбрано (ТЗ, раздел 36.1).

Дистрибьюторы размещают товары, цены и остатки, а торговые точки сами собирают у них заказы: из каталога, повтором прошлого заказа или голосом. Менеджер дистрибьютора подтверждает заказ. Направление выбрано 2026-12-29 (D-021), концепция — в [docs/product/CONCEPT_B2B_ORDERS.md](docs/product/CONCEPT_B2B_ORDERS.md). Прежняя идея — маркетплейс услуг, её документы сохранены.

- **Стартовый рынок:** Актобе, дальше — Казахстан.
- **Языки:** казахский и русский.
- **Формат:** сайт + PWA, без нативных приложений в первой версии.

## Статус

**Архитектура готова и ждёт утверждения (G1).** Кода приложения пока нет, есть только технический каркас. Разработка начнётся после согласия владельцев (Дамира или Марата).

Где мы сейчас и что дальше — в [PROJECT_STATE.md](PROJECT_STATE.md).

## Что где лежит

| Файл | Что внутри |
|---|---|
| [docs/product/CONCEPT_B2B_ORDERS.md](docs/product/CONCEPT_B2B_ORDERS.md) | **Концепция нового продукта — начинать отсюда** |
| [docs/source/SPEC_v3.0.md](docs/source/SPEC_v3.0.md) | ТЗ v3.0 — действующее |
| [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) | Как устроена система |
| [docs/security/SECURITY.md](docs/security/SECURITY.md) | Угрозы, защита, карта данных |
| [PROJECT_STATE.md](PROJECT_STATE.md) | Текущее состояние, следующие задачи, блокеры |
| [DECISIONS.md](DECISIONS.md) | Журнал решений: что решено, кем и когда |
| [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) | Вопросы, которые должны решить владельцы |
| [RISKS.md](RISKS.md) | Реестр рисков |
| [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) | Реестр требований из ТЗ и найденные противоречия |
| [docs/DOCUMENT_REGISTRY.md](docs/DOCUMENT_REGISTRY.md) | Все документы, которые требует ТЗ: когда и после чего их делать |
| [docs/product/INTERVIEW_GUIDE.md](docs/product/INTERVIEW_GUIDE.md) | Сценарий интервью с клиентами, мастерами и B2B (ru/kk) |
| [docs/source/](docs/source/) | ТЗ: v3.0 — действующее; v2.0 — правила безопасности и порядка работы; v1.0 — для истории |
| `src/`, `tests/`, `supabase/` | Код технического каркаса, тесты, конфигурация и миграции базы |
| [CHANGELOG.md](CHANGELOG.md) | История изменений |
| [CLAUDE.md](CLAUDE.md) | Правила работы для Claude |

Названия файлов — на английском (так требует ТЗ и так принято у разработчиков), содержимое — на русском.

## Запуск

Сейчас в репозитории — **технический каркас без бизнес-логики** (D-020): пустая страница на русском и казахском, локальная база, автоматические проверки. Подробности решений — в [docs/architecture/ADR-002-technical-skeleton.md](docs/architecture/ADR-002-technical-skeleton.md).

**Что нужно на компьютере:** Node.js 24 (LTS) и, для базы данных, Docker Desktop.

```bash
npm ci              # установить зависимости из package-lock.json
npm run dev         # приложение на http://localhost:3000 (откроется /ru)
npm run check       # линтер, проверка типов, модульные тесты, сборка
npx playwright install chromium   # один раз: браузер для сквозных тестов
npm run test:e2e    # сквозные тесты (после npm run build)
npm run db:start    # локальный Supabase в Docker (только тестовые данные)
npm run db:reset    # применить все миграции с нуля
npm run db:stop     # остановить базу
```

Все проверки автоматически запускаются на GitHub при каждой отправке (`.github/workflows/ci.yml`).
