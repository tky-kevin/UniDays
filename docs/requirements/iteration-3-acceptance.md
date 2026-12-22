# Iteration 3 驗收標準（Acceptance Criteria）

- **更新日期**：2026/12/23
- **狀態**：最終版（已驗收）
- **範圍文件**：[Iteration 3 範圍](iteration-3-scope.md)
- **驗證證據**：[Iteration 3 驗證證據](validation/iteration-3-evidence.md)
- **需求／設計／測試**：[SRD](srd.md)／[SDD](../design/sdd.md)／[STD](../design/test-plan.md)

| ID | 驗收標準 | 實作與驗證 | 狀態 |
| --- | --- | --- | --- |
| AC-01 | 單一規則引擎：所有檢核（學生進度、規劃試算、測試案例、GPA 判定）共用 `evaluate`／`isPassed`，且規則格式為單一 JSON。 | `src/rules/engine.ts`、`passing.ts`、`schema.ts`；`engine.test.ts`、`unified.db.test.ts`、`gpa.test.ts` | ✅ |
| AC-02 | 通用性：引擎與 schema 不含系所硬編碼，同一引擎可評估不同學校／系所規則。 | `genericRule.test.ts`（虛構系所）、`cse113Seed.test.ts`、`115-mmd.json` | ✅ |
| AC-03 | 規則管理：官方規則草稿→發布、發布後唯讀、副本修改、無版本鏈、無系所管理員；平台管理員可刪除任何規則但不能修改學生規則。 | `server/routes/admin-manage.ts`、`rules.ts`、`unified.db.test.ts` | ✅ |
| AC-04 | 學生選用官方／公開規則自動建立並沿用個人副本、可還原，官方保持唯讀。 | `ensurePersonalCopy`、`unified.db.test.ts`「選用官方規則…」「還原個人副本…」 | ✅ |
| AC-05 | 進度頁提供三視角、四段進度條（無規劃隱藏規劃中）、待分類不佔學分、分類目標可編輯、子分類上下限與缺少指定課程清單。 | `ProgressPage.tsx`、`ProgressPage.test.tsx`、`engine.test.ts` | ✅ |
| AC-06 | 課程可手動指定分類與子分類／領域標籤（例如課名未標示領域的通識）；規則標籤鎖定，個人指定與規則標籤合併計算。 | `ProgressPage.tsx` Popover、`engine.ts`、`ProgressPage.test.tsx`、`cse113Seed.test.ts` | ✅ |
| AC-07 | 非學分 checklist 可自動推導、手動覆蓋並恢復自動；override 與 derived 衝突會標示。 | `engine.ts`、`ProgressPage.tsx`、`engine.test.ts`、`unified.db.test.ts` | ✅ |
| AC-08 | 通用匯入：CSV／JSON／貼上／欄位對應、預覽、缺學分必填、批次提交與 undo。 | `src/import/*`、`server/routes/imports.ts`、`aiPrompts.test.ts`、`unified.db.test.ts` | ✅ |
| AC-09 | AI 協作：三份提示詞、BYO-AI（無伺服器 AI key）、標示未驗證；AI 分類提示詞動態含目前規則完整主分類、子分類、tags、classify 線索與課程欄位，貼回 JSON 驗證後才套用。 | `aiPrompts.ts`、`ClassifyDialog.tsx`、`aiPrompts.test.ts`、`ProgressPage.test.tsx` | ✅ |
| AC-10 | 規劃：多份規劃、不寫入 records、同分類採計順序已通過>修課中>規劃中、重複不重複計入、超額貢獻 0 並說明、兩方案並排比較。 | `plan.ts`、`engine.ts`、`planValidator.ts`、`unified.db.test.ts`、`engine.test.ts` | ✅ |
| AC-11 | 規劃驗證器：每學期學分上下限、開課學期、已知先修、衝堂；無主檔時仍檢查學期學分並明確標示限制。 | `planValidator.ts`、`planValidator.test.ts`、`unified.db.test.ts` | ✅ |
| AC-12 | GPA：使用目前規則 `passingScore` 與共享 `isPassed`；`/api/me/gpa` 移除 `passScore`（傳入回 400）；`GradingScheme` 無 `passScore`，可自訂 bands 並持久化偏好。 | `src/grades/*`、`server/routes/gpa.ts`、`GradesPage.tsx`、`gpa.test.ts`、`gradingSchemes.test.ts`、`GradesPage.test.tsx`、`unified.db.test.ts` | ✅ |
| AC-13 | 帳號與權限：Google OIDC + PKCE/session cookie、Demo 身分僅非 production、admin/sysadmin 管理規則與角色、帳戶設定與頭像、偏好（主題／計分規定）。 | `server/routes/auth.ts`、`account.ts`、`preferences.ts`、`demo.ts`、`account.test.ts`、`auth.db.test.ts`、`preferences.test.ts`、元件測試 | ✅ |
| AC-14 | 海大 AIS 同步選用且不影響其他功能；密碼不落庫／日誌／前端，client boundary 檢查通過。 | `server/ais/*`、`SyncDialog`、`verify-client-boundary.mjs`、`SyncDialog.test.tsx`、`build` | ✅ |
| AC-15 | 課程主檔查詢 API 與 bounded ingestion 腳本可用；缺資料不宣稱完整，規劃仍可手動輸入。 | `catalog.ts`、`catalog.test.ts`、`scripts/catalog/*` | ✅（bounded） |
| AC-16 | 文件與流程：SRD／SDD／STD／README 對齊最終實作、版本紀錄完整、連結 0 壞；OpenAPI valid；GitHub Projects／Issue／PR／CI／commit 規範文件化；CI 綠才能合併 main。 | 本文件群、`check:docs`、OpenAPI lint、`.github/workflows/ci.yml`、`CONTRIBUTING.md` | ✅ |
| AC-17 | 測試完整性：單元／元件／DB 整合／遷移測試與 NFR 效能基準全數通過；100 並發本機負載與覆蓋率已量測；缺陷紀錄與追溯矩陣完整。 | `npm test`（48 檔 245）、`test:db`（3 檔 16）、`test:migrations`、`verify:perf`、`verify:load`、`test:coverage`、`docs/design/test-plan.md` | ✅ |
| AC-18 | 已知限制透明：Render 免費方案在 100 並發下 P95 3.17 秒（本機 0.73 秒通過）、免費方案休眠／keepalive best effort、真實外部登入人工 smoke、跨瀏覽器完整驗收、AI 指定持久化規則綁定；於 SDD／STD／README 明列並追蹤 D-15。 | [STD §5.4](../design/test-plan.md)、[SDD 議題 5／7](../design/sdd.md)、D-15 | ✅（已記錄） |
