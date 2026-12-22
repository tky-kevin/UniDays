# UniDays 專案文件

- **更新日期**：2026/12/23
- **目前階段**：Iteration 3 最終交付（單一規則引擎、通用規則、規劃比較、AI 匯入與分類、GPA 合併、完整文件與測試）

## 交付文件（最終版 v2.1）

| 文件 | 內容 |
| --- | --- |
| [使用者需求文件（URD）](requirements/urd.md) | 文件接受準則、使用者角色、需求與品質期待、使用情境（v2.1） |
| [軟體需求文件（SRD）](requirements/srs.md) | 系統概述、操作概念、故事地圖、UI 分析、功能需求 FR-01～FR-22、非功能需求 NFR-01～NFR-09、追溯（v2.1） |
| [軟體設計文件（SDD）](design/sdd.md) | C4 模型、實際部署拓撲、介面與 API 範例、流程／狀態圖、UI、資料設計、類別圖、實作方案、設計議題（v2.1） |
| [測試文件（TD）](design/test-plan.md) | 測試環境、測試設計方法、測試案例 TC-01～TC-36、結果、缺陷紀錄、NFR 驗證、需求追溯矩陣（v2.1） |
| [Iteration 3 範圍](requirements/iteration-3-scope.md) | 最終範圍、降級／移除與驗收結果 |
| [Iteration 3 驗收標準](requirements/iteration-3-acceptance.md) | AC-01～AC-18 與對應測試 |
| [Iteration 3 驗證證據](requirements/validation/iteration-3-evidence.md) | 實際執行結果、缺陷修正、真實紀錄核對、catalog 補記 |
| [權威規則引擎與資料模型](design/unified-rule-engine.md) | 單一 RuleDefinition、evaluate、資料表、API、畫面與驗證摘要 |

## 設計文件索引

- [設計文件導覽](design/README.md)
- [API 規格](design/api-spec.md)＋[OpenAPI 3.1](design/openapi.yaml)（`redocly lint` valid）
- [資料庫設計](design/database-design.md)（最終 20 張表、ER 圖、索引與遷移）
- [規則描述模型](design/rule-model.md)（RuleDefinition JSON）
- [UI/UX 規格](design/ui-ux-spec-v2.md)（最終頁面與元件）
- [ADR 決策紀錄](design/README.md#adr)
- 舊版文件名稱如 `system-design.md`、`rule-model.md`、`ui-ux-spec.md` 保留於原路徑但已改為指向現行最終文件（或標示歷史對照），不再作為實作依據。

## 需求資料與來源

- [113 資工規則覆蓋清單](../data/rules/113-cse-coverage-list.md)：46 項法規條件、來源定位與處理方式。
- [113-cse-coverage.json](../data/rules/113-cse-coverage.json)：機器可讀登錄。
- [113-cse-coverage-map.json](../data/rules/113-cse-coverage-map.json)：46 條 coverage rule → 舊 I2 clause 對照（6 筆 `null` 附理由；CI 檢查 46/46）。
- [113-cse-course-map.json](../data/rules/113-cse-course-map.json)：指定課程課名／課號對應（官方未列課號者為 null）。
- [113-cse-classification.json](../data/rules/113-cse-classification.json)：AIS 課名／課號 → 分類規則（歷史分類資料；現行分類線索在 `db/seed/rules/113-cse.json`）。
- [sources-manifest.json](../data/rules/sources-manifest.json) 與 `data/rules/sources/`：10 份官方來源快照與 SHA-256（113 新生手冊、修業規定、檢核表、英文門檻、游泳免修、通識地圖、電資課程表、學則、共同教育課程須知、英語抵免辦法）。

## 現行規則、程式碼與流程

- 官方規則 seed：[db/seed/rules/113-cse.json](../db/seed/rules/113-cse.json)、[115-mmd.json](../db/seed/rules/115-mmd.json)。
- 規則引擎與 schema：`src/rules/`；匯入與 AI：`src/import/`；GPA：`src/grades/`；後端：`server/`；前端：`src/pages/`、`src/components/`。
- 遷移：`db/migrations/0001`–`0040`（最終 schema 為 0040 統一規則引擎）；`npm run test:migrations` 驗證 Up/Down。
- 貢獻規範：[CONTRIBUTING.md](../CONTRIBUTING.md)（分支、commit 格式與作者分派、Issue／PR／GitHub Projects、CI、DoD）。
- CI：[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)（`web`／`docs`／`api`）；保活：`.github/workflows/keepalive.yml`。

## 相關紀錄（歷史）

- [Iteration 2 驗證證據](requirements/validation/iteration-2-evidence.md)：Iteration 2 當時的實跑紀錄與限制；部分描述已被 I3 重構取代，僅作歷史依據。
- [Iteration 2 Must Checklist](requirements/iteration-2-must-checklist.md)、[Iteration 2 範圍重估](requirements/iteration-2-scope-reestimate-2026-11-18.md)：歷史決策。
- [文件檢查與實作驗證](requirements/validation/doc-implementation-check.md)：Iteration 1 歷史檢查。
- [專案看板與 Miro 同步紀錄](requirements/validation/GitHub Projects-miro-sync.md)：Iteration 1 故事地圖與看板同步（看板已統一為 GitHub Projects）。

## 線上資源

- [GitHub 專案儲存庫](https://github.com/tky-kevin/UniDays)
- [GitHub Projects 看板](https://github.com/users/tky-kevin/projects/2)
- [Miro 使用者故事地圖](https://miro.com/app/board/uXjVEazHH8w=/)
- [HackMD 系統需求（團隊線上版，實際內容以 repo 為準）](https://hackmd.io/@ntou-software-engineering/r1ax8s9jfe)
