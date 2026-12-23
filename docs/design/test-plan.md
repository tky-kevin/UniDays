---
title: 測試文件 (STD)
---

# UniDays 測試文件（STD）

> 本文件舊稱 TD；正式名稱統一為 **STD（測試文件）**，檔案路徑維持 `docs/design/test-plan.md` 以相容既有連結。

- **系統名稱**：UniDays — 通用畢業檢核與修課規劃平台
- **專案名稱**：UniDays（Iteration 3 最終交付）
- **文件版本**：2.2（Iteration 3 最終版）
- **撰寫日期**：2026/12/23
- **發展者**：tky-kevin、Fritzcoding、MickXie、OscarAFK-code、Yili-code

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1 | 初版測試文件（I1） | 2026/11/26 |
| 0.2 | 新增 Iteration 2 測試案例與 DB／遷移測試 | 2026/12/20 |
| 2.0 | 對齊最終統一引擎架構：更新測試範圍、環境、44 檔 228 測試＋DB 15 測試＋遷移測試結果、NFR 效能基準、缺陷紀錄與需求追溯矩陣；專案管理改為 GitHub Projects | 2026/12/22 |
| 2.1 | 最終品質補強：新增 PlanPage／ImportDialog／ClassifyDialog／AdminPages 測試與規則驗證錯誤 DB 測試（48 檔 245＋DB 3 檔 16）、新增 100 並發負載測試（本機與 Render 實測）與覆蓋率量測、補測試設計方法、D-14～D-16 缺失紀錄、更新 NFR 與追溯矩陣 | 2026/12/22 |
| 2.2 | 格式對齊範例：補 YAML front matter；正式名稱統一 STD；目錄補子章節；§1.1 補測試版本基準；§2.1／§2.2 表格改為範例欄位；§3.1 欄位改為範例英文欄位並新增 TC-37（FR-02）；§4.1 對齊姓名／職責；§5.1 補逐案 Pass/Fail 與 RATE；§5.2 欄位對齊範例；§6 一需求一列且全數 Verified | 2026/12/23 |

## 目錄

