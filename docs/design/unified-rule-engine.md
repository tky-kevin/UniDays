# 統一規則引擎與規劃（P0–P8）

本文件記錄 2026/12 重構後的最終架構與決策；舊 `ruleEngine.ts`、`simplified.ts`、`rule_versions` 與相關資料表已移除。完整設計與介面請見 [SDD](sdd.md) 與 [API 規格](api-spec.md)。

## 1. 單一規則 JSON

規則 JSON 分基本欄位與 `advanced`，同一份儲存在 `rules.payload`；驗證器 `validateRule()` 與引擎、中文 renderer、AI 匯入、管理端編輯器共用同一份 schema（型別見 `src/rules/types.ts`）。

基本欄位：
- `name`、`school`、`totalCredits`、`passingScore`（0–100）
- `typeMap: Record<string, categoryId>`
- `categories[{ id, name, minCredits, maxCredits?, courses?, note?, source? }]`
- `checklist[{ id, label, note?, source? }]`

進階欄位 `advanced`：
- `priority`
- `subCategories[{ id, name, parent, minCredits, maxCredits?, courses?, tags?, note? }]`
  - `tags` 可由 classify／手動 assignments 合併命中；`maxCredits` 限制子分類認列上限。
- `caps[{ scope: 'category' | 'tag', id, maxCredits, overflowTo?, overflowMaxCredits?, inCategory? }]`
  - `overflowMaxCredits` 只用於 `scope: 'category'` 且需搭配 `overflowTo`：限制該分類最多轉出的學分數，其餘不計。
  - `inCategory` 只用於 `scope: 'tag'`：此標籤上限只累計「計入指定分類」的學分，其餘分類不消耗額度（例：`{ scope: 'tag', id: 'extraCE', maxCredits: 8, inCategory: 'ELE' }`＝額外共同教育只在計入選修時共用 8 學分上限；同一標籤在共同教育內不佔額度）。
- `classify[{ match, to, tags? }]`、`exclude[RuleMatch]`
- `tagRules[{ tag, minCredits?, maxCredits? }]`
- `requirements[{ id, label, courses, chooseAtLeast?, aliases? }]`
  - `aliases` 是同一門課的替代識別（課號／課名），不額外計入門數；`courseInList` 會去除 AIS 課名開頭的數字序號前綴（如 `28-資工系專題(一)` → `資工系專題(一)`）。
- `derive[{ checklistId, rule }]`；`rule.type` 只允許 `exists`、`semesterCount`、`count`、`tagCredits`、`credits`
- `termCredits{ min?, max? }`（規劃驗證器用）

比對白名單 only：`code`、`codePrefix`、`name`、`namePrefix`、`nameContains`、`attr`；`attr` 只接受 `outcome/type/status/term/grade/tag/code/primaryArea/secondaryArea/requirementKind/department` 的 `key:value`（後四者為課程主檔欄位，由 `records`／`plan_items` LEFT JOIN `courses` 補上，缺主檔為 null 不命中）。欄位不存在視為不命中；不支援 regex、程式碼或未知欄位。

113 資工規則的分類資料來源（依優先順序）：(1) 課號前 3 碼與首碼（學制／開課單位硬規則）；(2) 課程主檔欄位（`secondaryArea` 博雅四領域、`primaryArea` 體育／通識）；(3) 官方白名單（18 門系訂必修、14 門核心、共同教育指定課號、已停開歷史博雅課號）；(4) 推不出或主檔缺漏者列待分類，不用課名推測。分析見 [課程主檔的課號與屬性分析](course-code-attribute-analysis.md) 與 SDD 第 9 章。

## 2. 引擎 `evaluate(rule, records, ctx)`

`ctx`：`scenario`（completed／inProgress／planned）、`assignments`、`checklistStates`（相容 `conditionStates`）、`plan`。

