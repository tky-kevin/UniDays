# Iteration 3 驗證證據（最終版）

- **日期**：2026/12/23
- **範圍文件**：[Iteration 3 範圍](../iteration-3-scope.md)
- **驗收標準**：[Iteration 3 驗收標準](../iteration-3-acceptance.md)
- **完整測試文件**：[STD](../../design/test-plan.md)

## 1. 最終自動化結果

```powershell
npx tsc -p tsconfig.app.json --noEmit          # 通過
npx tsc -p tsconfig.server.json --noEmit       # 通過
npm test                                       # 48 檔、245 測試通過（22.56s）
npm run test:db                                # 3 檔、16 測試通過（7.00s，真實 PostgreSQL）
npm run test:coverage                          # Statements 65.27% / Branches 60.00% / Functions 57.01% / Lines 68.11%
npm run test:migrations                        # 38 migrations 套用、0040 Up/Down 驗證通過
npm run verify:perf                            # 200 筆×300 次：p50 9.46ms / p95 23.35ms / max 25.61ms（目標 p95 < 100ms）
npm run verify:load -- --url http://127.0.0.1:3210 --concurrency 100 --requests 500
                                               # 本機：500/500 200、錯誤率 0%、P95 731.33ms（通過）
npm run verify:load -- --url https://unidays-4ves.onrender.com --concurrency 100 --requests 500
                                               # Render free：500/500 200、錯誤率 0%、P95 3166.18ms（未達 1.5s，D-15）
npm run build                                  # tsc -b + Vite build + client boundary PASS
npm run check:docs                             # 0 壞連結
node scripts/verify-rule-coverage.mjs          # 46/46 mapped（6 筆 clauseId:null 附理由）
npx --yes @redocly/cli@latest lint docs/design/openapi.yaml  # valid
```

## 2. 缺陷與改善紀錄（摘要）

| 編號 | 問題 | 修正 | 驗證 |
| --- | --- | --- | --- |
| D-01 | 微積分無上／下字樣，指定必修對不上 | requirement `aliases`：B5711M97→微積分(上)、B5721M97→微積分(下) | `cse113Seed.test.ts`、`engine.test.ts` |
| D-02 | `28-資工系專題(一)` 序號前綴對不上 | `courseInList` 去前綴正規化 | `cse113Seed.test.ts` |
| D-03 | `exists` 推導被同名 failed 課程滿足 | 只採 passed／exempt 證據 | `engine.test.ts` |
| D-04 | B9 前綴把第二外語誤算博雅 | 移除 B9 fallback，改用 `type:通識`→CE general；韓文／越南文走 ELE | `cse113Seed.test.ts` |
| D-05 | 課名未標領域的通識無法分類；AI 分類提示詞只列 3 主分類且截斷 | 進度頁領域／標籤 Popover；分類提示詞含完整主分類、typeMap、子分類、可用標籤、完整 classify、課程欄位 | `ProgressPage.test.tsx`、`aiPrompts.test.ts` |
| D-06 | 社會脈動子分類未說明「無最低」 | 顯示「已計 X／無最低（上限 4）」；跨域永續顯示至少 2 | `ProgressPage.test.tsx` |
| D-07 | M57 碩士班課程未計系內選修 | 新增 M57 → ELE inner | `cse113Seed.test.ts` |
| D-08 | 指定課程門檻未列缺少名稱 | 新增「缺少：…」清單 | `ProgressPage.test.tsx` |
| D-09 | GPA 與引擎及格線可能不一致 | `passingScore` 唯一來源、共用 `isPassed`；移除 `passScore` 參數與設定 | `gpa.test.ts`、`unified.db.test.ts` |
| D-10 | Accordion 無法展開 | CSS grid rows `0fr → 1fr` | `RuleEditorForm.test.tsx` |
| D-11 | Toast 遮擋內容 | 改右上定位 CSS 變數 | UI 驗證 |
| D-12 | 課程主檔測試假設 DB 為空，背景 ingestion 後失敗 | 測試改驗 available 為 boolean 且 termChecks 必存在 | `test:db` |
| D-14 | SDD 範例 advancedCount 71（實際 77）、匯入提交回應、422/400 錯誤碼、sessions 主鍵與 body 上限文件不一致 | 修正 SDD／api-spec／OpenAPI，新增規則驗證 400 DB 測試 | `unified.db.test.ts`、`check:docs` |
| D-15 | Render 免費方案 100 並發 P95 3.17 秒未達 1.5 秒（錯誤率 0%） | 列入已知限制與 D-15；本機同腳本 P95 0.73 秒通過；建議升級 ≥1 vCPU | `load-test-deployment-summary.json` |
| D-16 | 管理端 problemTitle 未處理 400 RULE_VALIDATION_FAILED | 同時處理 400／422 驗證錯誤並補測試 | `AdminPages.test.tsx` |

## 3. 真實資料核對（113 資工／63 筆 tky 紀錄）