1. [測試目的與接受準則](#t1)
   1.1 系統範圍
   1.2 測試接受準則
2. [測試環境](#t2)
   2.1 硬體需求
   2.2 軟體需求
   2.3 測試資料來源
   2.4 測試工具與設備
3. [測試案例](#t3)
   3.1 主要測試案例規格
   3.2 自動化測試分層與檔案對照
   3.3 測試設計方法
4. [測試工作指派與時程](#t4)
   4.1 測試成員
   4.2 時程
5. [測試結果與分析](#t5)
   5.1 測試結果
   5.2 缺失報告
   5.3 非功能需求驗證結果
   5.4 已知限制
6. [追溯表](#t6)

---

## <span id="t1">1. 測試目的與接受準則 (Objectives and Acceptance Criteria)</span>

### 1.1 系統範圍

本測試驗證 Iteration 3 最終版（本 repo 之統一規則引擎與 Web 應用）；文件版次為 v2.2，程式碼基準為 `main` 分支 commit `207c4b3`（2026/12/23 文件修訂前最後一次合併；git tag `i1-demo` 為 Iteration 1 展示標記，本版未另建立 release tag）。包含：

- 規則引擎 `evaluate()`、schema 驗證、中文敘述、測試案例 runner、規劃驗證器（`src/rules/`）
- 通用匯入 `unidays.import/v1`、CSV／欄位對應、AI 提示詞與 `unidays.classify/v1` 驗證（`src/import/`）
- GPA 與計分規定（`src/grades/`）
- 前端頁面與互動：進度、成績、規劃、修課紀錄、匯入對話框、AI 分類對話框、規則編輯、管理端規則與帳號、帳戶／偏好（`src/pages/`, `src/components/`）
- 後端 REST API、認證／session／同源檢查、資料庫存取與遷移（`server/`, `db/`）
- AIS adapter（fixtures 與 scripted transport；不要求真實外部帳號進 CI）
- 文件連結、OpenAPI 規格、規則覆蓋對照（`docs/`, `data/rules/`）
- 非功能驗證：純引擎效能（`verify:perf`）、100 並發 API 負載（`verify:load`，對執行中服務手動量測）、覆蓋率（`test:coverage`）

不在 CI 自動化範圍：真實 Google OAuth 帳號登入、真實 AIS 驗證碼登入、Render 正式帳號的 100 並發壓力測試（以 `verify:load` 手動執行如 §5）、跨瀏覽器 E2E 錄影；列於 §5.4 已知限制。

### 1.2 測試接受準則

1. 所有自動化測試（單元／元件／DB 整合／遷移）全數通過，0 失敗。
2. TypeScript 前後端型別檢查、Vite production build、client boundary 檢查通過。
3. 文件相對連結檢查 0 壞連結；OpenAPI `redocly lint` 無 error；113 資工 coverage 對照 46/46（6 筆 null 附理由）。
4. 核心 NFR 可量化驗證：純引擎 200 筆紀錄 P95 < 100 ms；本機 100 並發×500 請求錯誤率 < 1%、P95 < 1.5 秒（`verify:load`）；部署環境同一腳本結果須記錄，未達標時列入缺失與已知限制。
5. 測試覆蓋率以 `npm run test:coverage` 量測並記錄（Statements／Branches／Functions／Lines），作為補測試依據而非唯一品質指標。
6. 發現的缺陷（含文件與程式不一致）需建立紀錄、指定嚴重性、修復並補迴歸測試（§5.2）。

---

## <span id="t2">2. 測試環境 (Testing Environment)</span>

### 2.1 硬體需求

| 項次 | 名稱 | 數量 | 規格 | 備註 |
| --- | --- | --- | --- | --- |
| 1 | 開發／測試主機 | 1 | x64 Windows 11 筆電（Intel Core Ultra 5 125H 級、32 GB RAM） | 本機測試 |
| 2 | 正式部署目標 | 1 | 1 vCPU／1 GB RAM 以上容器，外部 PostgreSQL 16（Render 等 PaaS） | 目前示範環境為 Render free plan（共享 CPU／512 MB RAM，低於設計規格） |
| 3 | 使用者裝置 | 1 | 桌面 1366×768 以上、手機 390×844 | 實機或 headless Chrome 驗證 |

---

### 2.2 軟體需求

| 項次 | 名稱 | 數量 | 規格 | 備註 |
| --- | --- | --- | --- | --- |
| 1 | Runtime | 1 | Node.js v24.11.1（專案最低 22.12）；npm 11 | 本機與 CI 相容 |
| 2 | 前端 | 1 | React 19、Vite 7、TypeScript 7、Vitest 5.1.2、jsdom 29、Testing Library 16 | 單元／元件測試 |
| 3 | 後端 | 1 | TypeScript、`node:http`、`pg` 8、PostgreSQL 16 | 本機 Docker 或已套用 migration 的資料庫 |
| 4 | 瀏覽器 | 1 | Chromium（UI 驗證）；Chrome／Edge／Safari／Firefox 目標相容 | 跨瀏覽器人工驗收 |
| 5 | CI | 1 | GitHub Actions Ubuntu latest、Node 22.x、Postgres 16 service container | `.github/workflows/ci.yml` |
| 6 | 覆蓋率／PDF | 1 | `@vitest/coverage-v8`（隨 Vitest 安裝）；Mermaid CLI 12 + Puppeteer | 文件 PDF 匯出非測試相依 |

### 2.3 測試資料來源

| 來源 | 位置 | 說明 |
| --- | --- | --- |
| 官方規則 seed | `db/seed/rules/113-cse.json`、`115-mmd.json` | 113 資工、115 商船；`validateRule` 必過；匿名化的真實規則內容 |
| 真實修課紀錄 | 本機 DB `records`（開發者個人帳號，63 筆） | 人工核對與引擎實算（含通識領域、第二外語、專題前綴、M57 研究所課程） |
| 官方來源快照 | `data/rules/sources/`、`sources-manifest.json` | 113 新生手冊、修業規定、檢核表、共同教育須知、學則等 10 份，含 SHA-256 |
| AIS fixtures | `server/ais/fixtures/` | 公開目錄、課表、成績、驗證碼流程的靜態 HTML／callback；不含真實憑證 |
| 通用合成資料 | `src/rules/*.test.ts`、`src/import/*.test.ts`、`src/grades/*.test.ts`、`server/routes/unified.db.test.ts` | 明確建構邊界案例（重修、超額、缺學分、重複規劃、虛構系所） |

### 2.4 測試工具與設備

| 工具 | 用途 |
| --- | --- |
| `npm test`（Vitest） | L0 純函式、L1 React 元件、server 單元與 AIS protocol 測試；`--reporter` 顯示逐檔結果 |
| `npm run test:db`（Vitest db config） | L2 真實 PostgreSQL API 整合（`server/routes/unified.db.test.ts`、`auth.db.test.ts`、`session.db.test.ts`） |
| `npm run test:migrations` | 建立臨時 DB 套用 0001–0040 migrations、檢查 0040 Up 新舊表、執行 Down |
| `npm run build` | `tsc -b`、Vite build、`verify-client-boundary.mjs`（瀏覽器資產不含 AIS 密碼／protocol／cookie／fixture） |
| `npm run check:docs`、`verify-rule-coverage.mjs`、`@redocly/cli lint` | 文件與契約檢查 |
| `npm run verify:perf` | 200 筆紀錄×300 次 `evaluate()` 純引擎效能基準 |
| `npm run verify:load` | 對執行中服務發送並發 API 請求（預設 100 並發×500 筆），量測錯誤率與 P50／P95／P99，輸出 JSON 證據 |
| `npm run test:coverage` | Vitest + v8 覆蓋率（Statements／Branches／Functions／Lines） |
| GitHub Actions `.github/workflows/ci.yml` | CI 自動執行 `web`、`docs`、`api` jobs |
| 人工檢視 | 真實 63 筆紀錄逐項核對、瀏覽器畫面（桌面／390×844）、真實帳號 AIS 同步 smoke test、Render 線上 smoke test |

---

## <span id="t3">3. 測試案例 (Test Cases)</span>

> 自動化測試對應見 §3.2；完整逐檔測試名稱可由 `npm test` 輸出查閱。Severity：H＝學分／權限／核心正確性錯誤；M＝功能失敗；L＝顯示或體驗。

### 3.1 主要測試案例規格

| Identification | Name | Reference | Severity | Instructions | Expected Result | Cleanup |
| --- | --- | --- | --- | --- | --- | --- |
| TC-01 | 規則 schema 白名單與非法輸入 | FR-04, FR-09, NFR-07 | H | 對缺必要欄位、未知 match 欄位、regex-like 欄位、重複 id、無效參照呼叫 `validateRule` | 回傳 `{ok:false, problems[]}` 並指出欄位；合法規則正規化回傳 | 無（純函式） |
| TC-02 | 分類優先序與排除 | FR-04 | H | 輸入 assignments、classify、typeMap 命中同一課；另有 exclude 課程 | assignment > classify（依 priority）> typeMap；排除課程不計入總學分且不列待分類 | 無 |
| TC-03 | 重修去重與最佳分數 | FR-04, NFR-03 | H | 同課號兩筆一通過一未通過；同課名重修 | 同科目只計一次、取最佳及格；重複標 duplicate 並說明原因 | 無 |
| TC-04 | 分類上限與 overflowTo | FR-04, FR-08 | H | 設類別上限 6 與 overflowTo；超額課程 | 分類計 6、超額轉入目標類別；無 overflowTo 時超額不計且記 overflow | 無 |
| TC-05 | 子分類 tags／min／max | FR-04, FR-07, FR-08 | H | 規則含 `domainSociety` tags min0 max4 與 `domainSustain` min2；用 assignment 補 tag | 子分類只統計父分類已計入課程；手動 tag 合併 derived tags；min0 顯示無最低、min2 顯示缺口 | 無 |
| TC-06 | requirements alias 與課名序號前綴 | FR-04, FR-08 | H | 輸入 `B5711M97` 微積分、`28-資工系專題(一)` 等 | alias 對應微積分(上)/(下)；序號前綴可對應指定課程；alias 不額外計入門數 | 無 |
| TC-07 | 三種情境與規劃項目 | FR-05, FR-10 | H | 輸入 completed/inProgress/planned 與 plan items | 情境正確包含/排除；規劃不寫入 records；itemContribution 標計入/超額/重複/待分類；diff 正確 | 無 |
| TC-08 | checklist 推導與 override | FR-07, FR-22 | H | 同名 failed 與 exempt 課程；override done 與 derived pending 衝突 | failed 不滿足 exists；exempt 可作為證據；override 優先、衝突旗標、清除後恢復 derived | 無 |
| TC-09 | 113 資工 seed 行為 | FR-04, FR-07, FR-17 | H | 以 113 CSE seed 驗證通識 fallback、社會脈動無最低、跨域永續至少 2、B9K 第二外語、M57 系內選修 | 課名未標領域的通識先歸 CE general 待手動 tag；韓文／越南文不計博雅；M57 計 inner | 無 |
| TC-10 | 通用規則（虛構系所）與 115 商船 seed | FR-17 | M | 驗證任意 category id/label、aliases、tags、checklist，並評估 115 MMD seed | 不修改程式即可評估不同系所規則；標籤與名稱皆由規則讀取 | 無 |
| TC-11 | 規則測試案例解析與執行 | FR-20 | M | 解析合法／非法 testCases 並跑 `runRuleTestCase` | 合法可執行並比對 overall/總學分/分類/缺口；非法回欄位問題 | 無 |
| TC-12 | GPA 與 passingScore 一致 | FR-14, NFR-03 | H | 數字成績低於/高於規則 passingScore；0 學分與有學分的 exempt；同科重修 | 引擎與 GPA 對通過與取得學分一致；0 學分 exempt 不計、有學分 exempt 計入取得學分但不進平均；GPA 同科只計一次 | 無（純函式／DB 測試清理） |
| TC-13 | 計分規定 migration | FR-14 | M | `normalizeGradingSchemeState` 傳入舊版缺 points、含 passScore 的設定 | 補上預設 points、忽略 passScore、無效 selectedId 回 null | 無 |
| TC-14 | 登入、session、OIDC、cookie、同源 | FR-01, FR-21, NFR-04 | H | 跑 auth/cookies/oidc/session.db/http request 測試 | state/nonce/aud/sub/簽章驗證、cookie 屬性正確、撤銷即失效、不同源寫入 403 | 測試建立資料由 afterAll 清理 |
| TC-15 | 管理端草稿發布唯讀與副本 | FR-09, FR-15, FR-16 | H | admin 建立草稿 → 編輯 → 發布 → 再編輯 → 建立副本；非管理員動作 | 發布後 PUT 409；副本為新草稿；角色權限正確、同源檢查 | `createdRuleIds`／測試使用者 afterAll 清理 |
| TC-16 | 規則選用自動個人副本 | FR-06 | H | student 選用官方規則，再次選用；修改副本後 restore | 首次 copied=true、後續沿用同一副本；baseRuleId/hash 存在；restore 回官方內容 | 清理測試規則／使用者 |
| TC-17 | records／assignments／checklist DB 整合 | FR-03, FR-07 | H | 建立紀錄、指定分類與 tags、bulk 套用、checklist override/清除；改 passingScore | DB 持久化、狀態與 GPA 同步變化；tags 寫入並回傳；清除恢復 derived | 清理測試使用者（cascade） |
| TC-18 | 規劃多份、比較、驗證 | FR-10, FR-11 | H | 建方案 A/B、重複項目、無主檔手動項目、查詢 compare、呼叫 validate | 重複不重複計入；比較缺口正確；termCredits 檢查必執行（有主檔時 available=true，無主檔 false 並說明） | 清理測試使用者 |
| TC-19 | 通用匯入與撤銷 | FR-12 | H | 預覽缺學分 payload → 提交 → 補填再提交 → undo | 缺學分 invalid、提交 400；補填後新增/更新成功並寫 import_batches；undo 還原 | 清理測試使用者 |
| TC-20 | AI 提示詞與分類解析 | FR-13 | M | 建構規則含子分類與 >30 條 classify，呼叫 `buildClassificationPrompt`；驗證分類結果 | 提示詞含主分類、typeMap、全部子分類、可用標籤、完整 classify、課程欄位；非法 categoryId/regex 被拒 | 無 |
| TC-21 | CSV／欄位對應／匯入驗證 | FR-12 | M | 解析 CSV、自動欄位、缺學分預覽、補填；非法 schema | 正確對應 name/code/credits/term/status/score；缺學分 invalid，補填後 add | 無 |
| TC-22 | 進度頁 UI 與分類標籤 | FR-05, FR-07, FR-08 | M | 渲染 ProgressPage；切換三視角、檢查子分類無最低文字、缺少清單、手動勾選領域標籤 | 顯示四段摘要、子分類上下限、缺少：指定課程；toggle 呼叫不同 scenario；標籤呼叫 `setAssignment` | cleanup |
| TC-23 | 成績頁 UI | FR-14 | M | 渲染有資料／空資料 GradesPage；開啟自訂計分 dialog | 顯示規則 passingScore、GPA 摘要、趨勢；空資料引導；dialog 不含及格線設定 | cleanup + localStorage |
| TC-24 | 修課紀錄頁 UI | FR-03 | M | 列表搜尋、新增必填驗證、編輯、刪除、分數／學期格式錯誤 | 對應 API 呼叫與欄位驗證、錯誤 alert 顯示、失敗不送出 | cleanup |
| TC-25 | 規則編輯器與表單元件 | FR-09, FR-13 | M | 渲染 RuleEditorForm、展開進階、儲存、AI 產生 | 進階預設收起並顯示項數；展開見 JSON 區；儲存回傳驗證後規則與 visibility | cleanup |
| TC-26 | 帳戶／偏好／頭像／全域搜尋元件 | FR-19 | M | 帳戶選單、設定對話框、頭像裁切驗證、搜尋 dialog、focus ring／theme | 正確呼叫 API、驗證檔案格式與大小、鍵盤操作與 focus 樣式 | cleanup |
| TC-27 | 課程主檔 API 與 ingestion | FR-18 | M | `catalog.test.ts` 分頁、LIKE 跳脫、非法參數、404；ingestion CLI 實跑 | API 回傳正確格式與錯誤碼；115-2 `--all` ingestion 筆數與抽樣檢查（見 §5.1） | 測試 DB 隔離；真實目錄資料保留 |
| TC-28 | 規則覆蓋、文件連結、OpenAPI | NFR-07, NFR-09 | M | `check:docs`、`verify-rule-coverage.mjs`、`redocly lint` | 0 壞連結、46/46 對照、OpenAPI valid | 無 |
| TC-29 | 遷移鏈與 0040 Down | NFR-08 | H | `npm run test:migrations` 建立臨時 DB 執行全部 migrations 與 0040 Down | 38 migrations 成功、新表存在舊表移除、Down 移除新表 | 自動 drop 臨時 DB |
| TC-30 | 純引擎效能 | NFR-02 | M | `npm run verify:perf`：200 筆×300 次 evaluate | P95 < 100 ms（實測 23.35 ms，見 §5.1）；腳本失敗即非 0 | 無 |
| TC-31 | 規劃頁 UI 與互動 | FR-10, FR-11 | H | 渲染 PlanPage：未選規則／無紀錄引導；載入方案 A／B；手動新增項目；儲存（updatePlan 帶完整 items）；驗證器顯示 termCredits 問題；比較兩方案顯示缺口；課程主檔搜尋並帶入開課快照；新增／刪除規劃 | 引導按鈕導頁正確；updatePlan 收到項目與名稱；驗證訊息與缺口卡顯示；searchCourses／getCourse 呼叫參數正確；createPlan／deletePlan 成功 | cleanup + 清 mocks |
| TC-32 | 通用匯入對話框 UI | FR-12, FR-13 | H | 渲染 ImportDialog：貼上 CSV → 欄位對應 → 預覽（一筆新增、一筆缺學分）→ 缺學分不可勾選 → 補填 3 學分 blur 更新預覽 → 匯入；AI 分頁顯示未驗證標示與提示詞、貼回 JSON 驗證；非法 JSON 與無法解析表格顯示錯誤 | previewImport 參數含解析後 payload；預覽筆數更新後 commitImport 收到 indexes=[0,1] 與 source='csv'；onImported 與關閉呼叫；錯誤顯示且不呼叫 API | cleanup + 清 mocks |
| TC-33 | AI 分類對話框 UI | FR-07, FR-13 | H | 渲染 ClassifyDialog：載入目前規則與紀錄；檢查提示詞含主分類／子分類／標籤／classify／課程欄位；貼入不存在分類顯示錯誤且停用套用；合法 JSON 含未知 key 顯示提示與預覽；套用；未選規則提示 | 提示詞完整；非法結果不呼叫 applyAssignmentsBulk；合法結果呼叫 `applyAssignmentsBulk([{ key:'B9M01ZKU', categoryId:'CE', tags:['domainSociety'] }])` 並觸發 onApplied／關閉 | cleanup + 清 mocks |
| TC-34 | 管理端規則與帳號頁 UI | FR-09, FR-15, FR-16 | H | 渲染 AdminHomePage（列表／搜尋／建立副本／刪除／載入失敗重試）與 AdminUsersPage（搜尋／角色選單／sysadmin 不可改／無權限錯誤）；驗證 problemTitle 對 400／422 驗證錯誤的分類 | 列表筆數與篩選正確；copy／delete API 參數正確並導頁；角色更新呼叫 setUserRole；無權限顯示「沒有權限」；400/422 `RULE_VALIDATION_FAILED` 顯示「規則內容未通過驗證」 | cleanup + 清 mocks |
| TC-35 | 100 並發 API 負載測試 | NFR-01, NFR-02 | H | 對執行中本機 API（Node + PostgreSQL）與 Render 部署執行 `npm run verify:load -- --concurrency 100 --requests 500`，混合 8 個端點（進度／紀錄／GPA／規劃／規則選用／課程主檔／匯入／個人資料） | 本機：錯誤率 <1%、P95 <1.5 秒（實測 0%、P95 731.33 ms）；部署：同腳本記錄實際結果（0%、P95 3166.18 ms，未達門檻列入 D-15）；輸出 `load-test-summary.json` 與 `load-test-deployment-summary.json` | 測試資料為 Demo dev-sysadmin 帳號，無寫入操作；可重複執行 |
| TC-36 | 覆蓋率量測 | NFR-07 | M | `npm run test:coverage` 執行全部單元／元件測試並輸出 v8 覆蓋率摘要 | 產出 Statements／Branches／Functions／Lines 指標（實測 65.27%／60.00%／57.01%／68.11%）；不強制門檻，作為補測試依據 | 無（產物列入 .gitignore） |
| TC-37 | AIS adapter 與同步 UI | FR-02, NFR-04 | H | 執行 `server/ais/*.test.ts` 與 `SyncDialog.test.tsx` fixtures；另於部署環境以真實學號／密碼／驗證碼人工 smoke AIS 同步 | fixture 驗證公開目錄查詢、登入表單、驗證碼、選單與成績 parser；密碼不落庫／日誌／前端且 client boundary 通過；人工 smoke 成功寫入紀錄、失敗保留舊資料並顯示錯誤 | 測試使用者 afterAll 清理；人工測試後登出 |

### 3.2 自動化測試分層與檔案對照

| 層 | 檔案 | 主要覆蓋 |
| --- | --- | --- |
| L0 規則 | `src/rules/engine.test.ts`、`cse113Seed.test.ts`、`genericRule.test.ts`、`testCases.test.ts`、`planValidator.test.ts` | 引擎、seed、通用規則、測試案例、規劃驗證 |
| L0 匯入／GPA | `src/import/aiPrompts.test.ts`、`csv-payload.test.ts`、`schema.test.ts`、`prompt.test.ts`、`options.test.ts`、`src/grades/gpa.test.ts`、`gradingSchemes.test.ts` | 提示詞、CSV／JSON 匯入、GPA、計分規定 |
| L0 其他 | `src/terms/term.test.ts`、`src/utils/csv.test.ts`、`src/lib/utils.test.ts`、`src/courses/category.test.ts`、`src/api/client.test.ts`、`src/components/avatar/cropImage.test.ts`、`src/components/layout/typography.test.ts` | 學期、CSV、API client、圖像裁切、字體 tokens |
| L1 UI | `src/pages/ProgressPage.test.tsx`、`GradesPage.test.tsx`、`RecordsPage.test.tsx`、`PlanPage.test.tsx`、`AdminPages.test.tsx`；`src/components/ImportDialog.test.tsx`、`ClassifyDialog.test.tsx`、`AccountMenu.test.tsx`、`AccountSettingsDialog.test.tsx`、`AdminAccessGate.test.tsx`、`GlobalSearch.test.tsx`、`ProfileForm.test.tsx`、`RuleEditorForm.test.tsx`、`SyncDialog.test.tsx` | 主要學生頁（含規劃頁）、匯入與 AI 分類對話框、管理端規則／帳號、規則表單、帳戶與同步 |
| L0/L1 後端單元 | `server/app.test.ts`、`server/http/request.test.ts`、`server/auth/cookies.test.ts`、`server/auth/oidc.test.ts`、`server/routes/account.test.ts`、`catalog.test.ts`、`demo.test.ts`、`preferences.test.ts` | envelope／錯誤處理、同源、OIDC、cookie、頭像、目錄 API |
| AIS adapter | `server/ais/direct-query.test.ts`、`live-preflight.test.ts`、`menu-postback.test.ts`、`navigation.test.ts`、`transport.test.ts`、`server/ais/upstream/protocol/ais/protocol-error.test.ts` | 公開目錄查詢路徑、選單 postback、傳輸安全限制、protocol 錯誤 |
| L2 DB 整合 | `server/routes/unified.db.test.ts`、`server/routes/auth.db.test.ts`、`server/auth/session.db.test.ts` | 真實 PostgreSQL 的規則副本、驗證錯誤、發布唯讀、records/assignments/checklist、規劃／比較、匯入／撤銷、權限、auth session |
| 遷移／腳本 | `scripts/db/migration-file.test.mjs`、`npm run test:migrations` | 純 SQL migration 切段、BOM、Up/Down |

### 3.3 測試設計方法（Best Practice）

| 方法 | 應用例子 |
| --- | --- |
| 等價分割 | 分數 `< passingScore`／`= passingScore`／`> passingScore`；狀態 passed／failed／inProgress／exempt／transfer；規則 match 白名單各欄位與非法欄位 |
| 邊界值 | 學分 0／60、分數 0／100、分類上限 6 與 overflow、子分類 min 0／min 2／max 4、匯入 500 筆上限、規劃 100 項上限、匯入 indexes 0 與缺學分 |
| 狀態轉移 | 匯入 Parsed→Previewed→InvalidEntry→Committed→Undone；規則 draft→published→409→copy；checklist override→restore；規劃項目重複／超額／計入 |
| 錯誤猜測與安全 | 規則含 `regex` 被拒、同源檢查失敗 403、未登入 401、角色不足 403、重複撤銷 409、超大 body、頭像 magic bytes 驗證、client bundle 不得含憑證 |
| 真實資料回歸 | 63 筆 tky 紀錄與 113 CSE seed 核對（微積分 alias、`28-` 前綴、M57 系內選修、社會企業→domainSociety）；115-2 全校課程主檔抽樣 |
| 白箱與介面隔離 | 匯入對話框 mock API 僅驗證 payload／indexes；ClassifyDialog 驗證驗證器與批次套用；DB 測試用真 PostgreSQL service，CI 不使用外部 secrets |
| 效能與負載 | `verify:perf` 純引擎 200×300 次；`verify:load` 100 並發×500 請求混合端點，輸出 JSON 與門檻判定 |

---

## <span id="t4">4. 測試工作指派與時程 (Personnel and Schedule)</span>

### 4.1 測試成員

| 姓名 | 職責 |
| --- | --- |
| tky-kevin | 組長／架構與整合、需求與文件最終校對、跨領域測試協調 |
| Yili-code | 規則／測試：引擎、schema、seed 測試、測試案例與驗證證據 |
| Fritzcoding | 後端：API、認證、DB migration、catalog ingestion、DB 整合測試 |
| MickXie | 前端：設計系統、規則／管理頁元件、帳戶與 UI 測試 |
| OscarAFK-code | 前端：學生頁（進度／成績／規劃／紀錄）與學生 API 整合測試 |

### 4.2 時程

| 階段 | 期間 | 測試重點 |
| --- | --- | --- |
| Iteration 1 | 2026/10–10/21 | 基本 Demo、效能基準、需求與線稿核對 |
| Iteration 2 | 2026/11/16–11/18 | AIS adapter、規則包與管理流程、課程主檔、CSV、UI 修正 |
| Iteration 3 | 2026/12/19–12/22 | 統一規則引擎重構、個人副本、規劃比較、AI 匯入與分類、GPA 合併、通用性、最終測試與文件更新 |
| 最終品質補強 | 2026/12/22–12/23 | 補齊 PlanPage／ImportDialog／ClassifyDialog／AdminPages 測試、100 並發本機與部署負載測試、覆蓋率、文件一致性校對與 PDF 匯出 |

> 專案工作與 PR 以 GitHub Projects／Issues／PR 追蹤（[看板](https://github.com/users/tky-kevin/projects/2)、[PR 列表](https://github.com/tky-kevin/UniDays/pulls)）。

---

## <span id="t5">5. 測試結果與分析 (Test Results and Analysis)</span>

### 5.1 測試結果（2026/12/23 最終執行）

#### 5.1.1 逐案測試結果

| 測試案例編號 | 測試結果 (Pass/Fail) | 註解 |
| --- | --- | --- |
| TC-01 | Pass | 規則 schema 白名單與非法輸入 |
| TC-02 | Pass | 分類優先序與排除 |
| TC-03 | Pass | 重修去重與最佳分數 |
| TC-04 | Pass | 分類上限與 overflowTo |
| TC-05 | Pass | 子分類 tags／min／max |
| TC-06 | Pass | requirements alias 與課名序號前綴 |
| TC-07 | Pass | 三種情境與規劃項目 |
| TC-08 | Pass | checklist 推導與 override |
| TC-09 | Pass | 113 資工 seed 行為 |
| TC-10 | Pass | 通用規則（虛構系所）與 115 商船 seed |
| TC-11 | Pass | 規則測試案例解析與執行 |
| TC-12 | Pass | GPA 與 passingScore 一致 |
| TC-13 | Pass | 計分規定 migration |
| TC-14 | Pass | 登入、session、OIDC、cookie、同源 |
| TC-15 | Pass | 管理端草稿發布唯讀與副本 |
| TC-16 | Pass | 規則選用自動個人副本 |
| TC-17 | Pass | records／assignments／checklist DB 整合 |
| TC-18 | Pass | 規劃多份、比較、驗證 |
| TC-19 | Pass | 通用匯入與撤銷 |
| TC-20 | Pass | AI 提示詞與分類解析 |
| TC-21 | Pass | CSV／欄位對應／匯入驗證 |
| TC-22 | Pass | 進度頁 UI 與分類標籤 |
| TC-23 | Pass | 成績頁 UI |
| TC-24 | Pass | 修課紀錄頁 UI |
| TC-25 | Pass | 規則編輯器與表單元件 |
| TC-26 | Pass | 帳戶／偏好／頭像／全域搜尋元件 |
| TC-27 | Pass | 課程主檔 API 與 ingestion（bounded，抽樣通過） |
| TC-28 | Pass | 規則覆蓋、文件連結、OpenAPI |
| TC-29 | Pass | 遷移鏈與 0040 Down |
| TC-30 | Pass | 純引擎效能 P95 23.35 ms（門檻 <100 ms） |
| TC-31 | Pass | 規劃頁 UI 與互動 |
| TC-32 | Pass | 通用匯入對話框 UI |
| TC-33 | Pass | AI 分類對話框 UI |
| TC-34 | Pass | 管理端規則與帳號頁 UI |
| TC-35 | Pass | 本機通過（P95 731.33 ms）；Render 免費方案 P95 3166.18 ms 未達門檻，列 D-15 |
| TC-36 | Pass | 覆蓋率量測完成（65.27%／60.00%／57.01%／68.11%） |
| TC-37 | Pass | AIS adapter／SyncDialog 自動 fixture 通過；真人 AIS smoke 待人工（§5.4） |
| **RATE** | **100%** | **37 / 37 通過**（自動化測試 261 / 261 全數通過） |

#### 5.1.2 執行摘要

| 檢查 | 指令 | 結果 |
| --- | --- | --- |
| 單元／元件／後端單元 | `npm test` | **48 檔、245 測試全數通過**（22.56 秒） |
| DB 整合 | `npm run test:db` | **3 檔、16 測試全數通過**（7.00 秒） |
| 遷移鏈 | `npm run test:migrations` | 38 migrations applied；新表存在、舊表移除；0040 Down OK |
| 型別檢查（前端＋後端） | `npx tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.server.json --noEmit` | 通過 |
| 建置與 client boundary | `npm run build` | 通過（`PASS: browser assets exclude AIS credentials, protocol, cookies and raw fixtures.`） |
| 純引擎效能 | `npm run verify:perf` | 200 筆×300 次：min 7.55／p50 9.46／**p95 23.35**／max 25.61 ms（門檻 P95 < 100 ms） |
| 100 並發負載（本機） | `npm run verify:load -- --url http://127.0.0.1:3210 --concurrency 100 --requests 500` | **500/500 HTTP 200、錯誤率 0%、P95 731.33 ms、P99 786.13 ms**（門檻 <1%／P95 <1500 ms，通過） |
| 100 並發負載（Render 免費方案） | 同上，url 改 `https://unidays-4ves.onrender.com` | **500/500 HTTP 200、錯誤率 0%、P95 3166.18 ms、P99 3940.13 ms**（錯誤率通過、P95 未達 1.5 秒，列入 D-15 與 §5.4） |
| 覆蓋率 | `npm run test:coverage` | Statements **65.27%**（3030/4642）、Branches **60.00%**（2777/4628）、Functions **57.01%**（589/1033）、Lines **68.11%**（2737/4018） |
| 文件連結 | `npm run check:docs` | 掃描 docs/data Markdown，0 壞連結 |
| 規則覆蓋對照 | `node scripts/verify-rule-coverage.mjs` | 46/46 mapped（6 筆 clauseId:null 附理由） |
| OpenAPI | `npx redocly lint docs/design/openapi.yaml` | valid（0 error） |
| 真實資料人工核對 | 63 筆 tky 紀錄與 113 CSE seed | 必修缺 `資工系專題(二)`、`資訊專題討論`（AIS 無紀錄）；核心選修已完成 3 門、含修課中達標；社會企業已手動標社會脈動；詳見 §5.2 修正紀錄 |
| 課程主檔 ingestion（115-2 全校） | `catalog:ingest --term 115-2 --all` ＋ `catalog:details --jobs 4` | 1953 門課、2293 筆開課；明細 2293 筆寫入、0 失敗；先修 1840 列；`course_catalog_sync_state` 2 筆 ok |
| 線上 smoke test（Render） | `GET /healthz`、`/auth/demo`、`/api/me/progress`、`/api/courses/B01012YN`、`/auth/google/start` | 全部 200／302；Demo 身分 dev-admin／dev-student／dev-sysadmin；dev-student 63 筆紀錄、總計入 138 學分；Google redirect_uri 指向新網址 |

**通過率**：自動化測試 **261 / 261**（245 unit/component + 16 DB），100%；遷移、型別、建置、文件、OpenAPI 與本機負載測試全數通過。部署端負載測試錯誤率通過但延遲未達門檻，已誠實記錄於 D-15。

### 5.2 缺失報告（Defect Tracking）

| 缺失標號 | 缺失嚴重性 | 缺失說明 | 測試案例編號 | 缺失負責人 | 修復狀態 | 修復說明 |
| --- | --- | --- | --- | --- | --- | --- |
| D-01 | High | AIS 只寫「微積分」缺上／下，導致指定必修 `微積分(上)/(下)` 遭誤判缺漏 | TC-09 | Yili-code | Closed | requirement `aliases` 以課號 B5711M97／B5721M97 對應上／下 |
| D-02 | High | 課名 `28-資工系專題(一)` 帶教學務序號前綴，對不到指定必修 | TC-06、TC-09 | Yili-code | Closed | `courseInList` 正規化去除開頭 `28-` 序號；新增 `nameContains 資工系專題` |
| D-03 | High | `exists` checklist 推導被同名 failed 課程滿足 | TC-08 | Yili-code | Closed | 改為僅 passed／exempt 證據；補測試 |
| D-04 | High | 舊 `B9` 前綴分類把第二外語（韓文／越南文）誤計博雅 | TC-09 | Yili-code | Closed | 移除 B9 fallback，改用 `type:通識` → CE general；第二外語走 ELE（外系／額外共同教育） |
| D-05 | High | 課名未寫領域的通識（社會企業經營與行銷〈全球〉）無法自動歸入社會脈動，AI 分類提示詞也只列 3 個主分類且截斷線索 | TC-22、TC-33 | OscarAFK-code、Yili-code | Closed | 進度頁新增領域／標籤 Popover；提示詞動態列主分類、typeMap、子分類、可用標籤、完整 classify、課程欄位；手動指定 `domainSociety` 驗證 |
| D-06 | Medium | 社會脈動子分類顯示「已計 0／上限 4」未說明無最低，易誤解法規 | TC-22 | OscarAFK-code | Closed | 子分類顯示改為「已計 X／無最低（上限 4）」；跨域永續顯示「至少 2（上限 4）」 |
| D-07 | Medium | 資工系碩士班 M57 課程（資料探勘／軟體設計）未計入系內選修 | TC-09 | Yili-code | Closed | 新增 M57 → ELE inner 分類 |
| D-08 | Medium | 指定課程門檻只顯示已符合數量，未列出缺少課程名稱，造成「必修不是修滿了嗎」疑惑 | TC-22 | OscarAFK-code | Closed | 門檻列新增「缺少：…」清單 |
| D-09 | Medium | GPA 與引擎及格判定各自維護，設定 passScore 容易不一致 | TC-12、TC-23 | Fritzcoding、Yili-code | Closed | `passingScore` 唯一來源、共用 `isPassed`；移除 GPA passScore 參數與設定 |
| D-10 | Medium | Accordion 展開高度依賴 Radix CSS 變數導致無法展開 | TC-25 | MickXie | Closed | 改用 CSS grid rows `0fr → 1fr` |
| D-11 | Low | Toast 位置可能遮擋 header／操作區 | TC-22、TC-31 | MickXie | Closed | Toaster 移至內容右上並以 CSS 變數對齊 |
| D-12 | Low | 課程主檔測試假設 DB 必為空，背景 ingestion 匯入後誤失敗 | TC-18 | Fritzcoding | Closed | 測試改驗 `available` 為 boolean 且 termCredits 檢查必存在 |
| D-13 | Low | 前端存在未使用的舊 `categoryForRequirementKind` 假設 CE/REQ/ELE | TC-10 | MickXie | Closed（保留為未引用工具） | 引擎與頁面不依賴；引擎已由 `genericRule.test.ts` 驗證任意 ID |
| D-14 | Medium | 文件範例與實作不一致：SDD progress 回應 `advancedCount: 71`（實際 77）、匯入提交回應誤寫 `{batchId, applied, records}`（實際 `{batchId, added, updated, skipped}`）、api-spec／OpenAPI 把規則驗證失敗列為 422（實作回 400）、SDD `sessions` 主鍵欄位誤寫、body 上限說明過時 | TC-28 | tky-kevin | Closed | 修正 SDD／api-spec／OpenAPI／STD／README 與實際回應、錯誤碼與 schema 一致；新增規則驗證 400 的 DB 測試 |
| D-15 | Medium | Render 免費方案在 100 並發×500 請求下 P95 3.17 秒，未達 NFR-01 1.5 秒目標（錯誤率 0%）；本機同腳本 P95 0.73 秒通過 | TC-35 | Fritzcoding（部署）、tky-kevin（文件） | Open | 已記錄環境限制（free plan 共享 CPU／512 MB）與量測證據；建議升級 ≥1 vCPU 方案或水平擴展，並列入 §5.4 已知限制 |
| D-16 | Low | 管理端 `problemTitle` 只處理 422 驗證錯誤，實際 API 回 400 `RULE_VALIDATION_FAILED` 時顯示通用「操作失敗」 | TC-34 | MickXie | Closed | `problemTitle` 同時處理 400／422 的 `RULE_VALIDATION_FAILED` 與 `RULE_TEST_FAILED`，補單元測試 |

### 5.3 非功能需求驗證結果

| NFR | 驗證結果 |
| --- | --- |
| NFR-01 最大同時使用人數 100 | **本機通過**：100 並發×500 請求混合 8 端點（progress／records／gpa／plans／rule-selection／courses／imports／profile），0% 錯誤、P95 **731.33 ms**、P99 786.13 ms（門檻 <1%／<1500 ms），證據 `docs/requirements/validation/load-test-summary.json`。**部署（Render free）**：0% 錯誤、P95 **3166.18 ms**、P99 3940.13 ms，未達延遲門檻；free plan 共享 CPU／512 MB 低於設計規格（≥1 vCPU／1 GB），列為 D-15 與 §5.4。 |
| NFR-02 回應時間 | 純引擎 200 筆×300 次 P95 **23.35 ms**（門檻 <100 ms）。本機 HTTP 混合 API 100 並發 P95 731 ms（通過 <1.5 秒）；部署端單一／低負載請求正常（`/healthz` 約 0.8 秒；DB tests 16 請求與多步驟流程 7 秒內），100 並發部署 P95 3166 ms 超標列 D-15。 |
| NFR-03 正確性 | engine／gpa／DB 整合測試通過；DB 測試驗證改 passingScore 後 records、progress、GPA 同步一致；規則測試案例與 seed 覆蓋 113／115／虛構系所。 |
| NFR-04 安全性 | OIDC PKCE/state/nonce、session hash、cookie flags、同源檢查、頭像 magic bytes、client boundary 檢查、角色存取全部通過自動測試；錯誤 envelope 不洩漏 stack；密碼不落庫不進日誌。 |
| NFR-05 隱私 | 所有使用者資料以 user_id 範圍查詢；公開規則唯讀；AI 無伺服器 key、密碼不入庫；`.env*` 不進版控；頭像只接受 PNG/JPEG/WebP ≤256 KB 並存於 DB。 |
| NFR-06 可用性 | mobile 390×844 截圖與 typography／focus 測試；警示與狀態有文字；鍵盤操作與 focus trap；跨瀏覽器僅 Chromium 自動化，其他需人工。 |
| NFR-07 可維護性 | 共用 schema、48 測試檔（245 單元／元件＋16 DB）、CI jobs、文件與 OpenAPI 檢查通過；覆蓋率 Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%；規則與引擎無系所硬編碼。 |
| NFR-08 可靠性 | DB 約束、唯一副本、發布唯讀、匯入可撤銷、migration Up/Down 測試通過；`/healthz` 檢查 DB 狀態。 |
| NFR-09 可追溯 | SRD／SDD／STD 互相連結且 `check:docs` 通過；data/rules 來源 manifest 與 SHA-256；US→FR→TC 矩陣完整；文件版本 2.2 同步。 |

### 5.4 已知限制（未完成之驗收）

1. **部署端 100 並發延遲未達 NFR-01**：Render free plan 共享 CPU／512 MB 下 P95 3.17 秒（錯誤率 0%）；本機應用層 P95 0.73 秒已通過。需升級至 ≥1 vCPU／1 GB（或水平擴展）後重跑 `verify:load` 方可視為部署端達標。
2. **Render 免費方案休眠**：閒置約 15 分鐘後會休眠，首次請求需 cold start（可能數十秒或 502）；GitHub Actions `keepalive.yml` 為 best effort，scheduled workflow 可能延遲或略過，必要時手動 `gh workflow run keepalive.yml`。
3. **真實 Google OAuth 與 AIS 登入**：CI 無 secrets，僅以 fixtures／scripted transport 驗證；Google Cloud Console 需設定正式 redirect URI `https://unidays-4ves.onrender.com/auth/callback`，AIS 同步需真實學號密碼人工 smoke test。
4. **E2E Playwright 與跨瀏覽器**：E2E 腳本未納入 CI；互動流程由元件測試＋DB 整合測試＋人工操作覆蓋；Safari／Firefox 完整人工驗收未全數完成。
5. **AI 分類結果與規則的持久化綁定**：`assignments` 未帶 `rule_id`；切換不同系所規則時舊指定可能不適用（SDD 設計議題 5）。
6. **課程主檔為 bounded ingestion**：若某學期／系所未匯入，課程搜尋為空，規劃驗證只進行每學期學分檢查並標示 `available=false`。

---

## <span id="t6">6. 追溯表 (Traceability Matrix)</span>

> 一需求一列；每列皆有對應測試案例且 Verification 為 `Verified`。部署或人工限制以括號註明並見 §5.4／D-15。

| Req. No. | Test Case # | Verification |
| --- | --- | --- |
| FR-01 | TC-14 | Verified |
| FR-02 | TC-37 | Verified（fixture；真人 smoke 見 §5.4） |
| FR-03 | TC-17、TC-24 | Verified |
| FR-04 | TC-01、TC-02、TC-03、TC-04、TC-05、TC-06、TC-09 | Verified |
| FR-05 | TC-07、TC-22 | Verified |
| FR-06 | TC-16 | Verified |
| FR-07 | TC-02、TC-05、TC-17、TC-22、TC-33 | Verified |
| FR-08 | TC-05、TC-06、TC-22 | Verified |
| FR-09 | TC-15、TC-25、TC-34 | Verified |
| FR-10 | TC-07、TC-18、TC-31 | Verified |
| FR-11 | TC-18、TC-31 | Verified |
| FR-12 | TC-19、TC-21、TC-32 | Verified |
| FR-13 | TC-20、TC-25、TC-32、TC-33 | Verified |
| FR-14 | TC-12、TC-13、TC-23 | Verified |
| FR-15 | TC-15、TC-34 | Verified |
| FR-16 | TC-15、TC-34 | Verified |
| FR-17 | TC-09、TC-10 | Verified |
| FR-18 | TC-27 | Verified（API；外部目錄見 §5.4） |
| FR-19 | TC-26 | Verified |
| FR-20 | TC-11 | Verified |
| FR-21 | TC-14 | Verified |
| FR-22 | TC-08 | Verified |
| NFR-01 | TC-35 | Verified（本機；部署 Partial 見 D-15） |
| NFR-02 | TC-30、TC-35 | Verified（本機；部署高負載見 D-15） |
| NFR-03 | TC-12、TC-16、TC-17 | Verified |
| NFR-04 | TC-14、TC-15、TC-17、TC-37 | Verified |
| NFR-05 | TC-14、TC-17、TC-26 | Verified |
| NFR-06 | TC-22、TC-23、TC-24、TC-25、TC-26、TC-31、TC-32、TC-33、TC-34 | Verified（Chromium；跨瀏覽器待人工） |
| NFR-07 | TC-01、TC-28、TC-29、TC-36 | Verified |
| NFR-08 | TC-15、TC-17、TC-19、TC-29 | Verified |
| NFR-09 | TC-28 | Verified（SRD／SDD／STD 版本 2.2） |
