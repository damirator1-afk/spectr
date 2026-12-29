# Реестр документов проекта

> **С 2026-12-29 направление сменилось (D-021).** Текущий главный документ — [product/CONCEPT_B2B_ORDERS.md](product/CONCEPT_B2B_ORDERS.md) (v0.1, ждёт утверждения); рядом — [материалы проверки голоса](product/voice-test/README.md). Список ниже составлен для маркетплейса услуг и будет пересмотрен вместе с новым ТЗ.

ТЗ v2.0 требует больше 60 документов. Все сразу не создаём (ТЗ 43.1): каждый документ делается тогда, когда он нужен для следующего решения или gate. Здесь — полный список, порядок и зависимости.

**Статусы:** готов · в работе · не начат · предложение объединить.

## Корень репозитория — сейчас

| Документ | Раздел ТЗ | Статус |
|---|---|---|
| CLAUDE.md | 0.2 | готов |
| README.md | 0.2 | готов |
| PROJECT_STATE.md | 0.2 | готов (живой) |
| DECISIONS.md | 0.2, 39 | готов (живой) |
| CHANGELOG.md | 0.2 | готов (живой) |
| RISKS.md | 0.2, 30, 39 | готов (живой) |
| REQUIREMENTS_TRACEABILITY.md | 0.2, 28.1, 39 | готов (живой) |
| OPEN_QUESTIONS.md | 30 | готов (живой) |
| docs/DOCUMENT_REGISTRY.md | 43.1 | готов (живой) |

## Discovery, шаг 1 — рынок, закон, инфраструктура, финмодель

Итог шага — пакет решений владельцу. Без него не начинается шаг 2.

| Документ | Раздел ТЗ | Зависит от | Статус |
|---|---|---|---|
| docs/product/INTERVIEW_GUIDE.md | 33.2 | — | готов |
| docs/product/COMPETITIVE_ANALYSIS.md | 30, 33.1 | — | в работе (v0.1: Naimi.kz, UWork.kz, Jondey, Profi, Kaspi Объявления, OLX, 2ГИС, зарубежные модели) |
| docs/product/MARKET_RESEARCH.md | 33.1 | — | не начат; предложение объединить с MARKET_SIZING |
| docs/product/MARKET_SIZING.md | 33.1 | MARKET_RESEARCH | не начат |
| docs/product/HYPOTHESIS_REGISTER.md | 33.2 | INTERVIEW_GUIDE | не начат |
| docs/product/VALIDATION_PLAN.md | 33.2 | HYPOTHESIS_REGISTER | не начат |
| docs/product/ICP_JTBD.md | 33.1 | первые интервью | не начат |
| docs/operations/INTEGRATION_REGISTER.md | 38 | — | в работе (v0.1: хостинг, SMS, платежи; email, карты, мониторинг — не начаты) |
| docs/operations/VENDOR_COMPARISON.md | 38 | INTEGRATION_REGISTER | ведётся внутри INTEGRATION_REGISTER |
| docs/architecture/ADR-001-hosting.md | 19.1 | INTEGRATION_REGISTER, COMPLIANCE_REGISTER | в работе (черновик) |
| docs/architecture/ADR-002-technical-skeleton.md | 19, 29.1 | D-020 | готов |
| docs/security/COMPLIANCE_REGISTER.md | 24.1 | — | в работе (v0.1: персональные данные, Цифровой кодекс, платежи, электронная торговля) |
| docs/operations/COST_MODEL.md | 38 | ADR-001 | не начат |
| docs/commercial/FINANCIAL_MODEL.xlsx | 34.1 | MARKET_SIZING, COST_MODEL; закрытый репозиторий (D-015) | не начат |
| docs/commercial/UNIT_ECONOMICS.md | 34.2 | FINANCIAL_MODEL | не начат |
| docs/commercial/BUDGET.md | 34.3 | FINANCIAL_MODEL, Q-002; закрытый репозиторий (D-015) | не начат |
| docs/DISCOVERY_REPORT.md (пакет решений, ТЗ 43.1) | 43, 43.1 | все документы шага 1 | не начат |

## Discovery, шаг 2 — продукт и архитектура (после решений по шагу 1)