- 分類順序：排除 `exclude` → 學生指定 `assignments` → `classify`（依 `priority`）→ `typeMap` → 待分類（不預設自由選修）。
- 及格判定：`isPassed(record, rule.passingScore)` 回傳 `passed/failed/inProgress/exempt/unknown`；數字分數一律與 `passingScore` 比較，不看同步時寫入的 status。
- 抵免／免修（`outcome = exempt`，AIS「抵」）：有學分者視為 `passed`（抵免學分計入取得學分），0 學分者維持 `exempt` 只作 checklist 證據。
- 去重：同科目（有課號用正規化課號，無課號用正規化課名）重修只取最佳及格紀錄；已通過 > 修課中 > 規劃中，重複項目不重複計入。
- 分類上限：`min(學分和, maxCredits)`；超額依 `overflowTo` 流入指定分類（`overflowMaxCredits` 可限制最多轉出學分，其餘不計），否則記超額不計。tag cap 同理（`inCategory` 可讓 tag 上限只計入指定分類）；超額若無 overflowTo 則不計。子分類另依 `maxCredits` 裁剪並回報 `overflowCredits`。
- 0 學分的 `exempt` 只作 checklist 證據，不計入分類、總學分或待分類清單。
- Checklist 優先序：明確設定（`checklist_states`）> 自動推導（`derive`）> 待確認（pending）；override 與 derived 衝突時 `conflict: true` 並保留 override，可清除 override 恢復自動。`exists` 只認 passed／exempt，不認 failed。
- 總計與 `byStatus` 都以分類實際計入學分為主；待分類僅列在 `unclassified`，不佔進度條。
- `overall = complete` 需：總學分、分類、子分類、requirements、tagRules、checklist 全部達標。
- 規劃：`ctx.plan` 轉成 `status=planned` 的紀錄走同一分配；`itemContribution` 說明每筆規劃的 counted／overflow／duplicate／unclassified／excluded 與學分；`diff` 比較加入規劃前後缺口。
- 純函式：不讀 DB、不碰時間與隨機。

## 3. 資料模型（migration 0040）

- `rules`：`id, owner_id(null=官方), name, school, total_credits, passing_score, payload, status(draft/published), visibility(private/public), base_rule_id, base_rule_content_hash, test_cases, created_at, updated_at, published_at`
  - 官方與學生規則共用；學生規則預設私人、可設公開。
  - 已發布規則不可修改；修改流程為副本 → 修改草稿 → 發布 → 手動刪除舊規則。無版本鏈。
  - 個人副本唯一鍵 `(owner_id, base_rule_id)`；選用官方或公開規則時自動建立／沿用副本並複製 `checklist_states`。
- `records`：`user_id, record_key, code, name, credits(必填), status, term, score, grade, type, outcome, raw, source, synced_at`。舊 `student_records` 已轉入，舊 `category/tags/owner` 與舊規則資料表已移除。
- `assignments`：`(user_id, course_key) → category_id, tags`；`course_key` 為正規化課號，無課號用正規化課名。注意：目前未帶 `rule_id`，切換不同系所規則時舊指定可能不適用。
- `checklist_states`：`(user_id, rule_id, item_id) → state(done/pending)`，不含版本。
- `plans`：`id, owner_id, rule_id, name`；`plan_items`：`id, plan_id, term, code, name, credits, category_hint, offering_id, section_id, instructors, meeting_slots, captured_at, sort`。名稱／學分／課號一律複製進項目；規劃不寫入 `records`。
- `import_batches`／`import_items`：匯入批次與撤銷快照。
- `user_preferences`／`user_avatars`／`sessions`／`user_rule_selections` 等見 [database-design.md](database-design.md)。
- 保留課程主檔 `courses`／`course_offerings`／`course_prerequisites` 僅供規劃驗證器與搜尋（bounded catalog）。
- 移除：`department_admins`、`rule_bundles`、`rule_versions`、`rule_sources`、`rule_clauses`、`review_records`、`test_runs`、`requirement_models`、`course_classifications`、`record_course_links`、`course_aliases`、`subject_overrides`、`student_overrides`、`student_condition_overrides`、`student_plans`。

## 4. 及格線與 GPA

