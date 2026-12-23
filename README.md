# UniDays — 通用畢業檢核與修課規劃平台

UniDays 是一個可服務**任意學校、系所與入學年度**的畢業檢核平台。平台管理員維護官方規則；學生可套用官方／公開規則（系統自動建立個人副本）、自建與分享規則、匯入或手動建立修課紀錄、分類課程、查看三種視角的畢業進度，並建立多份修課規劃與比較缺口。

> **定位**：自主規劃參考工具，不是學校正式畢業審核。規則檢核以「**修課紀錄 ＋ 規則 ＋ 學生分類指定**」為核心；課程主檔用於課程搜尋與規劃驗證（開課、先修、衝堂），匯入後另提供課程分類屬性（通識領域、體育、語文等）供規則以 `attr` 比對。詳細定位、A/B 路線比較與資料缺口見 [定位與限制](#定位與限制)。

## 主要功能

- **帳號與權限**：Google OIDC（授權碼 + PKCE）／本機 Demo 身分、HttpOnly 可撤銷 session、學生／平台管理員（admin）／系統管理員（sysadmin）。
- **單一規則引擎**：`evaluate(rule, records, ctx) -> CheckResult`（`src/rules/engine.ts`），純函式；單一 `RuleDefinition` JSON（基本欄位＋`advanced`）由 `src/rules/schema.ts` 白名單驗證。
  - 分類優先序：`exclude` → 學生 `assignments` → `classify`（依 priority）→ `typeMap` → 待分類。
  - 113 資工規則的三層分類：課號前 3 碼（學制／開課單位硬對應）→ 課程主檔 `primaryArea`／`secondaryArea`／`requirementKind`（透過 `attr` 比對）→ 官方白名單（18 門系訂必修、14 門核心、共同教育指定課號）；推不出或主檔缺漏者列待分類，不以課名猜測。
  - 支援分類上限與 `overflowTo`、tag 上限、子分類 min/max/tags、requirements 與課號 `aliases`、tagRules、checklist derive、三種情境（已完成／包含修課中／包含規劃中）、規劃項目貢獻與 diff。
  - 同一份規則引擎與及格判定 `isPassed()` 同時供 GPA、進度、規劃與測試使用。
- **進度頁**：四段進度條（已得／修課中／規劃中／尚缺）、分類目標 inline 編輯、子分類上下限（例如跨域永續至少 2、其他領域無最低上限 4）、指定課程缺少清單、checklist 覆蓋／恢復自動、課程列分類下拉與「領域／標籤」手動指定 Popover。
- **修課紀錄與通用匯入**：CRUD、搜尋／篩選／排序、CSV／JSON／貼上／欄位對應、AI 轉換成績單、缺學分必填補、預覽（新增／更新／重複／無效）、批次提交與整批撤銷。
- **AI 課程分類**：依目前選用規則動態產生提示詞（主分類、typeMap、全部子分類與可用標籤、完整 classify 線索、待分類課程欄位）；貼回 `unidays.classify/v1` JSON 驗證後預覽並寫入分類指定。
- **規劃頁**：多份規劃、手動或課程主檔加入課程、項目快照（規劃不寫入 records）、規劃驗證器（學期學分、開課學期、先修、衝堂）、試算與貢獻明細、兩方案並排比較。
- **成績頁**：整體／主修加權平均、平均績點、取得學分、每學期趨勢；`passingScore` 唯一由目前規則決定（無規則用系統預設 60）；計分規定只做等第／績點對照並可自訂。
- **規則編輯與管理端**：共用 `RuleEditorForm`（進階設定預設收起並顯示項目數）、個人規則／公開分享、官方規則草稿→發布（發布後唯讀）、建立副本、刪除、規則測試案例、帳號角色管理。
- **其他**：規則選擇卡、全域搜尋（Ctrl/⌘K）、深淺色主題、帳戶設定與頭像裁切、海大 AIS 同步 adapter（選用；未配置不影響其他功能）、課程主檔查詢與 bounded catalog ingestion。

## 核心架構

- **規則 JSON**：`db/seed/rules/113-cse.json`（113 資工）為官方規則 seed；`src/rules/fixtures/115-mmd.json`（115 商船）保留為通用規則測試 fixture（不再 seed）。`src/rules/types.ts` 定義完整契約，schema 與系所無關（測試見 `src/rules/genericRule.test.ts`）。
- **個人副本**：選用官方／公開規則時以 `(owner_id, base_rule_id)` 唯一鍵建立並沿用 `usr-*` 私人副本，複製 checklist 狀態；不影響官方規則，可還原。
- **無版本鏈**：已發布規則不可修改（PUT 回 409 `RULE_VERSION_IMMUTABLE`）；修改流程為「建立副本 → 修改草稿 → 發布新規則 → 手動刪除舊規則」。
- **資料模型**：`rules`、`records`、`assignments`、`checklist_states`、`plans`、`plan_items`、`import_batches`、`import_items`、`users`、`sessions`、`user_rule_selections`、`user_preferences`、`user_avatars`、`courses`、`course_offerings`、`course_prerequisites` 等（migration `0040` 重整）。
- 完整文件：
  - [文件索引](docs/README.md)
  - [軟體需求文件（SRD，已合併 URD）](docs/requirements/srd.md)
  - [軟體設計文件（SDD）](docs/design/sdd.md)
  - [測試文件（STD）](docs/design/test-plan.md)
  - [權威規則引擎與資料模型決策](docs/design/unified-rule-engine.md)

## 安裝與執行

需要 Node.js 22.12 以上（建議 24 LTS）、npm、Docker／PostgreSQL。

```powershell
npm ci
Copy-Item .env.example .env.local   # 至少填 DATABASE_URL、SESSION_SECRET；Google OIDC 選填
npm run db:migrate
npm run db:seed
npm run dev:api                     # API http://localhost:3000
npm run dev                         # Vite http://localhost:5173（proxy /api 與 /auth）
```

或一鍵 Docker（同源服務 `dist/` 與 API）：

```powershell
docker compose up -d --build
curl.exe -s http://127.0.0.1:3000/healthz
```

### 環境變數重點

| 變數 | 用途 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 連線字串 |
| `SESSION_SECRET` | 必填；session cookie 簽章 |
| `GOOGLE_CLIENT_ID`／`GOOGLE_CLIENT_SECRET`／`GOOGLE_REDIRECT_URI` | Google OIDC（正式環境）；本機可用 Demo 身分 |
| `AIS_ACCOUNT`／`AIS_PASSWORD`／`AIS_TIMETABLE_YEAR`／`AIS_TIMETABLE_TERM` | 選填；海大 AIS 同步（未設定時其他功能正常） |
| `AIS_OCR_URL`／`AIS_OCR_TOKEN` | 選填；AIS 驗證碼 OCR，失敗退回人工 |
| `DEV_USER_SUB` | 非 production 的預設 Demo 身分 |
| `AIS_PROTOCOL_DIR` | 選填；執行 `catalog:ingest`／`catalog:details` 時指向 `ntou-ais-protocol` |

`AIS_GRADE_PASSING_SCORE` 已移除：數字成績一律依目前規則 `passingScore` 即時判定。

### Demo 身分與課程主檔

- 非 production 頁首可切換 `dev-student`（顯示名稱「113級資工學生」）／`dev-admin`／`dev-sysadmin`；`db:seed` 建立官方規則 `cse-113-day`（資訊工程學系 113 入學 日間學士班）與 `dev-student` 示範紀錄（58 筆，成績統一 80 分；1 筆 0 學分英文畢業門檻為抵免）。
- 課程主檔初始為空（bounded catalog）；可用以下指令從海大公開目錄匯入指定學期／系所（`--all` 為該學期全部系所）：

```powershell
$env:AIS_PROTOCOL_DIR = "C:/Users/tkyke/Desktop/ntou-ais-protocol"
npm run catalog:ingest -- --term 115-2 --all
npm run catalog:details -- --term 115-2 --all --jobs 4
```

> 匯入資料不保證為全校完整歷年目錄；未匯入的課程仍可手動加入規劃。

## 主要 API

- 規則：`GET /api/rules?view=official|mine|public|search`、`GET/POST/PUT/DELETE /api/rules/:ruleId`、`POST /api/rules/:ruleId/restore`
- 選用規則：`GET/PUT /api/me/rule-selection`（選用官方／公開規則時自動建立並沿用個人副本）
- 進度：`GET /api/me/progress?scenario=completed|inProgress|planned&planId=`
- 紀錄／分類／門檻：`GET/POST/PATCH/DELETE /api/me/records`、`GET/PUT/DELETE /api/me/assignments`、`POST /api/me/assignments/bulk`、`PUT/DELETE /api/me/checklist-states/:ruleId/:itemId`
- 匯入：`GET /api/me/imports`、`POST /api/me/imports/preview`、`POST /api/me/imports`、`DELETE /api/me/imports/:batchId`
- 規劃：`GET/POST /api/me/plans`、`GET/PUT/DELETE /api/me/plans/:planId`、`POST /api/me/plans/:planId/validate`、`GET /api/me/plans/compare?left=&right=`
- 成績：`GET /api/me/gpa`（已移除 `passScore` 參數，使用目前選定規則 `passingScore`）
- 課程主檔：`GET /api/courses`、`GET /api/courses/:courseCode`
- 帳戶／偏好：`GET/PATCH /api/me/profile`、`GET/PUT/DELETE /api/me/avatar`、`GET/PATCH /api/me/preferences`、`GET /api/departments`
- 管理端：`GET/POST /api/admin/manage/rules`、`GET/PUT/DELETE /api/admin/manage/rules/:ruleId`、`POST .../copy`、`POST .../publish`、`POST .../test`、`GET/PATCH /api/admin/manage/users`
- 認證／同步：`GET /auth/google/start`、`GET /auth/callback`、`GET/DELETE /auth/session`、`POST /api/me/sync/ais`、`POST/DELETE /api/me/sync/ais/:syncId`、`GET /api/importers`
- 詳細契約：[openapi.yaml](docs/design/openapi.yaml)、[api-spec.md](docs/design/api-spec.md)

## 驗證與測試

```powershell
# 環境：Node 22+、已設定 DATABASE_URL 且套用 migration
npm run db:migrate
npm run db:seed
npx tsc -p tsconfig.app.json --noEmit
npx tsc -p tsconfig.server.json --noEmit
npm test                    # 48 檔、255 測試（單元／元件／後端單元）
npm run test:db             # 3 檔、16 測試（真實 PostgreSQL 整合）
npm run test:coverage       # v8 覆蓋率（Statements 65.27%／Lines 68.11%）
npm run test:migrations     # migration Up/Down 鏈（38 個 migration）
npm run verify:perf         # 純引擎效能基準（NFR-02）
npm run verify:load -- --url http://127.0.0.1:3000 --concurrency 100 --requests 500  # 100 並發負載（NFR-01，需先啟動 API）
npm run build               # tsc -b + Vite build + client boundary 檢查
npm run check:docs          # 相對連結檢查
node scripts/verify-rule-coverage.mjs
npx --yes @redocly/cli@latest lint docs/design/openapi.yaml
```

目前結果（2026/12/24）：所有指令通過；`npm test` 255/255、`test:db` 16/16、`verify:perf` 200 筆×300 次 P95 23.35 ms（門檻 100 ms）；`verify:load` 本機 100 並發×500 請求錯誤率 0%、P95 731.33 ms（通過），Render 免費方案同腳本錯誤率 0%、P95 3166.18 ms（未達 1.5 秒，列入已知限制）；`npm run test:coverage` Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%。詳細測試範圍、案例、缺陷與 NFR 結果見 [STD](docs/design/test-plan.md) 與 [Iteration 3 證據](docs/requirements/validation/iteration-3-evidence.md)。

## 品質提升措施

- **自動化測試分層**：Vitest L0 純函式、L1 React 元件、L2 真實 PostgreSQL API 整合、migration Up/Down 鏈；另有 AIS protocol fixture 測試與文件連結／覆蓋對照檢查。最終補齊 PlanPage、ImportDialog、ClassifyDialog、AdminPages 互動測試（48 檔 255 測試）與規則驗證錯誤 DB 測試（16 測試）。
- **覆蓋率與效能量測**：`npm run test:coverage`（v8：Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%）；`verify:perf` 純引擎基準；`verify:load` 100 並發×500 請求混合端點負載測試並輸出 JSON 證據。
- **型別與建置防線**：前後端 strict TypeScript；`npm run build` 會執行 `tsc -b`、Vite production build 與 `verify-client-boundary.mjs`（阻止 AIS 憑證／protocol／cookie／raw fixture 進入瀏覽器 bundle）。
- **CI/CD**：GitHub Actions `.github/workflows/ci.yml` 三個 job：`web`（typecheck、build、test、perf）、`docs`（spike、doc links、覆蓋對照、OpenAPI lint）、`api`（Postgres service、migrate、seed、test:db、test:migrations）；`main` 分支保護要求 CI 綠與 PR review。另有 `keepalive.yml` best effort 定期戳 Render `/healthz`。
- **安全性**：OIDC PKCE/state/nonce 驗證、HttpOnly/SameSite session cookie、DB 只存 token hash、寫入 API 同源檢查（CSRF）、角色授權、頭像 magic bytes／尺寸驗證、輸入 schema 與長度限制、密碼不落庫不進日誌。
- **資料可靠性**：PostgreSQL 約束（FK/UNIQUE/CHECK）、已發布規則唯讀、個人副本唯一鍵、匯入批次可撤銷、migration 可重跑測試。
- **通用性與可維護性**：規則引擎不含系所硬編碼；以虛構系所規則與 115 商船 seed 驗證；共用 schema 與白話規則 renderer；文件與程式碼以相對連結與 CI 保持同步。
- **UX／無障礙／響應式**：語意 CSS tokens、深淺主題、鍵盤操作、focus trap、`aria-live`、跳至主要內容、行動版 390×844 無橫向溢位、`prefers-reduced-motion`。
- **效能**：純函式引擎＋單一分配演算法；`verify:perf` 可重現 NFR-02 量測；`verify:load` 可重現 NFR-01 100 並發量測；查詢以索引與 bounded pagination 控制；部署免費方案 100 並發 P95 3.17 秒列為已知限制。
- **可追溯性**：需求（單一 SRD，含 US／FR／NFR）→設計（SDD）→測試（STD）→Issue／PR 追溯；113 資工規則來源有 manifest SHA-256 與覆蓋對照 46/46。

## AI 協作方式

1. **規格與限制先行**：以 SRD/SDD/STD 與 schema 作為 AI 的共同契約；規則只允許白名單比對（禁止 regex／程式碼），AI 產出一律先驗證。
2. **迭代 loop**：需求／文件 → 產生草案或實作 → 自動測試與型別檢查 → 人工／AI 聯合檢視 diff → 修正 → 更新文件與驗證證據；每輪以可執行指令（build/test/db/perf）驗收，不以口頭宣稱完成。
3. **分工與工具使用**：AI 協助程式碼重構、測試補齊、文件校對與 bug 排查（例如以真實 63 筆修課紀錄核對規則、找出 B9 分類過寬、微積分 alias、`28-` 前綴、M57 系內選修與 AI 提示詞截斷等問題；最終品質階段用 AI 對照路由、DB schema 與範例，找出 `advancedCount`／匯入回應／錯誤碼 422→400 等文件不一致，並補上 4 個 UI 測試檔、負載測試腳本與覆蓋率）；所有修改由負責領域的組員以 Conventional Commit 提交，並由組長審閱 PR。
4. **AI 功能邊界**：產品內 AI 採 BYO-AI（使用者自備助理）；提示詞動態帶入目前規則，但伺服器不存 AI key、不自動相信 AI 輸出；三份提示詞（產生規則、轉換成績單、分類課程）產出皆須驗證、預覽與人工確認，並標示「AI 產生，未經官方驗證」。
5. **驗證與回饋**：以測試結果、瀏覽器操作、真實資料檢核與教師回饋回頭修正；每次重要修正補迴歸測試並記錄於 STD 缺陷表。

## 系統展示後的改善項目

- **規則模型重構**：改為單一 `RuleDefinition` JSON 與單一引擎；移除舊規則包版本鏈、審批與系所管理員流程，改為已發布唯讀＋副本修改。
- **個人副本與分享**：選用官方／公開規則自動建立個人副本並可還原；學生可自建、修改、公開分享規則。
- **規劃功能強化**：多份規劃、兩方案並排比較、`itemContribution` 說明、規劃驗證器（學期學分、開課、先修、衝堂）、自課程主檔帶入開課快照。
- **匯入與 AI 流程**：通用 CSV／貼上／欄位對應、缺學分必填補、批次 undo、三份提示詞與 AI 分類預覽；分類提示詞從只列主分類修正為完整規則上下文。
- **真實資料修正**：微積分課號 alias、`28-` 課名序號前綴、exempt/failed 證據判定、B9 前綴過寬、M57 碩士班課程、社會企業通識手動領域標籤、子分類上下限文案、必修缺少課程清單。
- **UI/UX 修正**：進度三視角與四段條、領域標籤 Popover、進階設定 Accordion 展開、toast 位置、固定殼層與行動導覽動畫、focus ring 與彈窗溢出、字體 tokens。
- **工程品質**：新增頁面與元件測試（Grades／Records／Progress／PlanPage／ImportDialog／ClassifyDialog／AdminPages／RuleEditorForm／Account／GlobalSearch 等）、純函式與 migration 測試、效能基準與 100 並發負載腳本、覆蓋率量測、CI 補齊 typecheck／test:migrations／verify:perf、OpenAPI 與文件更新、貢獻流程規範。
- **最終文件與一致性校對**：需求文件已整併為單一 SRD（`docs/requirements/srd.md`）、SDD／STD／README 升版至 2.2；修正 SDD 範例與 API／DB 描述（advancedCount、匯入提交回應、400 驗證錯誤、sessions 主鍵、body 上限、部署拓撲與頭像持久化），補 SDD 類別圖與設計議題 7，格式對齊課程範例並產出 PDF。

## 定位與限制

**定位**：UniDays 是「學生自主規劃與畢業檢核參考工具」，不是學校正式畢業審核。它把官方修業規定與檢核表轉成可維護的規則 JSON，讓學生在沒有校內資料庫權限的情況下，仍能看見自己的缺口、不確定處與規劃選項。

### 為什麼卡在中間：A／B 路線比較

| 路線 | 做法 | 優點 | 根本限制 |
| --- | --- | --- | --- |
| A. LLM 諮詢 | 學生把成績單與修業規定交給 LLM 來回確認 | 零維護、彈性高、可解釋 | 沒有可驗證性與一致性；同一份資料可能得到不同答案；不能當檢核依據 |
| B. 校內系統 | 學校以課程主檔欄位（開課單位、學制、通識領域、核心選修、學程、抵免）直接以程式檢核 | 精確、可稽核、可自動化 | 需要校內資料權限與跨單位資料治理，學生端拿不到 |
| 本專案（中介） | 規則 JSON＋課號前綴硬規則＋課程主檔欄位＋官方白名單＋學生手動指定 | 學生端可落地、規則透明可追溯 | 資料權威性不足；主檔未收錄的課只能靠白名單或「待確認」 |

本專案以三層分類降低推估（分析依據見 [課程主檔的課號與屬性分析](docs/design/course-code-attribute-analysis.md)）：

1. **課號**：首碼推出學制（`B` 日間學士、`E` 進修部、`M` 碩士、`T` 碩士在職、`D` 博士）；前 3 碼推出開課單位（115-2 主檔 112 個前綴 ↔ 112 個開課單位、0 衝突；`B57` 資工、`M57` 資工所、`B92` 體育室、`B9M` 通識中心、`B9K` 語文中心等）。
2. **課程主檔欄位**（`records`／`plan_items` 以課號 LEFT JOIN `courses`，規則用 `attr` 比對）：博雅四領域＝`secondaryArea`（人文探索／社會脈動／科技創新／跨域永續）；通識＝`primaryArea=博雅課程`（等同 `requirementKind=generalEducation`）；體育／語文＝`primaryArea`（並以 `B92`／`E48`、`B9K`、`B9D` 等課號前綴補強）。
3. **官方白名單表**：18 門系訂必修、14 門核心選修（113 手冊）、共同教育指定課號（AI 概論、海洋科學概論、國文、大一英文、進階英文、英文精進）、已停開但 113–115 曾修過的博雅課號。
4. **查不到就待確認**：課號與主檔都無法判定時不猜課名，列為待分類，由學生在進度頁以「領域／標籤」手動指定（`assignments`）。

### 目前資料缺口

- **課程主檔只有 115-2 一學期**（線上 1953 門，bounded catalog）；學生 113～115-1 修過的課相當比例不在主檔（例如 `B5711M97 微積分(上)`、`B5702N57 資料結構`、`B5703660 作業系統`、`B5703N54 資料庫系統`、`B9M014LV`、`B9M015L3`、`B99…` 聯盟線上課程）。本機 DB 需另行匯入主檔，未匯入時規則以課號前綴與白名單 fallback。
- **通識領域**：主檔 `secondaryArea` 涵蓋 95/101 門新制博雅；6 門舊制領域（博雅人文藝術子領域、科技與社會、中外經典、人格培育與多元文化）無法自動對到現行四領域，需人工對應或待確認。
- **必修／選修**：主檔 `requirementKind` 是 AIS 科目類別，不完全等於畢業必修清單（例：資工系專題(一)/(二) 主檔標 elective、113 檢核表列必修），且舊課號沒有此欄位。
- **核心選修、學程、系內外採計、共同教育 28 學分歸屬**：主檔沒有這些欄位，只能靠官方文件維護的白名單；目前 113 資工已建 18 門系必修與 14 門核心，學程與部分替代認定（R25 電資學院白名單、R29 電子商務學程）仍待系辦確認。
- **個人分類指定（`assignments`）未綁定規則**：切換系所規則後可能殘留舊指定。
- **非學分條件**（操行、英文畢業門檻、游泳、體育四學期）只能由 checklist 人工設定或自動推導呈現。

### 學校端需要哪些欄位（要走到 B 路線）

| 欄位 | 用途 | 目前來源 |
| --- | --- | --- |
| 開課系所／學制（系碼） | 系內外、學士／碩博區分 | 課號前 3 碼（已可穩定推出） |
| 課程類別（必修／選修／通識／體育／教育學程） | 分類與必修檢核 | 主檔 `requirementKind`（部分不足） |
| 通識子領域（四領域，含舊制對應） | 博雅 14、各領域上限 4、跨域永續至少 2 | 主檔 `secondaryArea`（新制完整、舊制缺） |
| 學程歸屬（軟工、RFID、3D 多媒體、物聯網、海洋事務、地理資訊、電子商務） | 系內／外系採計白名單 | 無，需向系辦索取白名單 |
| 核心選修標記 | 核心至少 12 學分 | 無，目前靠手冊 14 門課名白名單 |
| 畢業必修清單（依入學年度） | 18 門指定必修 | 官方文件 → 規則白名單 |
| 抵免／免修紀錄（學分、類別、是否給學分） | 共同教育與選修抵免 | AIS「抵」備註；英語文抵免辦法 |
| 成績、操行、體育、游泳完成狀態 | 非學分畢業條件 | AIS 同步／人工設定 |

> 在取得校內完整欄位之前，本工具對上述缺口一律以白名單或「待確認」呈現，不把推估結果當成正式結論。

## 其他補充資訊與已知限制

- **開發流程**：見 [CONTRIBUTING.md](CONTRIBUTING.md)（分支策略、commit 格式與作者分派、Issue／PR／GitHub Projects、DoD、CI 與合併規範）。團隊看板：[GitHub Projects](https://github.com/users/tky-kevin/projects/2)。
- **部署**：正式展示站已部署於 Render：**https://unidays-4ves.onrender.com**（Web Service `srv-dcl8ra40916s73d89fmg`，Docker runtime；PostgreSQL 16 免費資料庫 `unidays-db` `dpg-dcl8k92vcj2c7391gbl0-a`，Singapore region）。`Dockerfile` 同源部署 API 與前端；`GET /healthz` 檢查 DB 連線；Keepalive workflow 以 repo variable `RENDER_URL` 每 5 分鐘 best effort 戳 `/healthz`（免費方案閒置仍可能休眠，第一次開啟可能需 cold start）。課程主檔（115-2 全校 1953 門課／2293 筆開課／1840 筆先修）與本機開發資料（規則、使用者、Demo 身分、修課紀錄、分類指定）已匯入線上資料庫；使用者頭像存於 PostgreSQL `user_avatars`，重新部署不會遺失。展示環境使用 `NODE_ENV=development` 以啟用 Demo 身分切換（預設 `dev-student`）；正式上線可改回 `NODE_ENV=production` 並在 Google OAuth 設定回呼 URL `https://unidays-4ves.onrender.com/auth/callback`。
- **已知限制**：Render 免費方案 100 並發×500 請求實測錯誤率 0%、P95 3.17 秒（未達 NFR-01 1.5 秒；本機同腳本 P95 0.73 秒通過，需升級 ≥1 vCPU 方案）；Render 免費方案閒置休眠與 keepalive best effort 限制；真實 Google OAuth 與 AIS 驗證碼同步需在部署環境人工 smoke test；跨瀏覽器人工驗收未全數完成；E2E Playwright 未納入 CI（以元件＋DB 整合＋人工操作覆蓋）；AI 分類結果與規則的持久化綁定（`assignments` 未帶 rule_id）列為後續加強；課程主檔為 bounded catalog，未匯入課程需手動輸入；機構規則未建模部分以 checklist 人工設定呈現。
- **相關連結**：GitHub `https://github.com/tky-kevin/UniDays`；Miro 故事地圖 `https://miro.com/app/board/uXjVEazHH8w=/`；文件索引 [docs/README.md](docs/README.md)。
