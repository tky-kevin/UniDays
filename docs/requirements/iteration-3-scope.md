# Iteration 3（I3）範圍：通用化、單一規則引擎與最終交付

- **更新日期**：2026/12/23
- **狀態**：最終版（已實作並完成最終測試）
- **相關文件**：[URD](urd.md)、[SRD](srs.md)、[SDD](../design/sdd.md)、[TD](../design/test-plan.md)、[驗證證據](validation/iteration-3-evidence.md)

## 1. 背景與產品定位

UniDays 從原本「海大資工畢業檢核」擴大為**可服務任意學校、系所與入學年度的通用平台**。海大學生仍可使用 AIS 插件同步，但 AIS 不再是核心依賴；任何學生都能用 CSV、貼上、手動輸入或自備 AI 匯入資料。

## 2. 最終範圍（已實作）

| 項目 | 最終決策與實作 |
| --- | --- |
| 單一規則引擎 | `evaluate(rule, records, ctx)` 純函式；一份 `RuleDefinition` JSON（基本＋`advanced`）；所有畫面與 API 共用 |
| 規則格式 | 分類 `categories`、`typeMap`、`checklist`、`subCategories`（min/max/tags/courses）、`caps`、`classify`、`exclude`、`tagRules`、`requirements`（含 `aliases`）、`derive`、`termCredits`；白名單比對，禁止 regex／程式碼 |
| 通用性 | 引擎與 schema 無系所硬編碼；以 113 資工、115 商船與虛構系所規則驗證 |
| 規則管理 | 平台管理員（admin）維護官方規則；已發布規則唯讀（副本→修改→發布→刪除舊規則）；無版本鏈、無系所管理員／審批 |
| 學生規則 | 可自建、修改、公開分享；選用官方／公開規則自動建立並沿用個人副本，可還原 |
| 修課紀錄 | 新 `records` 模型（課名／學分必填）；刪除舊 `student_records` 概念；狀態即時依規則 `passingScore` 判定 |
| 個人分類／標籤 | `assignments` 可指定分類與子分類 tags（例如「社會企業經營與行銷〈全球〉」→ 社會脈動）；可從進度頁 Popover 或 AI 分類套用 |
| 其他門檻 | List 自動推導（exists／semesterCount／count／tagCredits／credits）＋手動覆蓋與恢復自動 |
| 進度頁 | 三視角（已完成／包含修課中／包含規劃）、四段進度條、子分類上下限、缺少指定課程清單、待分類提示 |
| 規劃 | `plans`／`plan_items` 多份規劃；名稱／學分／課號／開課快照複製進項目，不寫入 records；規劃驗證器；兩方案並排比較 |
| GPA | 與引擎共用 `isPassed` 與規則 `passingScore`；移除 `GradingScheme.passScore` 與 `/api/me/gpa?passScore`；`bands` 只做等第／績點對照 |
| 通用匯入 | CSV／JSON／貼上／欄位對應；缺學分補填；預覽、批次提交、undo；三份 AI 提示詞與 AI 分類預覽 |
| AI | BYO-AI：伺服器不存 AI key；提示詞依目前規則動態產生；標示「AI 產生，未經官方驗證」 |
| 課程主檔 | 保留 `courses/course_offerings/course_prerequisites` 供搜尋與規劃驗證；bounded ingestion 腳本（`catalog:ingest`／`catalog:details`） |
| 專案管理 | GitHub Projects／Issues／PR／CI；專案管理統一使用 GitHub Projects（Issues、PR、看板） |

## 3. 降級／移除

- 舊版規則包三層模型（`rule_bundles`／`rule_versions`／`rule_sources`／`rule_clauses`）、審批狀態機、稽核時間軸、系所管理員與 `department_admins` 已移除。
- 舊 `requirement_models`、`simplified` 引擎、`/api/me/simplified-progress`、`/api/me/requirement-model`、`/targets` 頁、舊 `student_records`／`student_overrides` 等已由 migration 0040 一併移除或轉換至新表。
- 瀏覽器擴充功能與好友／社交功能不在範圍。

## 4. 最終驗收結果

- 自動測試：`npm test` 48 檔 245 測試、`npm run test:db` 3 檔 16 測試、`npm run test:migrations` 全數通過。
- 靜態／建置：前後端 TypeScript、`npm run build`、client boundary、`check:docs`、OpenAPI lint、規則覆蓋 46/46 全數通過。
- 效能：純引擎 200 筆×300 次 P95 23.35 ms（目標 <100 ms）；本機 100 並發×500 請求錯誤率 0%、P95 731.33 ms（通過）；Render 免費方案 0%、P95 3166.18 ms（未達 1.5 秒，列已知限制）。
- 覆蓋率：Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%（`npm run test:coverage`）。
- 詳細證據與已知限制見 [Iteration 3 驗證證據](validation/iteration-3-evidence.md) 與 [TD](../design/test-plan.md)。
