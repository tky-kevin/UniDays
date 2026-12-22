# 設計文件導覽（Iteration 3 最終版）

本資料夾是需求（[`docs/requirements/`](../requirements/)）與程式碼（repo 根目錄）之間的設計層。最終交付以本頁列出的現行文件為準。

## 現行文件

| 文件 | 內容 |
| --- | --- |
| [sdd.md](sdd.md) | **主要 SDD**：C4 Context／Container／Component、類別圖、介面與 API 範例、流程／狀態圖、UI、資料庫 ER、實作方案、設計議題 |
| [unified-rule-engine.md](unified-rule-engine.md) | 單一規則引擎與 P8 規劃決策、資料表與 API 摘要 |
| [api-spec.md](api-spec.md)＋[openapi.yaml](openapi.yaml) | HTTP API 契約（envelope、認證、錯誤碼、全部端點與範例）；OpenAPI 由 CI lint 驗證 |
| [database-design.md](database-design.md) | 最終資料庫 schema（20 張表）、ER、約束、索引、遷移與 seed |
| [rule-model.md](rule-model.md) | `RuleDefinition` JSON 規則格式與白名單、通用系所支援 |
| [ui-ux-spec-v2.md](ui-ux-spec-v2.md) | 最終 UI 頁面、元件、states、a11y、響應式與設計 tokens |
| [test-plan.md](test-plan.md) | 測試文件（TD）：層級、環境、測試設計方法、TC-01～TC-36（含 100 並發負載與覆蓋率）、結果、缺陷 D-01～D-16、NFR、追溯矩陣 |
| [typography.md](typography.md) | 字體層級系統 |
| [design-system.html](design-system.html) | 設計系統可視參考 |
| [spike/](spike/) | Iteration 1 引擎可行性 spike（27 案例）歷史驗證；正式測試已移植 Vitest |

## ADR 決策紀錄

| 編號 | 決策 | 狀態 |
| --- | --- | --- |
| [0001](adr/0001-rules-as-data-immutable-versions.md) | 規則即資料，發布後不可變（版本鏈部分已由 0007 取代） | Superseded（部分） |
| [0002](adr/0002-postgresql-jsonb.md) | PostgreSQL + JSONB 為唯一持久層 | Accepted |
| [0003](adr/0003-google-oidc-identity.md) | Google OIDC 為主要身分來源（角色已簡化，見 0007） | Accepted（部分更新） |
| [0004](adr/0004-migration-tooling.md) | SQL migrations 與遷移順序 | Accepted |
| [0005](adr/0005-test-framework-and-e2e.md) | Vitest 分層、Playwright 未進 CI | Accepted |
| [0006](adr/0006-deployment-platform-and-ci.md) | GitHub Actions CI 與部署邊界 | Accepted |
| [0007](adr/0007-unified-rule-engine.md) | 統一規則引擎取代版本鏈與系所審批 | Accepted |
| [0008](adr/0008-byo-ai-and-bounded-catalog.md) | BYO-AI、可選 AIS adapter、bounded 課程主檔 | Accepted |

## 事實所有權

| 事實 | Owner |
| --- | --- |
| FR／NFR／TC／UR 編號與需求內容 | [docs/requirements/srs.md](../requirements/srs.md)、[urd.md](../requirements/urd.md) |
| 系統架構與介面／資料設計 | [sdd.md](sdd.md) |
| API 請求／回應形狀與錯誤碼 | [api-spec.md](api-spec.md)＋[openapi.yaml](openapi.yaml) |
| 資料表欄位與約束 | [database-design.md](database-design.md)＋`db/migrations/` |
| 測試案例、結果與缺陷 | [test-plan.md](test-plan.md)＋[iteration-3-evidence.md](../requirements/validation/iteration-3-evidence.md) |
| 113 資工法規來源與覆蓋 | [data/rules/](../../data/rules/)＋[sources-manifest.json](../../data/rules/sources-manifest.json) |
| 現行官方規則內容 | `db/seed/rules/113-cse.json`、`115-mmd.json` |

## 歷史文件

- `system-design.md`、`ui-ux-spec.md`、`rule-bundle.schema.json`、`examples/113-cse.json`、`examples/115-mmd.json` 為 Iteration 1／2 舊規則包格式文件或範本，保留是為了歷史對照與 `verify-rule-coverage.mjs` 的 clause 對照；**不代表現行實作**，現行設計以 `sdd.md` 與 `unified-rule-engine.md` 為準。
- 舊 `GitHub Projects-miro-sync` 紀錄已更新為以 GitHub Projects 為現行看板。