| Документ | Раздел ТЗ | Зависит от | Статус |
|---|---|---|---|
| docs/product/PRODUCT_VISION.md | 30 | DISCOVERY_REPORT | не начат |
| docs/product/PRD.md | 30 | PRODUCT_VISION, решения по P0 | не начат |
| docs/architecture/ARCHITECTURE.md (с автоматами состояний) | 20, 20.1 | ADR-001, PRD | не начат |
| docs/architecture/ERD.md | 21, 21.1 | ARCHITECTURE | не начат |
| docs/architecture/DATABASE_SCHEMA.md | 21 | ERD | не начат |
| docs/security/SECURITY.md (модель угроз, права, карта данных) | 22, 22.1, 24.1 | ARCHITECTURE, COMPLIANCE_REGISTER | не начат |
| docs/architecture/LOCALIZATION.md | 18.4 | PRD | не начат |
| docs/architecture/PAYMENT_ARCHITECTURE.md | 14 | Q-008 | не начат |
| docs/architecture/API_SPECIFICATION.md | 20.1 | ARCHITECTURE | не начат |

## Этап 2 — UX/UI

| Документ | Раздел ТЗ | Зависит от | Статус |
|---|---|---|---|
| docs/product/SITEMAP.md | 30 | PRD | не начат |
| docs/product/USER_FLOWS.md | 30 | PRD | не начат |
| docs/product/UX_SPECIFICATION.md | 18, 30 | USER_FLOWS | не начат |
| docs/product/DESIGN_SYSTEM.md | 18.6 | UX_SPECIFICATION | не начат |
| docs/product/SCREEN_SPECIFICATION.md | 18.3 | UX_SPECIFICATION | не начат |

## Этап 4 — план разработки

| Документ | Раздел ТЗ | Зависит от | Статус |
|---|---|---|---|
| docs/quality/DEVELOPMENT_ROADMAP.md | 30, 39 | шаг 2, этап 2 | не начат |
| docs/quality/EPICS.md | 30, 39 | ROADMAP | не начат |
| docs/quality/TASKS.md | 30, 39 | EPICS | не начат |
| docs/quality/ACCEPTANCE_CRITERIA.md | 28.1 | TASKS | не начат |
| docs/quality/TEST_PLAN.md | 28 | ACCEPTANCE_CRITERIA | не начат |

## До закрытого пилота (G3)

| Документ | Раздел ТЗ | Статус |
|---|---|---|
| docs/commercial/GTM_AKTOBE.md | 35 | не начат |
| docs/commercial/SUPPLY_PLAYBOOK.md | 35.1 | не начат; может понадобиться раньше — для ручного пилота |
| docs/commercial/SALES_SCRIPTS_RU_KK.md | 35.1 | не начат; может понадобиться раньше — для ручного пилота |
| docs/commercial/DEMAND_PLAYBOOK.md | 35.2 | не начат |
| docs/commercial/PILOT_SCORECARD.md | 35.3 | не начат |
| docs/commercial/90_DAY_PLAN.md | 35.2 | не начат |
| docs/commercial/PRICING_STRATEGY.md | 34.3 | не начат |
| docs/commercial/MONETIZATION_EXPERIMENTS.md | 34.3 | не начат |
| docs/operations/OPERATING_MODEL.md | 40 | не начат |
| docs/operations/RACI.md | 40 | не начат; зависит от Q-004 |
| docs/operations/SUPPORT_SOP.md | 40 | не начат |
| docs/operations/DISPUTE_PLAYBOOK.md | 40 | не начат |
| docs/operations/VERIFICATION_PLAYBOOK.md | 40 | не начат |
| docs/operations/INCIDENT_RESPONSE.md | 40 | не начат |
| docs/operations/BUSINESS_CONTINUITY.md | 40 | не начат |
| docs/operations/CUSTOMER_HELP_RU_KK.md | 40 | не начат |
| docs/operations/PROVIDER_RUNBOOKS.md | 38 | не начат |
| Пользовательские документы ru/kk (соглашение, политика, согласия, правила) | 24, 24.1 | не начат; готовит юрист, Claude — черновики |

## До публичного запуска (G4)

| Документ | Раздел ТЗ | Статус |
|---|---|---|
| docs/commercial/BRAND_OPTIONS.md | 36.1 | не начат |
| docs/commercial/SEO_STRATEGY.md | 36.2 | не начат |
| docs/commercial/SEO_TECH_SPEC.md | 36.2 | не начат; часть про структуру адресов нужна уже на шаге 2 |
| docs/commercial/CONTENT_PLAN_RU_KK.md | 36.2 | не начат |
| docs/commercial/MARKETING_EXPERIMENTS.md | 36.2 | не начат |
| docs/commercial/RETENTION_STRATEGY.md | 37 | не начат |
| docs/commercial/CUSTOMER_SUCCESS_PLAYBOOK.md | 37 | не начат |

## Позже (P1/P2)

| Документ | Раздел ТЗ | Статус |
|---|---|---|
| docs/product/B2B_WORKFLOWS.md | 37 | не начат (P1) |
| docs/commercial/REFERRAL_SPEC.md | 37 | не начат (P2) |