- `GradingScheme` 不再有 `passScore`；`bands` 只保留分數 → 等第／績點（`points`）對照。
- `/api/me/gpa` 使用目前選定規則的 `passingScore`（沒有規則用系統預設 60），移除 `passScore` 查詢參數。
- `computeGpa(records, scheme, passingScore)` 與引擎共用 `isPassed`；`earnedCredits` 只計 `passed`（含有學分的抵免 `exempt`），`inProgress`、`unknown` 與 0 學分 `exempt` 不計；`transfer`／`waived` 無分數時視為通過；`exempt` 不進平均。
- AIS 同步只保存原始分數與 outcome；`AIS_GRADE_PASSING_SCORE` 與分類表已移除。

## 5. API 與權限

- 平台管理員（admin／sysadmin）管理官方規則；學生管理自己的規則；管理員可刪除任何規則（含學生公開規則）但不能修改學生規則內容。
- `GET/PUT /api/me/rule-selection`：選用官方／公開規則時建立個人副本；`PUT /api/rules/:id` 若對象不是自己的規則也會自動建立副本並切換。
- `GET /api/me/progress`：回傳 `selectedRule, result(CheckResult), narrative, recordCount, dataSyncedAt, planId, plan`。指定 `planId` 時使用規劃綁定的規則與 `scenario=planned`。
- 管理端 `/api/admin/manage/rules`：列表、建立草稿、編輯草稿（僅 draft）、建立副本、發布、刪除、跑測試；發布後編輯回 409 `RULE_VERSION_IMMUTABLE`。
- 舊 `/api/me/simplified-progress`、`/api/me/requirement-model`、舊 `/api/me/progress` 雙引擎、`/api/admin` 審批與版本 API 已移除。

## 6. 畫面

- **進度頁**：頂部規則名稱與來源、總學分與四段進度條（已得／修課中／規劃中／尚缺；無規劃隱藏規劃中）、待分類提示不佔進度條；分類列可直接編輯目標學分；子分類顯示上下限（無最低時顯示「無最低」）；指定課程門檻列出缺少課程；課程列表可即時改分類與領域／標籤 Popover（寫入 assignments）；其他門檻 checklist（來源徽章、衝突提示、恢復自動）。
- **規則編輯頁**：基本資料 → 分類 → typeMap → 其他門檻 → 進階設定（預設收起、標題「進階設定 N 項」）→ AI 產生規則（標示未驗證）與儲存／套用／分享／還原。
- **規劃頁**：多份規劃、手動或課程主檔加入項目、缺口與項目採計明細、兩方案並排比較、規劃驗證器（無主檔時仍檢查每學期學分）。
- **修課紀錄頁**：新 records 欄位編輯；CSV／貼上／欄位對應／AI 轉換成績單；缺學分必須補填；AI 分類課程（提示詞動態含當前規則完整分類、子分類 tags、classify 線索與課程欄位）預覽後匯入。
- **成績頁**：顯示目前規則 `passingScore` 與「在規則中修改」；計分規定只編輯 bands／points。
- **管理端**：規則列表（官方／學生）、草稿編輯、發布、副本、刪除、測試案例與跑測試、帳號角色管理。

## 7. 驗證

- 規則核心：`src/rules/engine.test.ts`、`planValidator.test.ts`、`cse113Seed.test.ts`、`genericRule.test.ts`、`testCases.test.ts`。
- 匯入與 AI：`src/import/aiPrompts.test.ts`、`csv-payload.test.ts`、`schema.test.ts`。
- GPA：`src/grades/gpa.test.ts`、`gradingSchemes.test.ts`。
- 前端互動：`ProgressPage.test.tsx`、`GradesPage.test.tsx`、`RecordsPage.test.tsx`、`PlanPage.test.tsx`、`AdminPages.test.tsx`、`ImportDialog.test.tsx`、`ClassifyDialog.test.tsx`。
- DB 整合：`server/routes/unified.db.test.ts`：真實 DB 的個人副本、驗證錯誤、發布唯讀、GPA 一致、規劃與匯入整合、權限。
- 完整測試案例、負載測試與覆蓋率：見 [STD](test-plan.md)（48 檔 245 測試＋DB 3 檔 16 測試；本機 100 並發 P95 731.33 ms；部署免費方案 P95 3166.18 ms 列入 D-15）。
