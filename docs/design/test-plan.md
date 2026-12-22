# UniDays（NTOUER Academic Planner）測試文件（TD／STD）

- **系統名稱**：UniDays — 通用畢業檢核與修課規劃平台
- **專案名稱**：NTOUER Academic Planner（Iteration 3 最終交付）
- **文件版本**：2.0（Iteration 3 最終版）
- **撰寫日期**：2026/12/22
- **發展者**：tky-kevin、Fritzcoding、MickXie、OscarAFK-code、Yili-code

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1 | 初版測試文件（I1） | 2026/11/26 |
| 0.2 | 新增 Iteration 2 測試案例與 DB／遷移測試 | 2026/12/20 |
| 2.0 | 對齊最終統一引擎架構：更新測試範圍、環境、44 檔 228 測試＋DB 15 測試＋遷移測試結果、NFR 效能基準、缺陷紀錄與需求追溯矩陣；專案管理改為 GitHub Projects | 2026/12/22 |

## 目錄

1. [測試目的與接受準則](#t1)
2. [測試環境](#t2)
3. [測試案例](#t3)
4. [測試工作指派與時程](#t4)
5. [測試結果與分析](#t5)
6. [追溯表](#t6)

---

## <span id="t1">1. 測試目的與接受準則 (Objectives and Acceptance Criteria)</span>

### 1.1 系統範圍

本測試驗證 Iteration 3 最終版（本 repo 之統一規則引擎與 Web 應用），包含：

- 規則引擎 `evaluate()`、schema 驗證、中文敘述、測試案例 runner、規劃驗證器（`src/rules/`）
- 通用匯入 `ntouer.import/v1`、CSV／欄位對應、AI 提示詞與 `ntouer.classify/v1` 驗證（`src/import/`）
- GPA 與計分規定（`src/grades/`）
- 前端頁面與互動：進度、成績、規劃、修課紀錄、規則編輯、管理端、帳戶／偏好（`src/pages/`, `src/components/`）
- 後端 REST API、認證／session／同源檢查、資料庫存取與遷移（`server/`, `db/`）
- AIS adapter（fixtures 與 scripted transport；不要求真實外部帳號進 CI）
- 文件連結、OpenAPI 規格、規則覆蓋對照（`docs/`, `data/rules/`）

不在自動化範圍：真實 Google OAuth 帳號登入、真實 AIS 驗證碼登入、100 並發壓力測試、跨瀏覽器 E2E 錄影；列於 §5.4 已知限制。

### 1.2 測試接受準則

1. 所有自動化測試（單元／元件／DB 整合／遷移）全數通過，0 失敗。
2. TypeScript 前後端型別檢查、Vite production build、client boundary 檢查通過。
3. 文件相對連結檢查 0 壞連結；OpenAPI `redocly lint` 無 error；113 資工 coverage 對照 46/46（6 筆 null 附理由）。
4. 核心 NFR 可量化驗證：純引擎 200 筆紀錄 P95 < 100 ms（本機實測 11.39 ms）。
5. 發現的缺陷需建立紀錄、指定嚴重性、修復並補迴歸測試（§5.2）。

---

## <span id="t2">2. 測試環境 (Testing Environment)</span>

### 2.1 硬體需求

| 項目 | 規格 |
| --- | --- |
| 開發／測試主機 | x64 Windows 11 筆電（Intel Core Ultra 5 125H 級、32 GB RAM） |
| 正式部署目標 | 1 vCPU／1 GB RAM 以上容器，外部 PostgreSQL 16（Render 等 PaaS） |
| 使用者裝置 | 桌面 1366×768 以上、手機 390×844（實機或 headless Chrome 驗證） |

### 2.2 軟體需求

| 類別 | 版本／設定 |
| --- | --- |
| Runtime | Node.js v24.11.1（專案最低 22.12）；npm 11 |
| 前端 | React 19、Vite 7、TypeScript 7、Vitest 5、jsdom 29、Testing Library 16 |
| 後端 | TypeScript、`node:http`、`pg` 8、PostgreSQL 16（本機 Docker 或已套用 migration 的資料庫） |
| 瀏覽器 | Chromium（UI 驗證）；Chrome／Edge／Safari／Firefox 目標相容 |
| CI | GitHub Actions Ubuntu latest、Node 22.x、Postgres 16 service container |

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
| GitHub Actions `.github/workflows/ci.yml` | CI 自動執行 `web`、`docs`、`api` jobs |
| 人工檢視 | 真實 63 筆紀錄逐項核對、瀏覽器畫面（桌面／390×844）、真實帳號 AIS 同步 smoke test |

---

## <span id="t3">3. 測試案例 (Test Cases)</span>

> 自動化測試對應見 §3.2；完整逐檔測試名稱可由 `npm test` 輸出查閱。Severity：H＝金額／學分或權限錯誤；M＝功能失敗；L＝顯示或體驗。

### 3.1 主要測試案例規格

| ID | 名稱 | Reference | Severity | Instructions | Expected Result | Cleanup |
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
| TC-12 | GPA 與 passingScore 一致 | FR-14, NFR-03 | H | 數字成績低於/高於規則 passingScore；exempt；同科重修 | 引擎與 GPA 對通過與取得學分一致；exempt 不計取得學分；GPA 同科只計一次 | 無（純函式／DB 測試清理） |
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
| TC-30 | 純引擎效能 | NFR-02 | M | `npm run verify:perf`：200 筆×300 次 evaluate | P95 < 100 ms（實測 11.39 ms）；腳本失敗即非 0 | 無 |

### 3.2 自動化測試分層與檔案對照

| 層 | 檔案 | 主要覆蓋 |
| --- | --- | --- |
| L0 規則 | `src/rules/engine.test.ts`、`cse113Seed.test.ts`、`genericRule.test.ts`、`testCases.test.ts`、`planValidator.test.ts` | 引擎、seed、通用規則、測試案例、規劃驗證 |
| L0 匯入／GPA | `src/import/aiPrompts.test.ts`、`csv-payload.test.ts`、`schema.test.ts`、`prompt.test.ts`、`options.test.ts`、`src/grades/gpa.test.ts`、`gradingSchemes.test.ts` | 提示詞、CSV／JSON 匯入、GPA、計分規定 |
| L0 其他 | `src/terms/term.test.ts`、`src/utils/csv.test.ts`、`src/lib/utils.test.ts`、`src/courses/category.test.ts`、`src/api/client.test.ts`、`src/components/avatar/cropImage.test.ts`、`src/components/layout/typography.test.ts` | 學期、CSV、API client、圖像裁切、字體 tokens |
| L1 UI | `src/pages/ProgressPage.test.tsx`、`GradesPage.test.tsx`、`RecordsPage.test.tsx`；`src/components/AccountMenu.test.tsx`、`AccountSettingsDialog.test.tsx`、`AdminAccessGate.test.tsx`、`GlobalSearch.test.tsx`、`ProfileForm.test.tsx`、`RuleEditorForm.test.tsx`、`SyncDialog.test.tsx` | 主要學生頁、規則表單、管理權限、帳戶與同步 |
| L0/L1 後端單元 | `server/app.test.ts`、`server/http/request.test.ts`、`server/auth/cookies.test.ts`、`server/auth/oidc.test.ts`、`server/routes/account.test.ts`、`catalog.test.ts`、`demo.test.ts`、`preferences.test.ts` | envelope／錯誤處理、同源、OIDC、cookie、頭像、目錄 API |
| AIS adapter | `server/ais/direct-query.test.ts`、`live-preflight.test.ts`、`menu-postback.test.ts`、`navigation.test.ts`、`transport.test.ts`、`server/ais/upstream/protocol/ais/protocol-error.test.ts` | 公開目錄查詢路徑、選單 postback、傳輸安全限制、protocol 錯誤 |
| L2 DB 整合 | `server/routes/unified.db.test.ts`、`server/routes/auth.db.test.ts`、`server/auth/session.db.test.ts` | 真實 PostgreSQL 的規則副本、發布唯讀、records/assignments/checklist、規劃／比較、匯入／撤銷、權限、auth session |
| 遷移／腳本 | `scripts/db/migration-file.test.mjs`、`npm run test:migrations` | 純 SQL migration 切段、BOM、Up/Down |

---

## <span id="t4">4. 測試工作指派與時程 (Personnel and Schedule)</span>

### 4.1 測試成員

| 姓名 | GitHub | 主要職責 |
| --- | --- | --- |
| tky-kevin | `tky-kevin` | 組長／架構與整合、需求與文件最終校對、跨領域測試協調 |
| Yili-code | `Yili-code` | 規則／測試：引擎、schema、seed 測試、測試案例與驗證證據 |
| Fritzcoding | `Fritzcoding` | 後端：API、認證、DB migration、catalog ingestion、DB 整合測試 |
| MickXie | `MickXie` | 前端：設計系統、規則／管理頁元件、帳戶與 UI 測試 |
| OscarAFK-code | `OscarAFK-code` | 前端：學生頁（進度／成績／規劃／紀錄）與學生 API 整合測試 |

### 4.2 時程

| 階段 | 期間 | 測試重點 |
| --- | --- | --- |
| Iteration 1 | 2026/10–10/21 | 基本 Demo、效能基準、需求與線稿核對 |
| Iteration 2 | 2026/11/16–11/18 | AIS adapter、規則包與管理流程、課程主檔、CSV、UI 修正 |
| Iteration 3 | 2026/12/19–12/22 | 統一規則引擎重構、個人副本、規劃比較、AI 匯入與分類、GPA 合併、通用性、最終測試與文件更新 |

> 專案工作與 PR 以 GitHub Projects／Issues／PR 追蹤（[看板](https://github.com/users/tky-kevin/projects/2)、[PR 列表](https://github.com/tky-kevin/ntouer-academic-planner/pulls)）。

---

## <span id="t5">5. 測試結果與分析 (Test Results and Analysis)</span>

### 5.1 測試結果（2026/12/22 最終執行）

| 檢查 | 指令 | 結果 |
| --- | --- | --- |
| 單元／元件／後端單元 | `npm test` | **44 檔、228 測試全數通過**（18.26 秒） |
| DB 整合 | `npm run test:db` | **3 檔、15 測試全數通過**（3.72 秒） |
| 遷移鏈 | `npm run test:migrations` | 38 migrations applied；新表存在、舊表移除；0040 Down OK |
| 型別檢查（前端＋後端） | `npx tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.server.json --noEmit` | 通過 |
| 建置與 client boundary | `npm run build` | 通過（`PASS: browser assets exclude AIS credentials, protocol, cookies and raw fixtures.`） |
| 純引擎效能 | `npm run verify:perf` | 200 筆×300 次：min 7.22／p50 8.31／**p95 11.39**／max 16.35 ms（門檻 P95 < 100 ms） |
| 文件連結 | `npm run check:docs` | 掃描 docs/data Markdown，0 壞連結 |
| 規則覆蓋對照 | `node scripts/verify-rule-coverage.mjs` | 46/46 mapped（6 筆 clauseId:null 附理由） |
| OpenAPI | `npx redocly lint docs/design/openapi.yaml` | valid |
| 真實資料人工核對 | 63 筆 tky 紀錄與 113 CSE seed | 必修缺 `資工系專題(二)`、`資訊專題討論`（AIS 無紀錄）；核心選修已完成 3 門、含修課中達標；社會企業已手動標社會脈動；詳見 §5.2 修正紀錄 |
| 課程主檔 ingestion（115-2 全校） | `catalog:ingest --term 115-2 --all` ＋ `catalog:details --jobs 4` | 1953 門課、2293 筆開課；明細 2293 筆寫入、0 失敗；先修 1840 列；`course_catalog_sync_state` 2 筆 ok |

**通過率**：自動化測試 243 / 243（228 unit/component + 15 DB），100%；遷移與靜態檢查全數通過。

### 5.2 缺失報告（Defect Tracking）

| 編號 | 嚴重性 | 缺失說明 | 相關測試／發現方式 | 負責領域 | 修復狀態 | 修復說明 |
| --- | --- | --- | --- | --- | --- | --- |
| D-01 | High | AIS 只寫「微積分」缺上／下，導致指定必修 `微積分(上)/(下)` 遭誤判缺漏 | 真實 63 筆紀錄核對、`cse113Seed.test.ts` | 規則／測試 | Closed | requirement `aliases` 以課號 B5711M97／B5721M97 對應上／下 |
| D-02 | High | 課名 `28-資工系專題(一)` 帶教學務序號前綴，對不到指定必修 | 真實紀錄核對、`engine.test.ts` | 規則／測試 | Closed | `courseInList` 正規化去除開頭 `28-` 序號；新增 `nameContains 資工系專題` |
| D-03 | High | `exists` checklist 推導被同名 failed 課程滿足 | 引擎邊界測試 | 規則 | Closed | 改為僅 passed／exempt 證據；補測試 |
| D-04 | High | 舊 `B9` 前綴分類把第二外語（韓文／越南文）誤計博雅 | 真實紀錄核對、`cse113Seed.test.ts` | 規則 | Closed | 移除 B9 fallback，改用 `type:通識` → CE general；第二外語走 ELE（外系／額外共同教育） |
| D-05 | High | 課名未寫領域的通識（社會企業經營與行銷〈全球〉）無法自動歸入社會脈動，AI 分類提示詞也只列 3 個主分類且截斷線索 | 使用者回報、`ProgressPage.test.tsx`、`aiPrompts.test.ts` | 前端／規則 | Closed | 進度頁新增領域／標籤 Popover；提示詞動態列主分類、typeMap、子分類、可用標籤、完整 classify、課程欄位；手動指定 `domainSociety` 驗證 |
| D-06 | Medium | 社會脈動子分類顯示「已計 0／上限 4」未說明無最低，易誤解法規 | 使用者回報、`ProgressPage.test.tsx` | 前端 | Closed | 子分類顯示改為「已計 X／無最低（上限 4）」；跨域永續顯示「至少 2（上限 4）」 |
| D-07 | Medium | 資工系碩士班 M57 課程（資料探勘／軟體設計）未計入系內選修 | 真實紀錄核對、`cse113Seed.test.ts` | 規則 | Closed | 新增 M57 → ELE inner 分類 |
| D-08 | Medium | 指定課程門檻只顯示已符合數量，未列出缺少課程名稱，造成「必修不是修滿了嗎」疑惑 | 使用者回報、`ProgressPage.test.tsx` | 前端 | Closed | 門檻列新增「缺少：…」清單 |
| D-09 | Medium | GPA 與引擎及格判定各自維護，設定 passScore 容易不一致 | 重構設計、DB 整合測試 | 後端／規則 | Closed | `passingScore` 唯一來源、共用 `isPassed`；移除 GPA passScore 參數與設定 |
| D-10 | Medium | Accordion 展開高度依賴 Radix CSS 變數導致無法展開 | UI 驗證、`RuleEditorForm.test.tsx` | 前端 | Closed | 改用 CSS grid rows `0fr → 1fr` |
| D-11 | Low | Toast 位置可能遮擋 header／操作區 | UI 驗證 | 前端 | Closed | Toaster 移至內容右上並以 CSS 變數對齊 |
| D-12 | Low | 課程主檔測試假設 DB 必為空，背景 ingestion 匯入後誤失敗 | `npm run test:db` | 測試 | Closed | 測試改驗 `available` 為 boolean 且 termCredits 檢查必存在 |
| D-13 | Low | 前端存在未使用的舊 `categoryForRequirementKind` 假設 CE/REQ/ELE | 通用性檢查 | 前端 | Closed（保留為未引用工具） | 引擎與頁面不依賴；引擎已由 `genericRule.test.ts` 驗證任意 ID |

### 5.3 非功能需求驗證結果

| NFR | 驗證結果 |
| --- | --- |
| NFR-01 最大同時使用人數 100 | **未完成 load test**：本機驗證為單使用者＋純引擎基準；部署時需以 k6/JMeter 驗證 100 並發（已列 §5.4 待辦）。設計連線池 10、Postgres 交易輕量。 |
| NFR-02 回應時間 | 純引擎 200 筆 P95 **11.39 ms**（遠低於 100 ms 目標，`npm run verify:perf`）。HTTP API 本機平均 < 50 ms（DB 測試 15 請求＋多步驟流程總計 3.7 秒內完成）；部署端對端延遲待雲端量測。 |
| NFR-03 正確性 | engine／gpa／DB 整合測試通過；DB 測試驗證改 passingScore 後 records、progress、GPA 同步一致。 |
| NFR-04 安全性 | OIDC PKCE/state/nonce、session hash、cookie flags、同源檢查、頭像 magic bytes、client boundary 檢查、角色存取全部通過自動測試。 |
| NFR-05 隱私 | 所有使用者資料以 user_id 範圍查詢；公開規則唯讀；AI 無伺服器 key、密碼不入庫；`.env*` 不進版控。 |
| NFR-06 可用性 | mobile 390×844 截圖與 typography／focus 測試；警示與狀態有文字；跨瀏覽器僅 Chromium 自動化，其他需人工。 |
| NFR-07 可維護性 | 共用 schema、40+ 測試檔、CI jobs、文件與 OpenAPI 檢查通過。 |
| NFR-08 可靠性 | DB 約束、唯一副本、發布唯讀、匯入可撤銷、migration Up/Down 測試通過。 |
| NFR-09 可追溯 | SRD/SDD/TD 互相連結且 `check:docs` 通過；data/rules 來源 manifest 與雜湊。 |

### 5.4 已知限制（未完成之驗收）

1. 100 並發負載測試尚未在部署環境執行；目前僅有容量設計與純引擎基準。
2. 真實 Google OAuth、AIS 驗證碼同步、雲端部署網址線上 smoke test 需在部署環境人工完成（CI 無 secrets）。
3. E2E Playwright 腳本未納入 CI；互動流程由元件測試＋DB 整合測試＋人工操作覆蓋。
4. 跨瀏覽器（Safari/Firefox）完整人工驗收未全數完成。
5. AI 分類提示詞與目前規則動態綁定，但 `assignments` 未持久化綁定規則版本；切換不同系所規則時舊指定可能不適用（SDD 設計議題 5）。
6. 課程主檔為 bounded ingestion；若某學期／系所未匯入，課程搜尋為空，規劃驗證只進行每學期學分檢查。

---

## <span id="t6">6. 追溯表 (Traceability Matrix)</span>

| Req. No. | Test Case / 測試檔案 | Verification |
| --- | --- | --- |
| FR-01 | TC-14；`oidc.test.ts`、`cookies.test.ts`、`session.db.test.ts`、`auth.db.test.ts`、`demo.test.ts` | Verified |
| FR-02 | AIS adapter 測試、`SyncDialog.test.tsx`；真人 AIS 同步紀錄 | Verified（fixture）／Manual pending |
| FR-03 | TC-17、TC-24；`RecordsPage.test.tsx`、`unified.db.test.ts` | Verified |
| FR-04 | TC-01～TC-09、TC-30；`engine.test.ts`、`cse113Seed.test.ts`、`genericRule.test.ts` | Verified |
| FR-05 | TC-22；`ProgressPage.test.tsx`、`engine.test.ts` | Verified |
| FR-06 | TC-16；`unified.db.test.ts` | Verified |
| FR-07 | TC-02、TC-05、TC-17、TC-22；`ProgressPage.test.tsx`、`unified.db.test.ts` | Verified |
| FR-08 | TC-05、TC-06、TC-22；`cse113Seed.test.ts`、`ProgressPage.test.tsx` | Verified |
| FR-09 | TC-15；`RuleEditorForm.test.tsx`、`unified.db.test.ts` | Verified |
| FR-10、FR-11 | TC-07、TC-18；`planValidator.test.ts`、`unified.db.test.ts` | Verified |
| FR-12 | TC-19、TC-21；`csv-payload.test.ts`、`schema.test.ts`、`unified.db.test.ts` | Verified |
| FR-13 | TC-20、TC-22；`aiPrompts.test.ts`、`ProgressPage.test.tsx` | Verified |
| FR-14 | TC-12、TC-13、TC-23；`gpa.test.ts`、`gradingSchemes.test.ts`、`GradesPage.test.tsx`、`unified.db.test.ts` | Verified |
| FR-15、FR-16 | TC-15；`unified.db.test.ts`、`AdminAccessGate.test.tsx` | Verified |
| FR-17 | TC-09、TC-10；`genericRule.test.ts`、`cse113Seed.test.ts` | Verified |
| FR-18 | TC-27；`catalog.test.ts`、catalog ingestion CLI | Verified（API）／Manual（外部目錄） |
| FR-19 | TC-26；`account.test.ts`、`preferences.test.ts`、帳戶／設定／搜尋元件測試 | Verified |
| FR-20 | TC-11；`testCases.test.ts` | Verified |
| FR-21 | TC-14；`app.test.ts`、`request.test.ts` | Verified |
| FR-22 | TC-08；`engine.test.ts`、`unified.db.test.ts` | Verified |
| NFR-01 | TC-30 部分（引擎）；100 並發 load test 待部署 | Partial |
| NFR-02 | TC-30；`verify:perf` P95 11.39 ms | Verified（引擎）／部署延遲待量測 |
| NFR-03 | TC-12、TC-16、TC-17；engine/gpa/DB 測試 | Verified |
| NFR-04 | TC-14、TC-15、TC-17；auth/account/app/request tests、build boundary | Verified |
| NFR-05 | TC-14、TC-17；DB 隔離與公開規則／頭像測試 | Verified |
| NFR-06 | TC-22～TC-26；mobile 截圖、typography/focus 測試 | Verified（Chromium）／跨瀏覽器待人工 |
| NFR-07 | TC-01、TC-28、TC-29；build、test、OpenAPI、doc links、CI | Verified |
| NFR-08 | TC-15、TC-17、TC-19、TC-29；DB 與 migration 測試 | Verified |
| NFR-09 | TC-28；SRD/SDD/TD 連結、sources manifest | Verified |