- 規則：官方 `cse-113-day`（新版單一 JSON）＋學生個人副本（相同內容）。
- 已完成視角：總 97/135、CE 18/28、REQ 40/50、ELE 39/57；指定必修 14/18（缺 作業系統、資工系專題(一)、資工系專題(二)、資訊專題討論）。
- 包含修課中：總 138/135、CE 23/28（缺 5）、REQ 46/50（缺 4）、ELE 69/57；指定必修 16/18，缺 `資工系專題(二)`、`資訊專題討論` 兩筆（63 筆中無此兩門紀錄）。
- 子分類：國文 4/4、大一英文 4/4、進階英文 0/2、海洋科學概論 2/2、人工智慧概論 2/2、博雅 11/14、人文探索 4/上限4、社會脈動 2/無最低上限4（社會企業手動標記）、科技創新 4/上限4、跨域永續 1/至少2、系內選修 65/46、核心選修 24/12。
- 通識領域法規確認：113 新生手冊 p10／檢核表（Ⅰ）／共同教育課程須知明訂「跨域永續至少需修二學分，各領域至多認列四學分」，其餘三領域無最低；UI 文案已對齊。
- 資料分類修正：第二外語（韓文／越南文）為語文教育組選修不計博雅；M57 資料探勘／軟體設計計入系內選修；`社會企業經營與行銷〈全球〉`透過 type=通識歸入 CE general 並以個人指定加上 `domainSociety`。

## 4. 課程主檔 ingestion（115-2）

- 指令：`npm run catalog:ingest -- --term 115-2 --all --protocol-dir <ntou-ais-protocol>`，完成後接續 `npm run catalog:details -- --term 115-2 --all --jobs 4`。
- 狀態：於背景執行；實際寫入筆數與抽樣結果記錄於下方「最終補記」。
- 注意：bounded catalog 只代表已抓取學期與系所，不代表全校歷年完整目錄。

## 5. 文件與流程驗證

- SRD（v2.2，已合併原 URD）、SDD（v2.2）、STD（v2.2，舊稱 TD）、README 已依最終實作改寫；移除舊規則包版本鏈／系所管理員／requirement_models 等過時敘述；專案管理統一為 GitHub Projects（Issues／PR／看板）。
- OpenAPI 與 API spec 對齊現行 REST端點（auth、progress、rules、rule-selection、records／assignments、plans、imports、catalog、gpa、account、preferences、admin-manage、sync／importers）。
- `CONTRIBUTING.md`、`.github/PULL_REQUEST_TEMPLATE.md`、`.github/ISSUE_TEMPLATE/*`、`.github/CODEOWNERS`、`.github/workflows/ci.yml` 定義 Issue→feature branch→commit→PR→CI→組長 review/merge 流程。

## 最終補記（catalog 背景工作完成，2026-12-22 22:14）

- `catalog:ingest --term 115-2 --all`：23 頁、掃描 2293 列、寫入 **1953 門課／2293 筆開課**；`course_catalog_sync_state` scope `115-2:all` result=ok。
- `catalog:details --term 115-2 --all --jobs 4`：**2293 筆明細寫入、0 失敗**（detailSecs 1124s），`course_catalog_sync_state` scope `115-2:details:all` result=ok；`course_prerequisites` **1840 列**（先修原文已擷取，課號欄位 parser 目前為 text-only）。
- 抽樣 API：`GET /api/courses?term=115-2&q=程式設計` 與 `GET /api/courses/B01012YN` 正常回傳課程與開課資料；DB `courses=1953`、`course_offerings=2293`、`course_prerequisites=1840`。

## 部署與線上驗證（2026-12-22）

- **Web Service**：Render `unidays`（`srv-dcl8ra40916s73d89fmg`），新加坡區，Docker runtime，free plan；網址 <https://unidays-4ves.onrender.com>。
- **PostgreSQL 16**：Render `unidays-db`（`dpg-dcl8k92vcj2c7391gbl0-a`），新加坡區，free plan（到期日 2027-01-21，覆蓋 1/18 展示需求）。已用 `pg_dump`／`psql` 將本機 DB 完整資料（schema_migrations、rules、users、records、assignments、checklist_states、plans、courses、course_offerings、course_prerequisites 等）匯入線上。
- **線上資料確認**：rules 4（2 官方＋2 個人副本）、users 4（含 dev-admin／dev-student／dev-sysadmin）、records 189、assignments 1（tky 的社會企業→domainSociety）、courses 1953、course_offerings 2293、course_prerequisites 1840、course_catalog_sync_state 2（皆 ok）。
- **線上 smoke test**：`GET /healthz` 200 `{data:{db:"ok"}}`；`GET /` 200 SPA；`GET /auth/demo` 200 enabled=true、預設 current=dev-student、identities=dev-admin/dev-student/dev-sysadmin；`GET /api/me/progress?scenario=inProgress` 200（dev-student 預設：63 筆紀錄、113 資工規則、總計入 138、overall=incomplete）；`GET /api/courses?term=115-2&q=程式設計` 200；`GET /api/courses/B01012YN` 200（offeringCount=1）；`GET /auth/google/start` 302 且 redirect_uri=https://unidays-4ves.onrender.com/auth/callback。
- **Keepalive**：GitHub repo variable `RENDER_URL=https://unidays-4ves.onrender.com` 已設定，手動觸發 `keepalive.yml` 成功（`completed/success`）。
- **環境變數**（Render，不進 repo）：DATABASE_URL、SESSION_SECRET、GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI、NODE_ENV=development（展示用）、DEV_USER_SUB=dev-student、AIS_SYNC_CAPTCHA_TTL_SECONDS=300、AIS_SYNC_TIMEOUT_MS=120000。
