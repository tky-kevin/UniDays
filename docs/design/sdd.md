---
title: 軟體設計文件(SDD)
---

# UniDays 軟體設計文件（SDD）

- **專案名稱**：UniDays — 通用畢業檢核與修課規劃平台
- **文件版本**：2.2（Iteration 3 最終版）
- **撰寫日期**：2026/12/23
- **發展者**：tky-kevin、Fritzcoding、MickXie、OscarAFK-code、Yili-code
- **對應需求**：[軟體需求文件（SRD，已合併使用者需求）](../requirements/srd.md)

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1–1.1 | 初版、C4 圖、規則包模型、API／DB 設計、Iteration 2 規劃 | 2026/11/10–11/18 |
| 2.0 | 對齊最終實作：統一單一規則引擎、單一 RuleDefinition JSON、`rules/records/assignments/checklist_states/plans/plan_items` 資料模型、個人副本與公開分享、BYO-AI 提示詞與分類、規劃比較與驗證、GPA passingScore 合併、移除版本鏈／系所管理員／舊規則包；補齊類別圖、狀態圖、介面範例與設計議題 | 2026/12/22 |
| 2.1 | 最終一致性校對：補上實際部署配置與持久化說明、修正範例（`advancedCount: 77`、匯入提交回應、錯誤碼 400／422、body 上限、sessions 主鍵）、補分類圖與元件職責、新增設計議題 7（測試與部署效能邊界），同步 SRD／TD v2.1 | 2026/12/22 |
| 2.2 | 格式對齊範例：補 YAML front matter；C4 Context 移除 PostgreSQL、C4 Container 精簡為瀏覽器 SPA／Node.js API Server／PostgreSQL 三個主要執行單位；C4 Context／Container／Component 與部署圖統一圖例與配色樣式；C4 Component 收斂為 7 個職責元件；介面表欄位改回範例命名；第 4 章補主要畫面截圖；第 5 章新增 5.2 檔案結構並順移小節；第 7 章條列改對齊範例五項；第 8 章議題 2、3、4、6、7 補「背景(Context)」；同步 STD 名稱與 v2.2 | 2026/12/23 |
| 2.3 | 課程分類改為三層資料來源：課號前 3 碼（學制／開課單位）＋課程主檔欄位（`records`／`plan_items` LEFT JOIN `courses`，規則以 `attr: primaryArea／secondaryArea／requirementKind／department` 比對）＋官方白名單，查無者待分類；新增第 9 章「定位與限制」（A／B 路線比較、資料缺口、學校端所需欄位）與 `docs/design/course-code-attribute-analysis.md` | 2026/12/24 |

## 目錄

1. [系統模型與架構 (System Model / System Architecture)](#ch1)
2. [介面需求與設計 (Interface Requirement and Design)](#ch2)
3. [流程設計 (Process Design)](#ch3)
4. [使用者畫面設計 (User Interface Design)](#ch4)
5. [資料設計 (Data Design)](#ch5)
6. [類別圖設計 (Class Diagram)](#ch6)
7. [實作方案 (Implementation Languages and Platforms)](#ch7)
8. [設計議題 (Design Issue)](#ch8)
9. [定位與限制 (Positioning and Limits)](#ch9)

---

## <span id="ch1">1. 系統模型與架構 (System Model / System Architecture)</span>

### 1.1 系統範圍與架構原則

- **單一規則引擎**：檢核邏輯只有 `evaluate(rule, records, ctx)`（`src/rules/engine.ts`），為純函式，不讀 DB、不碰時間與隨機。產生規則、學生端、管理端測試、規劃試算、AI 測試案例共用同一引擎。
- **規則即資料**：一份 `RuleDefinition` JSON 同時描述基本欄位與 `advanced`；由 `validateRule()` 驗證，前後端與 AI 產出共用。
- **資料隔離**：`records`、`assignments`、`checklist_states`、`plans` 皆以 `user_id/owner_id` 隔離；官方規則 `owner_id IS NULL` 唯讀；學生規則可自建／公開。
- **通用性**：引擎與 schema 不含系所硬編碼；系所差異只存在規則 JSON、seed 與文件資料。
- **外部整合可選**：Google OIDC 與海大 AIS adapter 是外部介面；其他學校可用通用 CSV／貼上／AI 匯入。AI 採 BYO-AI（不保存 API key）。

### 1.2 C4 Context

```mermaid
flowchart LR
  student["學生<br/>[人物]"]
  admin["平台管理員／系統管理員<br/>[人物]"]
  sys["UniDays 平台<br/>[系統]"]
  google["Google Identity<br/>[外部系統]"]
  ais["海大 AIS<br/>[外部系統]"]
  catalog["公開課程目錄來源<br/>[外部系統]"]
  userai["使用者自備 AI 助理<br/>[外部系統]"]

  student -->|HTTPS| sys
  admin -->|HTTPS| sys
  sys -->|OIDC 授權碼 + PKCE| google
  sys -->|選用：AIS 成績／課表同步| ais
  sys -->|公開課程目錄 ingestion| catalog
  student -.->|複製提示詞／貼回 JSON| userai

  classDef person fill:#dbe7f5,stroke:#4a79b8,color:#10233e,font-weight:bold
  classDef system fill:#4f86d9,stroke:#1f4f91,color:#ffffff,font-weight:bold
  classDef external fill:#8c8c8c,stroke:#555555,color:#ffffff
  class student,admin person
  class sys system
  class google,ais,catalog,userai external
```

> 圖例：[人物] 外部使用者、[系統] UniDays 平台、[外部系統] 外部服務。

### 1.3 C4 Container

Container 層級只保留三個主要執行單位：瀏覽器 SPA、Node.js API Server、PostgreSQL 16；外部系統為 Google Identity、海大 AIS、公開課程目錄來源與使用者自備 AI 助理。課程主檔由維護者手動執行 `scripts/catalog/*` ingestion 匯入 PostgreSQL，屬維運工具而非線上 runtime 容器。API 內部的 router、路由、repository、規則引擎等模組見 §1.4 Component；資料表分組見 §5 資料設計。

```mermaid
flowchart LR
  users["使用者<br/>學生／平台管理員／系統管理員<br/>[人物]"]

  subgraph UniDays["UniDays 平台 [系統邊界]"]
    direction LR
    spa["瀏覽器 SPA<br/>[容器]<br/>React 19 + TypeScript + Vite"]
    api["Node.js API Server<br/>[容器]<br/>node:http + pg<br/>REST API、同源提供 SPA 靜態檔"]
    db[("PostgreSQL 16<br/>[資料庫容器]<br/>規則、使用者、紀錄、規劃、課程主檔")]
    spa -->|REST JSON / HttpOnly cookie| api
    api -->|SQL| db
  end

  google["Google Identity<br/>[外部系統]"]
  ais["海大 AIS<br/>[外部系統]"]
  catalog["公開課程目錄來源<br/>[外部系統]"]
  userai["使用者自備 AI 助理<br/>[外部系統]（BYO-AI）"]

  users -->|HTTPS| spa
  api -->|OIDC Authorization Code + PKCE| google
  api -.->|選用：成績／課表同步| ais
  catalog -.->|維運手動匯入課程主檔| db
  spa -.->|複製提示詞／貼回 JSON| userai

  classDef person fill:#dbe7f5,stroke:#4a79b8,color:#10233e,font-weight:bold
  classDef container fill:#4f86d9,stroke:#1f4f91,color:#ffffff,font-weight:bold
  classDef external fill:#8c8c8c,stroke:#555555,color:#ffffff
  class users person
  class spa,api,db container
  class google,ais,catalog,userai external
  style UniDays fill:#f8fbff,stroke:#333333,stroke-width:2px,stroke-dasharray: 6 6
```

> 圖例：[人物] 使用者、[容器] 可部署執行單位、[資料庫容器] 資料儲存、[外部系統] 外部服務、虛線框為系統邊界。

### 1.4 C4 Component（API 內部）

以下為 API Server 容器內部的 7 個職責元件與其協作關係；節點上的檔案路徑僅標示對應程式位置，職責以元件名稱為主。圖例：[容器] 可部署單位、[元件] API 內部元件、[外部系統] 外部服務、虛線框為邊界。

```mermaid
flowchart TB
  spa["瀏覽器 SPA<br/>[容器]<br/>React 19 + TypeScript + Vite"]
  db[("PostgreSQL 16<br/>[資料庫容器]<br/>規則、使用者、紀錄、規劃、課程主檔")]
  google["Google Identity<br/>[外部系統]"]
  ais["海大 AIS<br/>[外部系統]"]
  catalog["公開課程目錄來源<br/>[外部系統]"]

  subgraph API["Node.js API Server [容器]"]
    direction TB
    http["HTTP 入口與驗證<br/>[元件]<br/>app.ts、http/*、auth/*<br/>routes/auth.ts、demo.ts、helpers.ts"]

    subgraph MODULES["功能模組 [元件群組]"]
      direction LR
      account["帳號／權限<br/>[元件]<br/>routes/account.ts、preferences.ts<br/>admin-manage.ts（角色管理）"]
      rules["規則與進度<br/>[元件]<br/>routes/rules.ts、rule-selection.ts、progress.ts<br/>admin-manage.ts（規則管理）"]
      records["修課紀錄與匯入<br/>[元件]<br/>routes/records.ts、imports.ts、gpa.ts<br/>sync.ts、importers.ts、ais/*"]
      plan["規劃與課程查詢<br/>[元件]<br/>routes/plan.ts、catalog.ts"]
      engine["共用規則引擎<br/>[元件]<br/>前後端共用純函式<br/>src/rules/*、src/import/*、src/grades/*"]
    end

    data["資料存取<br/>[元件]<br/>rules/repository.ts、data.ts"]

    http -->|通過驗證與授權| account
    http --> rules
    http --> records
    http --> plan
    account --> data
    rules --> data
    records --> data
    plan --> data
    rules --> engine
    records --> engine
    plan --> engine
  end

  spa -->|HTTPS / JSON| http
  data -->|SQL| db
  http -->|OIDC 授權碼 + PKCE| google
  records -.->|選用：AIS 同步| ais
  catalog -.->|維運手動匯入課程主檔| db

  classDef container fill:#4f86d9,stroke:#1f4f91,color:#ffffff,font-weight:bold
  classDef component fill:#a9c9f5,stroke:#4a79b8,color:#10233e
  classDef external fill:#8c8c8c,stroke:#555555,color:#ffffff
  class spa,db container
  class http,account,rules,records,plan,data,engine component
  class google,ais,catalog external
  style API fill:#ffffff,stroke:#333333,stroke-width:2px,stroke-dasharray: 6 6
  style MODULES fill:#f8fbff,stroke:#666666,stroke-width:1px,stroke-dasharray: 4 4
```

> `admin-manage.ts` 同時提供規則管理（歸「規則與進度」）與角色管理（歸「帳號／權限」）；`gpa.ts`、`sync.ts`、`importers.ts`、`ais/*` 歸「修課紀錄與匯入」。完整檔案路徑與職責對照見 §1.5。

### 1.5 模組職責

| 模組 | 路徑 | 職責 |
| --- | --- | --- |
| 規則核心 | `src/rules/types.ts`, `schema.ts`, `catalog.ts`, `passing.ts`, `engine.ts`, `render.ts`, `testCases.ts`, `planValidator.ts` | 型別、白名單驗證、比對、及格判定、檢核引擎、中文敘述、測試案例、規劃驗證 |
| 匯入與 AI | `src/import/schema.ts`, `mapping.ts`, `csv-payload.ts`, `preview.ts`, `aiPrompts.ts`, `classify.ts`, `options.ts`, `prompt.ts` | `unidays.import/v1`、CSV／欄位對應、預覽、三份提示詞、`unidays.classify/v1` 驗證 |
| GPA | `src/grades/gpa.ts`, `gradingSchemes.ts` | 加權平均、績點、等第 bands、偏好遷移 |
| 前端 | `src/pages/*`, `src/components/*`, `src/api/*`, `src/student/StudentShell.tsx`, `src/design-system/*` | 學生四頁＋規則編輯＋管理端三頁、共用殼層、API client、設計 tokens、主題 |
| 後端 | `server/app.ts`, `server/http/*`, `server/auth/*`, `server/routes/*`, `server/rules/*` | HTTP envelope、OIDC/session、REST API、資料存取、權限 |
| AIS adapter | `server/ais/*`, `server/importers/ais.ts` | 公開目錄／登入／驗證碼／成績與課表 parser；不參與畢業規則 |
| 課程主檔管線 | `scripts/catalog/ingest.mjs`, `details.mjs`, `pool.mjs` | bounded catalog ingestion、明細／先修／時段寫入 |
| 遷移與 seed | `db/migrations/0001–0040`, `db/seed/*`, `scripts/db/*` | schema 演進、官方規則 seed、dev 學生 |

### 1.6 部署圖

```mermaid
flowchart LR
  user["使用者瀏覽器<br/>[人物]"]

  subgraph RENDER["Render 正式環境 [部署邊界]"]
    proxy["Render Web Service：unidays<br/>[容器：Node.js API + dist 靜態檔（同源）]"]
    pg[("Render PostgreSQL 16：unidays-db<br/>[資料庫容器]")]
    proxy -->|internal connection string| pg
  end

  google["Google Identity<br/>[外部系統]"]
  ais["海大 AIS<br/>[外部系統]"]
  gh["GitHub main 分支<br/>[外部系統：版控]"]
  ci["GitHub Actions CI<br/>[外部系統：web／docs／api]"]
  cron["GitHub Actions keepalive<br/>[外部系統：best effort 每 5 分鐘 /healthz]"]
  ops["維護者 CLI<br/>[維運工具：catalog:ingest／details]"]

  user -->|HTTPS| proxy
  proxy -->|OIDC| google
  proxy -.->|選用| ais
  gh --> ci
  gh -->|push 自動部署| proxy
  ci -.->|品質閘門| gh
  cron -.->|定期戳 /healthz| proxy
  ops -->|AIS 公開目錄| pg

  classDef person fill:#dbe7f5,stroke:#4a79b8,color:#10233e,font-weight:bold
  classDef container fill:#4f86d9,stroke:#1f4f91,color:#ffffff,font-weight:bold
  classDef external fill:#8c8c8c,stroke:#555555,color:#ffffff
  classDef tool fill:#e8eef7,stroke:#9aa7b8,color:#10233e
  class user person
  class proxy,pg container
  class google,ais,gh,ci,cron external
  class ops tool
  style RENDER fill:#f8fbff,stroke:#333333,stroke-width:2px,stroke-dasharray: 6 6
```

> 圖例：[人物] 使用者、[容器]／[資料庫容器] 部署單位、[外部系統] 外部服務或平台、[維運工具] 手動工具、虛線框為部署邊界。

| 元件 | 本機開發 | 正式展示（Render） | 持久化與備註 |
| --- | --- | --- | --- |
| 前端 SPA | Vite dev server `:5173`（proxy `/api`、`/auth` 至 `:3000`）；或 `dist/` 由 API 同源提供 | 同源由 `unidays` 服務提供 `dist/`，不另開前端服務 | 靜態資產由映像檔建置，重新部署即更新 |
| 後端 API | `npm run dev:api`／`npm run start:api`（`node:http`，`:3000`） | Render Web Service `unidays`（`srv-dcl8ra40916s73d89fmg`，Docker runtime，Singapore，free plan），<https://unidays-4ves.onrender.com> | 無本機檔案狀態；工作階段與資料全在 PostgreSQL |
| 資料庫 | Docker `postgres:16-alpine`（`127.0.0.1:5433`） | Render PostgreSQL 16 `unidays-db`（`dpg-dcl8k92vcj2c7391gbl0-a`），Web Service 使用 internal connection string | 規則、使用者、修課紀錄、規劃、頭像（`user_avatars` bytea）與課程主檔皆存 DB；重新部署不影響上傳頭像 |
| 背景／排程 | 無常駐 worker；AIS 同步於 API 請求生命週期內執行 | 無常駐 worker；GitHub Actions `keepalive.yml` 以 best effort 定時戳 `/healthz`（`workflow_dispatch` 可手動觸發） | Render 免費方案閒置約 15 分鐘休眠，第一個請求可能 cold start（數十秒／502）；GitHub scheduled workflow 可能延遲或略過 |
| 課程主檔匯入 | 維護者執行 `catalog:ingest`、`catalog:details`（需 `AIS_PROTOCOL_DIR`） | 目前由維護者對正式 DB 匯入後寫入；非線上排程 | bounded catalog（115-2 全校 1953 門課／2293 筆開課／1840 筆先修） |
| CI/CD | 本機指令與 Git hooks 約定 | GitHub Actions `web`／`docs`／`api`；PR 通過 required checks 與 review 後合併 `main`，Render 自動重新部署 | CI 不使用 secrets、不連外部服務；CI 綠燈不等於外部登入已驗收 |

- 本機：`npm run dev`（Vite 5173 proxy 到 3000）或 Docker Compose（同源 3000，Postgres 5432）。
- 正式：`GET /healthz` 回 `{ data: { db: "ok" } }`；`/auth/google/start` 的 redirect URI 為 `https://unidays-4ves.onrender.com/auth/callback`；展示環境 `NODE_ENV=development` 以啟用 Demo 身分切換（預設 `dev-student`，正式上線可改 `production` 並關閉 Demo）。
- 注意：規則引擎與前端不依賴 AIS；未配置 AIS 時同步端點回明確錯誤，其他匯入照常。

### 1.7 關鍵資料流

1. **檢核**：`GET /api/me/progress` → 讀取目前選定規則（必要時自動建立個人副本）→ `ruleDefinitionFromRow()`（schema 驗證）→ 載入 `records`／`assignments`／`checklist_states`（以及可選 `plan_items`）→ `evaluate()` → 回傳 `CheckResult` 與 `renderRuleZh()` 敘述。
2. **選用規則**：`PUT /api/me/rule-selection` → 載入來源規則（需已發布且官方或公開）→ `ensurePersonalCopy()`：自己建立的規則直接使用；官方／公開規則以 `(owner_id, base_rule_id)` 找既有副本或建立 `usr-*` 副本，並複製 `checklist_states`。
3. **管理發布**：`POST /api/admin/manage/rules` 建草稿 → `PUT` 編輯（僅草稿）→ `POST .../publish` 成功後狀態 `published`（唯讀）→ 修改時 `.../copy` 產生新草稿 → 發布新規則 → `DELETE` 舊規則。
4. **匯入**：前端 `parseImportPayload()` 驗證 → `POST /api/me/imports/preview` 產生 `add/update/duplicate/invalid` 預覽 → 使用者選取並補齊缺學分 → `POST /api/me/imports` 寫入 `records`、`import_batches`、`import_items` → `DELETE /api/me/imports/:batchId` 依 snapshot 還原。
5. **AI 分類**：使用者在 `ClassifyDialog` 複製由 `buildClassificationPrompt()` 產生的提示詞 → 自備 AI 回傳 `unidays.classify/v1` JSON → `parseClassificationResult()` 驗證 categoryId 與課程 key → 預覽 → `POST /api/me/assignments/bulk` 寫入 `assignments`。

---

## <span id="ch2">2. 介面需求與設計 (Interface Requirement and Design)</span>

### 2.1 介面總表

| 介面名稱 | 介面提供者 | 介面使用者 | 連結方式 | 輸入資料 | 輸出資料 | 介面描述 |
| --- | --- | --- | --- | --- | --- | --- |
| 規則引擎 `evaluate` | `src/rules/engine.ts` | progress / plan / testCases / gpa 周邊 | TypeScript 函式呼叫 | `RuleDefinition`, `RecordInput[]`, `EvaluateContext` | `CheckResult` | 純函式，無 I/O |
| 規則驗證 `validateRule` | `src/rules/schema.ts` | API、前端表單、AI 匯入、seed | TypeScript 函式呼叫 | `unknown` | `{ok, rule}` 或 `problems[]` | 前後端同一份 schema |
| 規則 CRUD API | `server/routes/rules.ts` | Web SPA | HTTP JSON | `definition`, `visibility` | `{ rule }` | 擁有者限制、已發布唯讀、restore |
| 規則選用 API | `server/routes/rule-selection.ts` | Web SPA | HTTP JSON | `{ ruleId }` | `{ selected, copied, available }` | 自動個人副本 |
| 進度 API | `server/routes/progress.ts` | ProgressPage, PlanPage | HTTP GET | `scenario`, `planId` | `ProgressData` | 完整 `CheckResult` |
| 紀錄／指定 API | `server/routes/records.ts` | RecordsPage, ProgressPage | HTTP | CRUD JSON | 紀錄／assignments | 驗證、同源檢查 |
| 規劃 API | `server/routes/plan.ts` | PlanPage | HTTP | plan items JSON | 規劃、驗證、比較 | 規劃不寫入 records |
| 匯入 API | `server/routes/imports.ts` | ImportDialog | HTTP | `unidays.import/v1` | 預覽／批次／undo | 缺學分拒絕提交 |
| 課程主檔 API | `server/routes/catalog.ts` | PlanPage, GlobalSearch | HTTP GET | `q/dept/term/requirement/area/cursor/limit` | 課程／開課／先修 | bounded catalog，缺資料回空 |
| GPA API | `server/routes/gpa.ts` | GradesPage | HTTP GET | 無（用目前規則） | `GpaResponse` | 過去 `passScore` 參數已移除（400） |
| 管理 API | `server/routes/admin-manage.ts` | Admin pages | HTTP | 規則 JSON／角色 | 規則清單／詳細／測試 | admin/sysadmin；規則發布後唯讀 |
| 帳戶／偏好 API | `server/routes/account.ts`, `preferences.ts` | AccountMenu, Settings | HTTP/PATCH | 個資、頭像、偏好 | 設定 | 頭像 magic bytes 驗證 |
| AIS 同步／匯入器 API | `server/routes/sync.ts`, `importers.ts` | SyncDialog | HTTP | 學號、密碼、驗證碼 | 同步結果／可用來源 | 密碼只在記憶體 |
| 身分 API | `server/routes/auth.ts`, `demo.ts` | 前端啟動 | HTTP | Google callback／demo sub | session | cookie HttpOnly / SameSite |
| 課程目錄 ingestion | `scripts/catalog/*.mjs` | 維運者 | CLI | AIS 公開目錄 | DB 寫入 | 需 `AIS_PROTOCOL_DIR` |
| Google OIDC / AIS / 資料庫 | 外部/PostgreSQL | API Server | HTTPS / SQL | 協定請求 / SQL | 回應 | 外部依賴 |

### 2.2 HTTP API 通則與實際請求／回應範例

- 所有成功回應：`{ "data": ..., "meta": { "requestId": "...", "generatedAt": "..." } }`。
- 所有失敗回應：`{ "error": { "code": "...", "message": "...", "details"?: [...], "retryable": boolean }, "meta": {...} }`。
- 認證：HttpOnly `planner_session` cookie（DB 存 token SHA-256、可撤銷）；非 production 可用 `planner_demo_identity` cookie 切換 demo 身分。
- 寫入請求須通過 `isSameOrigin`（檢查 `Origin` 與 `Host`，容忍 dev proxy / curl 無 Origin）。
- 驗證錯誤明細在 `error.details`：`[{ "field": "items[0].credits", "reason": "..." }]`。
- 回應標頭：個人 API `Cache-Control: no-store`；靜態資產 immutable。

#### 2.2.1 取得目前進度

```http
GET /api/me/progress?scenario=inProgress HTTP/1.1
Host: localhost:3000
Cookie: planner_session=...
```

成功（200，節錄）：

```json
{
  "data": {
    "selectedRule": {
      "id": "usr-9e155cab-...",
      "name": "資訊工程學系 113 入學 日間學士班",
      "isCopy": true,
      "baseRuleId": "cse-113-day",
      "sourceKind": "copy",
      "passingScore": 60,
      "definition": { "schemaVersion": "2.0", "totalCredits": 135, "categories": [], "checklist": [] }
    },
    "result": {
      "ruleName": "資訊工程學系 113 入學 日間學士班",
      "scenario": "inProgress",
      "passingScore": 60,
      "total": { "targetCredits": 135, "countedCredits": 138, "gap": 0, "state": "met" },
      "byStatus": { "earned": 97, "inProgress": 41, "planned": 0, "remaining": 0, "target": 135 },
      "categories": [
        { "id": "REQ", "name": "系訂必修", "targetCredits": 50, "countedCredits": 46, "gap": 4, "state": "notMet" }
      ],
      "overall": "incomplete",
      "hasPlan": false,
      "trace": [],
      "requirements": [
        { "id": "required-courses", "label": "18 門指定必修", "satisfied": false, "matched": ["..."], "missing": ["資工系專題(二)", "資訊專題討論"], "chooseAtLeast": 18 }
      ]
    },
    "narrative": { "title": "資訊工程學系 113 入學 日間學士班", "summary": ["..."], "sections": ["..."], "advancedCount": 77 },
    "recordCount": 63,
    "dataSyncedAt": "2026-12-20T12:00:00+08:00",
    "planId": null,
    "plan": null
  },
  "meta": { "requestId": "c1c726f3-...", "generatedAt": "2026-12-22T21:24:15.374+08:00" }
}
```

失敗（400 / 401 / 404）：

```json
{
  "error": { "code": "REQUEST_INVALID", "message": "scenario 只能是 completed、inProgress、planned。", "retryable": false },
  "meta": { "requestId": "req-123", "generatedAt": "2026-12-22T21:24:15.374+08:00" }
}
```

| 狀態 | 錯誤碼範例 | 情境 |
| --- | --- | --- |
| 400 | `REQUEST_INVALID` / `RULE_NOT_SELECTED` | 查詢參數非法、尚未選規則就指定分類 |
| 401 | `AUTH_REQUIRED` | 無有效 session |
| 403 | `AUTH_FORBIDDEN` / `AUTH_ORIGIN_MISMATCH` | 非管理員呼叫管理 API、寫入請求來源不同 |
| 404 | `RESOURCE_NOT_FOUND` / `COURSE_NOT_FOUND` / `PLAN_NOT_FOUND` / `RULE_NOT_FOUND` | 找不到資源 |
| 409 | `RULE_VERSION_IMMUTABLE` / `IMPORT_ALREADY_UNDONE` | 修改已發布規則、重複撤銷匯入批次 |
| 400 | `RULE_VALIDATION_FAILED` / `RULE_NOT_DRAFT` / `REQUEST_INVALID` | 規則 JSON 驗證失敗（`details` 列出欄位）、非草稿狀態或一般欄位驗證失敗 |

#### 2.2.2 選用官方規則（自動個人副本）

```http
PUT /api/me/rule-selection
Content-Type: application/json
Origin: http://localhost:3000
Cookie: planner_session=...

{ "ruleId": "cse-113-day" }
```

200：

```json
{
  "data": {
    "selected": { "id": "usr-9e155cab-...", "isCopy": true, "baseRuleId": "cse-113-day", "status": "published", "visibility": "private", "definition": { "schemaVersion": "2.0" } },
    "copied": true,
    "switchedToCopy": true,
    "sourceRule": { "id": "cse-113-day", "isOfficial": true },
    "available": []
  },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

#### 2.2.3 管理端規則建立／發布

```http
POST /api/admin/manage/rules
Cookie: planner_session=...  // admin role
Content-Type: application/json
Origin: http://localhost:3000

{
  "definition": {
    "schemaVersion": "2.0",
    "name": "範例系 115 入學",
    "school": "示例大學",
    "totalCredits": 128,
    "passingScore": 60,
    "typeMap": { "必修": "REQ", "選修": "ELE" },
    "categories": [
      { "id": "REQ", "name": "系訂必修", "minCredits": 50 },
      { "id": "ELE", "name": "選修", "minCredits": 46 }
    ],
    "checklist": []
  }
}
```

成功 200：`{ "data": { "rule": { "id": "rule-...", "status": "draft", ... } } }`。
發布後再 `PUT /api/admin/manage/rules/:ruleId` 修改 → 409：

```json
{
  "error": { "code": "RULE_VERSION_IMMUTABLE", "message": "已發布的規則不可修改；請建立副本後修改新草稿。", "retryable": false },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

#### 2.2.4 匯入預覽與提交

```http
POST /api/me/imports/preview
Content-Type: application/json

{
  "payload": {
    "schema": "unidays.import/v1",
    "kind": "records",
    "term": "115-1",
    "items": [
      { "courseCode": "CS101", "courseName": "程式設計", "credits": null, "status": "inProgress", "score": null }
    ]
  }
}
```

預覽 200（節錄）：

```json
{
  "data": {
    "payload": { "schema": "unidays.import/v1", "kind": "records", "items": [ ... ] },
    "preview": {
      "counts": { "add": 0, "update": 0, "duplicate": 0, "invalid": 1 },
      "entries": [
        { "index": 0, "action": "invalid", "reason": "請補填學分", "item": { "courseName": "程式設計", "credits": null } }
      ]
    }
  },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

提交 `POST /api/me/imports` 帶 `payload`、`indexes`（1–5000 的整數，最多 500 筆有效項目）、`source`（≤40 字）；若仍缺學分 → 400 `REQUEST_INVALID`（訊息列出缺少學分的第 N 筆）。成功回 `{ batchId, added, updated, skipped }`；`DELETE /api/me/imports/:batchId` 可撤銷（重複撤銷 409 `IMPORT_ALREADY_UNDONE`、不存在 404），回 `{ batchId, undone: true, removed, restored }`。

#### 2.2.5 AI 提示詞與分類輸出契約

```http
POST /api/me/assignments/bulk
Content-Type: application/json

{
  "items": [
    { "key": "B9M01ZKU", "categoryId": "CE", "tags": ["domainSociety"] }
  ]
}
```

成功 200：`{ "data": { "applied": 1, "items": [ { "key": "B9M01ZKU", "categoryId": "CE", "tags": ["domainSociety"] } ] } }`。
AI 輸出須貼上 ```` ```json\n{"schema":"unidays.classify/v1","items":[...]}\n``` ````；`parseClassificationResult` 檢查 schema、重複 key、未知 key（忽略並提示）、categoryId 必須在目前規則中、tags 為字串陣列（每個 trim 後 ≤60 字元，套用時伺服器去重並截取最多 20 個）。

#### 2.2.6 錯誤與邊界一致性

- 對未知路由一律 404 envelope（靜態 SPA fallback 不吃 `/api/*`、`/auth/*`）。
- DB 不可用時 `/healthz` 回 503 `INTERNAL`；未預期例外回 500 不含 stack。
- 最大 body：`readJsonBody` 預設 16 KB（一般 CRUD、偏好、checklist）；規則建立／更新 256 KB；管理端規則建立／更新／測試 512 KB；匯入預覽／提交 512 KB；規劃建立／更新／驗證 256 KB；bulk assignments 256 KB；頭像請求 400 KB（解碼後 PNG/JPEG/WebP ≤256 KB）。items 上限：匯入 500 筆、規劃 100 項、bulk assignments 500 筆、分類套用 tags 20 個、自訂計分規定 20 組、規則測試案例 50 個。
- 所有時間以 ISO 8601 含時區偏移輸出。

---

## <span id="ch3">3. 流程設計 (Process Design)</span>

### 3.1 規則選用與個人副本

```mermaid
sequenceDiagram
  actor S as 學生
  participant W as React SPA
  participant API as rule-selection / repository
  participant DB as PostgreSQL
  S->>W: 選擇官方或公開規則
  W->>API: PUT /api/me/rule-selection {ruleId}
  API->>DB: loadRuleRow + canSelectRule (published & official/public)
  alt 來源是自己的規則
    API->>DB: setSelectedRule(user, ruleId)
  else 官方或公開規則
    API->>DB: 查 (owner_id, base_rule_id) 既有副本
    opt 沒有副本
      API->>API: validateRule(source.payload) + hashPayload
      API->>DB: INSERT rules (usr-* copy, private, published, base_rule_id, hash)
      API->>DB: copy checklist_states source → copy
    end
    API->>DB: setSelectedRule(user, copy.id)
  end
  API-->>W: selected(rule detail), copied, switchedToCopy, sourceRule, available
```

### 3.2 進度檢核流程

```mermaid
flowchart TD
  A[GET /api/me/progress scenario/planId] --> B[驗證登入與參數]
  B --> C["loadRecordRows（LEFT JOIN courses 取 primaryArea／secondaryArea／requirementKind／department）+ loadAssignments + loadChecklistStates"]
  C --> D{planId?}
  D -->|是| E[loadPlanRow / planItems；使用 plan 綁定規則]
  D -->|否| F[getSelectedRuleRow → 必要時確保個人副本]
  E --> G[ruleDefinitionFromRow = validateRule payload]
  F --> G
  G --> H["evaluate(definition, records, ctx)<br/>scenario / assignments / checklist / plan"]
  H --> I[renderRuleZh]
  I --> J[回傳 ProgressData envelope]
```

### 3.3 匯入與撤銷狀態

```mermaid
stateDiagram-v2
  [*] --> Parsed: 貼上/上傳 CSV/JSON/文字
  Parsed --> Invalid: parseImportPayload 失敗（欄位錯誤）
  Parsed --> Previewed: POST /imports/preview
  Previewed --> InvalidEntry: action=invalid（缺學分等）
  InvalidEntry --> Previewed: 補填學分/修正
  Previewed --> Committed: POST /imports（indexes 只含 add/update）
  Committed --> Undone: DELETE /imports/:batchId
  Undone --> [*]
  Invalid --> [*]
```

- 同一 payload 重複預覽不寫 DB；提交在交易前先驗證缺學分項目，若選中的 invalid 缺學分就 400。
- 提交後 `import_batches` 保存 summary，`import_items` 保存每筆 action（add/update）、before（update snapshot）與 after；撤銷時更新回 before 或刪除新增紀錄、標記 `undone_at`。

### 3.4 分類與待分類

```mermaid
flowchart LR
  R[Record] --> X{exclude 命中?}
  X -->|是| EX[排除課程：不計學分]
  X -->|否| AS{有 assignments?}
  AS -->|categoryId| AC[使用個人分類]
  AC --> T[合併 assignment tags + rule tags]
  AS -->|否| CL{classify 命中?}
  CL -->|依 priority 選第一筆| CC[使用 classify.to + tags]
  CL -->|否| TM{typeMap 命中?}
  TM -->|是| TC[使用 typeMap.to]
  TM -->|否| UN[待分類：unclassified，不計入分類]
  AC --> CNT[引擎計算：isPassed + 去重 + 上限/overflow + 子分類/requirements]
  CC --> CNT
  TC --> CNT
```

- 同科目鍵：正規化課號（NFKC、去空白、大寫）優先，無課號用正規化課名；`courseInList` 另去除 AIS 課名開頭序號（如 `28-`）。
- 及格判定：`isPassed(record, passingScore)`：有 0–100 數字成績一律以 `passingScore` 比較；無數字成績才看 `outcome/status`（`exempt` 且有學分 → 抵免學分計入；0 學分的 `exempt` → 只作條件證據）。

### 3.5 規劃與比較

```mermaid
sequenceDiagram
  actor U as 學生
  participant P as PlanPage
  participant API as /api/me/plans
  participant DB as PostgreSQL
  U->>P: 建立規劃 / 加入課程（手動或主檔）
  P->>API: POST /api/me/plans {name, items?}
  API->>DB: insert plans (rule_id=目前個人規則) + plan_items 快照
  U->>P: 儲存/驗證/試算
  P->>API: PUT /plans/:id (items), POST /plans/:id/validate, GET /progress?planId=:id
  API->>DB: 讀 plans/plan_items + 課程主檔 offerings/preqs
  API->>API: parsePlanItems → validatePlan（學期學分/開課/先修/衝堂）
  API->>API: evaluate(planItem→planned records) + itemContribution + diff
  API-->>P: plan detail / validation checks / CheckResult(itemContribution, diff)
  U->>P: 選擇 A/B 並排比較
  P->>API: GET /api/me/plans/compare?left=&right=
  API->>DB: 讀取兩規劃與各自綁定規則，呼叫 evaluate
  API-->>P: {left,right,compare{totalGapLeft/Right,categories}}
```

### 3.6 管理員發布與學生規則分享

```mermaid
stateDiagram-v2
  [*] --> draft: POST /admin/manage/rules
  draft --> draft: PUT /admin/manage/rules/:id（更新草稿／測試案例）
  draft --> published: POST .../publish（需 validateRule 通過）
  published --> published: 唯讀（PUT 回 409 RULE_VERSION_IMMUTABLE）
  published --> draft: POST .../copy（新 id 草稿，不覆寫舊規則）
  published --> [*]: DELETE（管理員可刪任何規則；學生不可刪已發布官方）
  draft --> [*]: DELETE
```

- 學生規則建立時即為 `published`，可設 `visibility: private|public`；公開後可被其他學生搜尋並套用（其選用時另建自己的副本）。
- 刪除規則：學生僅能刪自己的規則；管理員可刪任何規則（含學生規則）；刪除來源副本時 `base_rule_id` 設 NULL（schema FK `on delete set null`），不影響使用者資料。
- checklist 覆蓋狀態綁定 `rule_id`（無版本概念）；切換規則不會沿用其他規則的覆蓋。

#### 3.6.1 規則與個人副本狀態圖

```mermaid
stateDiagram-v2
  [*] --> OfficialDraft: 管理員建立草稿
  OfficialDraft --> OfficialPublished: publish（validateRule 通過）
  OfficialPublished --> OfficialPublished: 唯讀（PUT 回 409 RULE_VERSION_IMMUTABLE）
  OfficialPublished --> AdminCopyDraft: copy（新 id 草稿）
  AdminCopyDraft --> OfficialPublished: 修改後 publish 為新規則
  [*] --> StudentRulePublished: 學生建立（status=published）
  OfficialPublished --> PersonalCopy: 選用／首次修改（ensurePersonalCopy）
  StudentRulePublished --> PersonalCopy: 其他學生選用公開規則（複製）
  PersonalCopy --> PersonalCopy: 擁有者修改／restore 還原來源
  OfficialPublished --> [*]: 管理員刪除（副本 base_rule_id 設 NULL）
  PersonalCopy --> [*]: 擁有者或管理員刪除
```

### 3.7 例外處理與併發

- **重複提交**：`ensurePersonalCopy` 捕捉唯一鍵 `23505` 並讀回既有副本；`PUT /api/me/assignments` 以 `on conflict (user_id, course_key) do update`；匯入提交先算 preview，提交時寫入 transaction 風格的加總（目前為多個 statement，失敗時回 500，推進度不假稱成功）。
- **同時操作**：同一使用者登入多視窗各自持有 session cookie；作業以 user_id 隔離；管理員併發發布時，第二次 PUT 因狀態已 published 回 409。
- **請求超時／回應遺失**：前端 API client 將網路錯誤轉為 `NETWORK_ERROR` 並保留輸入；使用者在匯入／規劃儲存失敗時可重試；規劃與匯入皆為明確提交，不自動重送以避免重複。
- **AIS 同步**：同一使用者同時只允許一個進行中的同步（`SYNC_ALREADY_RUNNING`）；300 秒過期回 `SYNC_EXPIRED`；取消同步呼叫 DELETE。
- **DB 失敗**：`/healthz` 503；一般查詢錯誤回 500 `INTERNAL` 並記錄 log（不含敏感資料）。

---

## <span id="ch4">4. 使用者畫面設計 (User Interface Design)</span>

### 4.1 資訊架構與設計原則

- 學生主導覽（桌面頂部 tabs／手機底部浮動條）：`/` 畢業進度、`/grades` 成績分析、`/plan` 課表規劃、`/records` 修課紀錄；管理端 `/admin`（規則）、`/admin/rules`（編輯）、`/admin/users`（帳號）。
- 頂部固定殼層含 brand「UniDays」、全域搜尋（Ctrl/⌘K）、帳號選單（登入者、Demo 身分、主題、帳戶設定、登出）。
- 設計 tokens（`src/design-system/tokens.css`）採語意色彩（surface、text、primary、success、warning、destructive、border、ring）、Geist／Space Grotesk 字體與 4px 間距；深色模式以 `.dark` 覆寫；尊重 `prefers-reduced-motion`。
- 行動優先：390×844 主要頁面不橫向溢位；命中區域 ≥44px（行動）。

### 4.2 頁面規格

| 路由 | 主要元件 | 內容與互動 |
| --- | --- | --- |
| `/` | `ProgressPage`、`RuleSelectionCard`、`RuleEditorForm`（inline 目標編輯） | 規則名稱與來源徽章；三視角 ToggleGroup（已完成／包含修課中／包含規劃）；四段進度條與摘要；待分類提示（不佔進度條）；checklist override／恢復；分類卡（目標編輯、各子分類上下限、課程列分類下拉與「領域／標籤」Popover、超額與原因）；指定課程門檻（已符合數／缺少清單）；標籤學分門檻；規劃選擇（scenario=planned） |
| `/grades` | `GradesPage` | 卡片顯示「目前及格分數：N 分」與來源規則／系統預設、前往「在規則中修改」；四張摘要（平均、平均績點、已取得學分、紀錄數）；每學期趨勢表；計分規定選擇、bands 表與自訂對話框（名稱、級距、績點）；空資料引導 |
| `/plan` | `PlanPage` | 規則／紀錄 gate；規劃選擇與名稱；驗證結果（termCredits／offering／prerequisite／conflict）；項目表單（新增／編輯／移除）；課程主檔搜尋與加入；試算摘要（總計入、規劃中、尚缺、缺口清單）；貢獻明細（計入／超額／重複／待分類／排除）；兩方案比較（A/B 選擇、總缺口與分類缺口對照） |
| `/records` | `RecordsPage`、`ImportDialog`、`ClassifyDialog`、`SyncDialog` | 摘要（筆數、及格分數與規則來源）；搜尋、狀態篩選、排序表；新增／編輯對話框（課名、課號、學分必填、學期格式 115-1、分數 0–100、等第、類型、原始狀態、outcome）；刪除；匯入檔案（來源選項、貼上／上傳、欄位對應、預覽、提交、歷史與撤銷）；AI 轉換成績單；AI 分類課程；AIS 同步 |
| `/rules/new`、`/rules/:ruleId` | `RuleEditorPage`、`RuleEditorForm` | 基本資料（名稱、學校、總學分、passingScore）、分類列表、typeMap、checklist、進階設定（預設收起、顯示「進階設定 N 項」、展開為 JSON 編輯器）、中文規則預覽、AI 產生規則（標示未驗證）、儲存／分享設定／套用／還原／刪除 |
| `/admin` | `AdminHomePage`、`AdminAccessGate` | 角色檢查（僅 admin/sysadmin）；規則清單（官方／學生公開／我的）、建立草稿、編輯、套用副本、發布／刪除、進入測試 |
| `/admin/rules` | `AdminRuleEditorPage` | 共用 `RuleEditorForm`＋管理員發布、副本、測試案例編輯／執行（顯示測試案例通過／失敗與問題） |
| `/admin/users` | `AdminUsersPage` | 僅 sysadmin；搜尋使用者、角色標籤、設為 admin／取消 admin |

#### 主要畫面截圖（行動版 390×844，Iteration 3 最終版）

以下為 2026/12/23 以 dev-student 種子資料擷取的目前介面截圖（桌面版採相同元件、tokens 與資訊架構；行動版無橫向溢位）：

![畢業進度頁（行動版）](../requirements/validation/mobile/home.png)

![成績分析頁（行動版）](../requirements/validation/mobile/grades.png)

![課表規劃頁（行動版）](../requirements/validation/mobile/plan.png)

![修課紀錄頁（行動版）](../requirements/validation/mobile/records.png)

> 歷史線稿（Iteration 1／2 的 `AP-UI` 編號）保留於 [wireframes/](../requirements/wireframes/README.md) 作為對照；現行畫面規格以本節表格與截圖為準。

### 4.3 表單與回饋狀態

- 每個非同步操作有 loading／disabled 狀態、成功 toast（`top-right` 定位不遮擋內容）、錯誤 alert／toast；表單錯誤顯示於欄位或表單上方並保留輸入。
- 對話框：focus trap、Esc 關閉、關閉後焦點回原元素（`useDialogFocus`）；Popover 與 Select 鍵盤可操作。
- 空資料、未登入、錯誤狀態皆有專屬卡片與下一步 CTA；A11y 語意角色（`role=alert`、`aria-busy`、`aria-label`、跳至主要內容連結）。
- 圖表／進度條提供文字替代與數值；狀態不只依賴顏色。

---

## <span id="ch5">5. 資料設計 (Data Design)</span>

### 5.1 資料庫 Schema（PostgreSQL 16）

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ records : owns
  users ||--o{ assignments : owns
  users ||--o{ checklist_states : owns
  users ||--o{ plans : owns
  users ||--o{ import_batches : creates
  users ||--o{ import_items : owns
  users ||--o{ user_rule_selections : selects
  users ||--o{ user_preferences : has
  users ||--o| user_avatars : has
  rules ||--o{ user_rule_selections : selected_as
  rules ||--o{ rules : "base_rule_id / copy"
  rules ||--o{ checklist_states : bound_rule
  rules ||--o{ plans : bound_rule
  plans ||--o{ plan_items : contains
  import_batches ||--o{ import_items : contains
  courses ||--o{ course_offerings : offered
  courses ||--o{ course_prerequisites : requires
  departments ||--o{ users : belongs
  student_sync_state ||--|| users : tracks
```

#### 5.1.1 資料表清單（最終 schema 共 20 張表，migration 0001–0040）

| 資料表 | 主要欄位與約束 | 用途 |
| --- | --- | --- |
| `users` | `user_id uuid PK`, `google_sub unique`, `email`, `role`（student/admin/sysadmin）, `dept_id FK departments`, `entry_year`, `program`, `ais_account`, `display_name`, `last_login_at` | 身分、學籍、角色 |
| `sessions` | `token_hash PK`（SHA-256）, `user_id FK`, `user_agent`, `created_at`, `expires_at`, `revoked_at` | cookie 工作階段（token 明文不落庫） |
| `departments` | `dept_id PK`, `name`, `college`, `active` | 系所清單 |
| `rules` | `id text PK`, `owner_id FK users`（NULL=官方）, `name`, `school`, `total_credits`, `passing_score`, `payload jsonb`, `status`（draft/published）, `visibility`（private/public）, `base_rule_id FK rules ON DELETE SET NULL`, `base_rule_content_hash`, `test_cases jsonb`, timestamps | 官方與學生規則；個人副本唯一鍵 `(owner_id, base_rule_id)` |
| `user_rule_selections` | `user_id PK/FK`, `rule_id FK rules`, `updated_at` | 學生目前選用副本 |
| `records` | `(user_id, record_key) PK`, `code`, `name`, `credits numeric(4,1) 0–60`, `status` 列舉（passed/failed/inProgress/transfer/waived/excluded/unknown）, `term`, `score 0–100`, `grade`, `type`, `outcome`, `raw jsonb`, `source`, `synced_at`, timestamps | 修課紀錄；狀態只存原始來源值，通過即時判定 |
| `assignments` | `(user_id, course_key) PK`, `category_id nullable`, `tags text[]`, `updated_at`；`course_key` 非空 | 個人分類與領域／標籤指定 |
| `checklist_states` | `(user_id, rule_id, item_id) PK`, `state`（done/pending） | checklist 手動覆蓋（綁規則、無版本） |
| `plans` | `id uuid PK`, `owner_id FK`, `rule_id FK`, `name` 非空, timestamps | 多份修課規劃 |
| `plan_items` | `id uuid PK`, `plan_id FK cascade`, `term`, `code`, `name`, `credits`, `category_hint`, `offering_id`, `section_id`, `instructors text[]`, `meeting_slots jsonb`, `captured_at`, `sort`, `created_at` | 規劃課程快照；不寫回 records |
| `import_batches` | `batch_id uuid PK`, `user_id FK`, `source`, `payload jsonb`, `summary jsonb`, `created_at`, `undone_at` | 匯入批次／撤銷 |
| `import_items` | `item_id uuid PK`, `batch_id FK cascade`, `user_id`, `record_key`, `action`（add/update）, `before jsonb`, `after jsonb`, `created_at` | 匯入逐筆快照 |
| `user_preferences` | `user_id PK/FK`, `preferences jsonb`, `updated_at` | 主題／計分規定等偏好 |
| `user_avatars` | `user_id PK/FK`, `mime_type`, `bytes bytea`, `updated_at` | 裁切後頭像（≤256 KB） |
| `student_sync_state` | `user_id PK/FK`, `last_success_at`, `last_attempt_at`, `last_result`, `last_error_code` | AIS 同步狀態 |
| `courses` | `course_code PK`, `course_name_zh`, `course_name_en`, `credits`, `hours`, `department`, `department_id`, `requirement_kind`, `primary_area`, `secondary_area`, `curriculum_attribute`, `feature_domains text[]`, `description`, `prerequisites_text_zh/en`, ... | 課程主檔（bounded catalog，非完整全校目錄） |
| `course_offerings` | `offering_id PK`, `course_code`, `term`, `section`, `department`, `instructors text[]`, `requirement_kind`, `credits`, `hours`, `enrollment_*`, `meeting_slots jsonb`, `classroom`, `distance_learning`, `schedule_status`, `source_pkno`, `raw jsonb` | 開課班別與時段 |
| `course_prerequisites` | `course_code PK`, `prerequisite_text_zh/en`, `prerequisite_codes text[]`, `confidence`, `source` | 先修資料 |
| `course_catalog_sync_state` | `scope PK`, `last_success_at`, `last_result`, `coverage jsonb`, `warnings jsonb` | 目錄 ingestion 狀態 |
| `schema_migrations` | migration tracking | 遷移紀錄 |

> 舊版 I2 資料表（`student_records`、`student_overrides`、`student_condition_overrides`、`student_plans`、`department_admins`、`rule_bundles`、`rule_versions`、`rule_sources`、`rule_clauses`、`review_records`、`test_runs`、`requirement_models`、`course_classifications`、`record_course_links`、`course_aliases`、`subject_overrides`）均由 migration **0040** 移除或轉換。歷史 migrations 0001–0039 保留於 repo 以重現演進，但新安裝只需依序套用。

### 5.2 檔案結構

```text
ntouer-academic-planner/
├─ src/
│  ├─ pages/            ProgressPage、GradesPage、PlanPage、RecordsPage、RuleEditorPage、AdminPages
│  ├─ components/       RuleEditorForm、ImportDialog、ClassifyDialog、SyncDialog、AccountMenu、GlobalSearch、AdminAccessGate 等
│  ├─ api/              API client、envelope 與型別
│  ├─ rules/            types、schema、catalog、passing、engine、render、testCases、planValidator
│  ├─ import/           schema、mapping、csv-payload、preview、aiPrompts、classify、options、prompt
│  ├─ grades/           gpa、gradingSchemes
│  ├─ design-system/    tokens.css 與共用 UI 樣式
│  ├─ student/          StudentShell
│  └─ terms/、utils/、courses/、lib/  學期、CSV、課程與共用工具
├─ server/
│  ├─ app.ts            HTTP router、envelope、同源檢查
│  ├─ http/             request／envelope
│  ├─ auth/             oidc、cookies、session、demo
│  ├─ routes/           rules、rule-selection、progress、records、plan、gpa、imports、catalog、admin-manage、account、preferences、auth、sync、importers
│  ├─ rules/            repository、data
│  └─ ais/              adapter、fixtures、upstream protocol
├─ db/
│  ├─ migrations/       0001–0040 SQL migrations（最終 schema 由 0040 重整）
│  └─ seed/             系所、dev 使用者、規則 seed（rules/113-cse.json、115-mmd.json）
├─ scripts/             db／catalog ingestion／docs／verify-*.mjs
├─ data/rules/          官方來源快照、coverage 與 sources manifest
├─ docs/                requirements／design／validation／wireframes
├─ public/              Vite 靜態資產
├─ Dockerfile、compose.yaml
└─ package.json
```

### 5.3 RuleDefinition JSON 結構（與引擎共用 schema）

```json
{
  "schemaVersion": "2.0",
  "name": "資訊工程學系 113 入學 日間學士班",
  "school": "國立臺灣海洋大學",
  "totalCredits": 135,
  "passingScore": 60,
  "typeMap": { "必修": "REQ", "選修": "ELE", "通識": "CE" },
  "categories": [
    { "id": "CE", "name": "共同教育", "minCredits": 28, "note": "..." },
    { "id": "REQ", "name": "系訂必修", "minCredits": 50, "courses": ["程式設計", "離散數學"] },
    { "id": "ELE", "name": "選修", "minCredits": 57 }
  ],
  "checklist": [
    { "id": "english", "label": "英文畢業門檻" },
    { "id": "conduct", "label": "操行成績各學期及格" },
    { "id": "pe", "label": "體育四學期" },
    { "id": "swim", "label": "游泳課程一學期（含免修）" }
  ],
  "advanced": {
    "priority": ["CE", "REQ", "ELE"],
    "subCategories": [
      { "id": "domainSociety", "name": "社會脈動", "parent": "CE", "minCredits": 0, "maxCredits": 4, "tags": ["domainSociety"] }
    ],
    "caps": [{ "scope": "tag", "id": "domainSociety", "maxCredits": 4 }],
    "classify": [
      { "match": { "nameContains": "社會脈動" }, "to": "CE", "tags": ["general", "domainSociety"] },
      { "match": { "attr": "type:通識" }, "to": "CE", "tags": ["general"] }
    ],
    "exclude": [{ "nameContains": "軍訓" }],
    "tagRules": [],
    "requirements": [
      {
        "id": "required-courses",
        "label": "18 門指定必修",
        "courses": ["微積分(上)", "微積分(下)"],
        "chooseAtLeast": 18,
        "aliases": { "微積分(上)": ["B5711M97"], "微積分(下)": ["B5721M97"] }
      }
    ],
    "derive": [
      { "checklistId": "pe", "rule": { "type": "semesterCount", "tag": "pe", "min": 4 } }
    ],
    "termCredits": { "min": 9, "max": 27 }
  }
}
```

- `RuleMatch` 白名單：`code`、`codePrefix`、`name`、`namePrefix`、`nameContains`、`attr`（`key:value`，key 只允許 `outcome/type/status/term/grade/tag/code/primaryArea/secondaryArea/requirementKind/department`；後四者由 `records`／`plan_items` 以課號 LEFT JOIN `courses` 補上，缺主檔時為 null 不命中）。不可使用 regex／程式碼。
- `derive.rule.type`：`exists`、`semesterCount`、`count`、`tagCredits`、`credits`。
- schema 驗證會檢查：唯一 id、參照存在（`to/parent/overflowTo`）、數字範圍（`minCredits`、`maxCredits >= minCredits`、credits 0–400）、清單長度與重複、省略未定義欄位。

### 5.4 其他 JSON 契約

| 契約 | 位置／版本 | 用途 |
| --- | --- | --- |
| `unidays.import/v1` | `src/import/schema.ts` | 匯入／AI 成績單輸出：`schema`, `kind`（records/plan）, `term`, `items[{courseCode, courseName, credits, score, grade, status, outcome, type, term}]`, `warnings` |
| `unidays.classify/v1` | `src/import/classify.ts` | AI 分類輸出：`schema`, `items[{key, categoryId, tags}]` |
| `CheckResult` | `src/rules/types.ts` | 引擎輸出：`total`, `byStatus`, `categories`, `subCategories`, `checklist`, `requirements`, `tagRules`, `unclassified`, `trace`, `itemContribution`, `missing`, `diff`, `overall`, `hasPlan` |
| `GradingScheme` | `src/grades/gradingSchemes.ts` | `id/name/description/maxScore/bands[{min,max,letter,label,points}]`；不再含 `passScore` |
| API envelope | `server/http/envelope.ts` | `{ data, meta }` / `{ error, meta }` |

### 5.5 遷移與 Seed

- 遷移：`db/migrations/0001`–`0040`（依序套用）；`npm run db:migrate`。
- 種子：`db/seed/001–004`（系所、dev 使用者、admin、sysadmin）與 `db/seed/rules/113-cse.json`、`115-mmd.json`；`npm run db:seed` 建立 `cse-113-day`、`mmd-115-day` 官方規則與 `dev-student` 52 筆示範紀錄；seed 規則若已存在但內容不同會要求 `db:reset`。
- 課程主檔：`npm run catalog:ingest -- --term 115-2 --all` 與 `catalog:details`（需 `AIS_PROTOCOL_DIR`），為 bounded ingestion，不保證完整全校目錄；本機 DB 依執行結果可為空，缺資料時規劃頁仍可用手動輸入。

---

## <span id="ch6">6. 類別圖設計 (Class Diagram)</span>

```mermaid
classDiagram
  class RuleDefinition {
    +string name
    +string school
    +number totalCredits
    +number passingScore
    +Record~string,string~ typeMap
    +RuleCategory[] categories
    +RuleChecklistItem[] checklist
    +RuleAdvanced advanced
  }
  class RuleCategory {
    +string id
    +string name
    +number minCredits
    +number maxCredits
    +string[] courses
    +string note
  }
  class RuleSubCategory {
    +string id
    +string name
    +string parent
    +number minCredits
    +number maxCredits
    +string[] courses
    +string[] tags
  }
  class RuleMatch {
    +string code
    +string codePrefix
    +string name
    +string namePrefix
    +string nameContains
    +string attr
  }
  class RuleClassifyEntry {
    +RuleMatch match
    +string to
    +string[] tags
  }
  class RuleCap {
    +string scope
    +string id
    +number maxCredits
    +string overflowTo
    +number overflowMaxCredits
    +string inCategory
  }
  class RuleRequirement {
    +string id
    +string label
    +string[] courses
    +number chooseAtLeast
    +Record aliases
  }
  class RuleChecklistItem {
    +string id
    +string label
    +string note
    +string source
  }
  class RuleTagRule {
    +string tag
    +number minCredits
    +number maxCredits
  }
  class DeriveRule {
    +string type
    +RuleMatch match
    +number min
    +number minCredits
  }
  class RuleDeriveEntry {
    +string checklistId
    +DeriveRule rule
  }
  class RuleAdvanced {
    +string[] priority
    +RuleSubCategory[] subCategories
    +RuleCap[] caps
    +RuleClassifyEntry[] classify
    +RuleMatch[] exclude
    +RuleTagRule[] tagRules
    +RuleRequirement[] requirements
    +RuleDeriveEntry[] derive
    +object termCredits
  }
  class RecordInput {
    +string id
    +string recordKey
    +string code
    +string name
    +number credits
    +string status
    +string term
    +number score
    +string grade
    +string type
    +string outcome
    +string[] tags
  }
  class EvaluateContext {
    +Scenario scenario
    +Record~string,AssignmentValue~ assignments
    +Record~string,ChecklistOverride~ checklistStates
    +PlanItemInput[] plan
  }
  class CheckResult {
    +string ruleName
    +Scenario scenario
    +number passingScore
    +CategoryCheckResult total
    +StatusBreakdown byStatus
    +CategoryCheckResult[] categories
    +CategoryCheckResult[] subCategories
    +ChecklistResult[] checklist
    +RequirementResult[] requirements
    +TagRuleResult[] tagRules
    +UnclassifiedEntry[] unclassified
    +TraceEntry[] trace
    +PlanItemContribution[] itemContribution
    +MissingItem[] missing
    +PlanDiff diff
    +string overall
    +boolean hasPlan
  }
  class Engine {
    +evaluate(rule, records, ctx) CheckResult
    +evaluateRule(rule, records, ctx) CheckResult
  }
  class Passing {
    +isPassed(record, passingScore) PassingState
    +isEarnedStatus(state) boolean
  }
  class PlanValidator {
    +validatePlan(input) PlanValidationResult
  }
  class RuleSchema {
    +validateRule(value) RuleValidation
    +advancedSettingCount(rule) number
  }
  class GpaCalculator {
    +computeGpa(records, scheme, passingScore) GpaReport
  }
  class RuleRepository {
    +toRuleDto(row) RuleDto
    +toRuleDetailDto(row) RuleDetailDto
    +ensurePersonalCopy(userId, sourceId) CopyResult
    +getSelectedRuleRow(userId) RuleRow
    +setSelectedRule(userId, ruleId) void
    +hashPayload(rule) string
  }
  class SessionService {
    +createSession(query, userId, userAgent) SessionToken
    +readSession(query, token) SessionRecord
    +revokeSession(query, token) boolean
    +hashToken(token) string
  }
  class OidcService {
    +createPkcePair() PkcePair
    +buildAuthorizationUrl(config, params) string
    +verifyIdToken(idToken, options) IdTokenClaims
  }
  RuleDefinition "1" *-- "*" RuleCategory
  RuleDefinition "1" *-- "*" RuleChecklistItem
  RuleDefinition "1" *-- "0..1" RuleAdvanced
  RuleAdvanced "1" *-- "*" RuleSubCategory
  RuleAdvanced "1" *-- "*" RuleCap
  RuleAdvanced "1" *-- "*" RuleClassifyEntry
  RuleAdvanced "1" *-- "*" RuleMatch
  RuleAdvanced "1" *-- "*" RuleRequirement
  RuleAdvanced "1" *-- "*" RuleTagRule
  RuleAdvanced "1" *-- "*" RuleDeriveEntry
  RuleDeriveEntry --> DeriveRule
  RuleClassifyEntry --> RuleMatch
  RuleSubCategory --> RuleCategory : parent
  Engine ..> RuleDefinition
  Engine ..> RecordInput
  Engine ..> EvaluateContext
  Engine ..> CheckResult
  Engine ..> Passing
  GpaCalculator ..> Passing
  RuleSchema ..> RuleDefinition
  PlanValidator ..> EvaluateContext
  RuleRepository ..> RuleDefinition
  RuleRepository ..> RuleDetailDto
  RuleRepository ..> SessionService : owner/session context
  OidcService ..> SessionService : creates session after login
```

### 6.1 類別職責

| 類別／模組 | 職責 |
| --- | --- |
| `RuleDefinition` 及其巢狀型別 | 規則唯一資料契約；前後端、AI、管理員編輯器共用 |
| `Engine.evaluate` | 分配信用（依狀態順序、去重、上限、overflowTo）、分類／子分類／requirement／tagRule／checklist 計算、產生 trace／itemContribution／diff |
| `Passing.isPassed` | 唯一及格判定；GPA、records API 狀態、引擎共用 |
| `PlanValidator.validatePlan` | 與畢業引擎分離的規劃檢查（每學期學分、開課學期、先修、衝堂） |
| `RuleSchema.validateRule` | 白名單驗證與正規化；錯誤欄位路徑 |
| `GpaCalculator.computeGpa` | 加權平均、績點平均、取得學分（同科目重修只計一次）、每學期趨勢 |
| `RuleRepository`（`server/rules/repository.ts`） | 規則存取、DTO、hash、個人副本交易、選用規則 |
| `SessionService`（`server/auth/session.ts`） | 建立／讀取／撤銷 session、token SHA-256 |
| `OidcService`（`server/auth/oidc.ts`） | PKCE、state/nonce cookie、Google id_token 驗證 |
| `ProgressPage`／`RuleEditorForm` 等 React 元件 | 資料呈現與互動；所有規則標籤由選定規則驅動 |

---

## <span id="ch7">7. 實作方案 (Implementation Languages and Platforms)</span>

- **平台**：Web 應用（桌面／行動瀏覽器），前後端同源部署；Docker 容器可部署於 Render 等雲端 PaaS。
- **前端技術與框架**：React 19、TypeScript 7、Vite 7、Tailwind CSS 4、Radix UI（dialog/popover/select/checkbox/toggle-group/tooltip 等）、wouter、Recharts、sonner、lucide-react、Testing Library、Vitest、jsdom。
- **後端技術與框架**：Node.js 22.12+（建議 24 LTS）、TypeScript、`node:http`、`pg`（連線池 10）、自製 HttpOnly cookie / OIDC PKCE / rate-limited 驗證碼同步服務；無 ORM，直接 SQL。
- **主要函式庫與服務**：PostgreSQL 16；SQL migration 檔與小型 migration runner（`scripts/db/migrate.mjs`）及開發 seed；Google OIDC（production 需要 client id/secret）；海大 AIS（選用，`server/ais/upstream` protocol）；課程目錄 ingestion（需外部 `AIS_PROTOCOL_DIR` 公開目錄 client）；`@vitest/coverage-v8` 覆蓋率、`scripts/verify-load.mjs` 負載測試、client boundary 檢查；GitHub Actions `web`（typecheck、build、npm test、verify:perf）、`docs`（spike、覆蓋對照、doc links、OpenAPI lint）、`api`（migrate + seed + test:db + test:migrations），以及 keepalive workflow（best effort）。
- **部署方式**：`Dockerfile` 多階段建置（build frontend → Node runtime），`compose.yaml`（app + PostgreSQL）本機同源部署；Render Web Service `unidays` + PostgreSQL `unidays-db`（Singapore）；`GET /healthz` 健康檢查；`npm run build` 產生 `dist/` 並執行 client boundary 檢查（瀏覽器資產不得含 AIS 密碼／protocol／cookie／fixture）；頭像存於 PostgreSQL `user_avatars`，重新部署仍保留。

---

## <span id="ch8">8. 設計議題 (Design Issue)</span>

### 議題 1：規則模型與版本管理

- **議題內容(Issue)**：畢業規則應使用完整樹狀節點＋發布版本鏈，或單一 JSON＋不可變發布？
- **背景(Context)**：Iteration 2 有 `rule_bundles/rule_versions/rule_clauses` 與系所管理員審批；維護成本高、與多校通用目標衝突。
- **考量方案(Alternatives)**：(A) 保留版本鏈與審批；(B) 單一 `RuleDefinition` JSON + 發布唯讀 + 副本修改；(C) 允許直接修改已發布規則。
- **決策與理由(Decision and Rationale)**：選 (B)。`evaluate()` 只需一份規則 JSON；可預測、易測試、AI 可產生；已發布規則唯讀避免歷史混亂。修改流程：建立副本 → 修改 → 發布新規則 → 手動刪除舊規則；無版本鏈。個人副本 `(owner_id, base_rule_id)` 唯一並保留 `base_rule_content_hash`。
- **後果(Consequences)**：失去版本 diff／稽核時間軸（已移除舊管理頁與 API）；規則內容變更需新 id；學生以個人副本隔離官方修改。

### 議題 2：及格線唯一來源

- **議題內容(Issue)**：`GradingScheme.passScore`、同步狀態、引擎、GPA 都可能各自判定及格，易不一致。
- **背景(Context)**：Iteration 2 以前計分規定、AIS 同步、引擎與 GPA 各自保存 passScore 或已烘焙的 status，同一筆成績在進度與 GPA 可能得到不同通過結果。
- **考量方案(Alternatives)**：(A) 各自保存 passScore／烘焙 status；(B) 規則 `passingScore` 為唯一來源，`isPassed(record, passingScore)` 共用。
- **決策與理由(Decision and Rationale)**：選 (B)。移除 `GradingScheme.passScore`、AIS 同步不寫入分類、移除 `AIS_GRADE_PASSING_SCORE`；`/api/me/gpa` 移除 `passScore` 參數（傳入回 400），改用目前選定規則（無規則用預設 60）。bands 只做分數→等第／績點對照。
- **後果(Consequences)**：修改個人規則 passingScore 後，records 狀態、進度與 GPA 會即時一致變化（DB 整合測試驗證）；舊 API／舊設定遷移需忽略舊 `passScore`（localStorage 遷移已處理）。

### 議題 3：通用匯入與 BYO-AI

- **議題內容(Issue)**：是否由伺服器整合 AI API 或維持手動上傳？如何處理不同學校格式？
- **背景(Context)**：學生可能來自不同學校與系所，成績單格式不一；若由伺服器串接 AI 需管理 API key、增加成本與個資外傳風險，而純 CSV 無法涵蓋貼上文字或成績單影像。
- **考量方案(Alternatives)**：(A) 伺服器串接 AI API key（成本、隱私、供應商鎖定）；(B) 僅 CSV 匯入；(C) BYO-AI 提示詞 + 貼回 JSON 驗證 + 通用 CSV／貼上。
- **決策與理由(Decision and Rationale)**：選 (C)。零 API 成本、不傳學生資料到第三方、任何 AI 皆可用；系統負責 schema 驗證、預覽、去重、缺學分補填與撤銷。AI 產生一律標示「AI 產生，未經官方驗證」。
- **後果(Consequences)**：使用者需自行複製提示詞；AI 輸出格式靠 schema 防呆；分類提示詞與目前規則動態綁定（含主分類／子分類／tags／完整 classify／待分類課程欄位）。目前 assignments 未持久化綁定規則版本，屬後續可加強項。

### 議題 4：課程主檔邊界與切分

- **議題內容(Issue)**：是否抓取全校完整課程目錄？畢業檢核是否依賴課程主檔？
- **背景(Context)**：全校歷年課程目錄龐大且校務主機查詢成本高；若畢業檢核依賴課程主檔，主檔缺漏或未同步將直接影響畢業判定正確性，也不利其他學校使用。但 2026/12 以 115-2 主檔（1953 門）分析發現：課號前 3 碼與開課單位 1:1（0 衝突）、首碼對應學制、`primaryArea`／`secondaryArea` 可精確判定通識、體育、語文與博雅四領域；靠課名與課號猜領域（原規則）才是 bug 來源。完整分析見 [課程主檔的課號與屬性分析](course-code-attribute-analysis.md)。
- **考量方案(Alternatives)**：(A) 全量全校爬蟲；(B) 只抓指定學期／系所（bounded catalog）且主檔不驅動畢業檢核；(B') bounded catalog ＋ 主檔欄位驅動「可穩定判定」的分類屬性（三層：課號前綴、主檔欄位、官方白名單，缺漏者待確認）；(C) 不建主檔、全靠規則以課名推測。
- **決策與理由(Decision and Rationale)**：2026/12/24 由 (B) 修訂為 **(B')**。`records`／`plan_items` 以課號 LEFT JOIN `courses` 帶入 `primaryArea`／`secondaryArea`／`requirementKind`／`department`，規則以 `attr` 比對（`secondaryArea:人文探索` → 博雅領域、`primaryArea:體育課程` → 體育等）；課號前 3 碼／首碼作為硬規則與主檔缺漏時的 fallback（`B57`／`M57` 系內、`B92`／`E48` 體育、`B9K` 語文、`B9M`／`E49` 通識中心）；18 門系必修、14 門核心、共同教育指定課號與已停開之歷史博雅課號用官方白名單。`requirementKind` 的 required／elective 不等於畢業必修清單（例：資工系專題主檔標 elective、檢核表列必修），不拿來判畢業必修。推不出者列待分類，不猜課名。公開目錄 ingestion 仍以 `--term` 與 `--dept`／`--all` 控制，需外部 `ntou-ais-protocol`。
- **後果(Consequences)**：課程主檔由「只用於搜尋與規劃」變成部分分類屬性來源；未匯入主檔時（本機 DB 初始為空）113 資工仍可透過課號前綴＋白名單得到相同結果，但依賴 `primaryArea`／`secondaryArea` 的其他規則會有較多待分類，部署時應先執行 `catalog:ingest --term --all`。主檔僅一學期（115-2）導致舊課號查無屬性，屬目前資料缺口（見第 9 章）。規劃驗證在無主檔時仍只檢查學期學分並標示其他檢查未執行（`available=false`）。

### 議題 5：個人分類指定的作用域

- **議題內容(Issue)**：`assignments` 應綁定規則或跨規則共用？
- **背景(Context)**：目前 schema 以 `(user_id, course_key)` 儲存，無 `rule_id`；官方切換規則後仍套用舊指定。
- **考量方案(Alternatives)**：(A) 綁定規則（每人每規則一份）；(B) 跨規則共用（目前實作）；(C) 切換規則時清除。
- **決策與理由(Decision and Rationale)**：現階段選 (B)，因學生通常長期使用同一畢業規則，且個人修正（如課名未標領域）具有跨規則通用性；套用分類時伺服器以目前規則驗證 categoryId。此設計在切換到另一系所規則時可能留下不適用指定，列為已知限制。
- **後果(Consequences)**：需要規則相關的 categoryId 衝突風險；未來可在 assignments 加 `rule_id` 或提供「重置分類指定」功能；AI 分類輸出亦未帶 ruleId/hash。

### 議題 6：部署與 CI 邊界

- **議題內容(Issue)**：是否在 CI 串接外部服務（Google/AIS/Render）？
- **背景(Context)**：CI 需在沒有 secrets、可重現的環境快速執行；正式環境依賴 Google OIDC、海大 AIS 與 Render，免費方案有閒置休眠與 CPU／記憶體限制，外部服務失敗不應被誤判為程式迴歸。
- **考量方案(Alternatives)**：(A) CI 使用 secrets 連外部服務；(B) CI 僅本機／Postgres service，外部整合以 fixtures 測試；(C) 無 CI。
- **決策與理由(Decision and Rationale)**：選 (B) 加 keepalive workflow。CI 無 secrets、快速可重現；AIS parser 用 fixtures 與 scripted transport；Postgres 用 service container。正式部署由 Docker 同源提供；Render 保活以 GitHub Actions 每 5 分鐘 `/healthz` 做 best effort（scheduled workflow 可能延遲或略過，服務閒置仍可能休眠，首次請求需 cold start）。
- **後果(Consequences)**：真實 Google/AIS 登入仍需人工 smoke test；CI 不能保證外部服務可用性，但可防迴歸。Render 免費方案規格低於 NFR-01 設計容量，100 並發實測 P95 3.17 秒（錯誤率 0%），本機同腳本 P95 0.73 秒通過；正式上線建議升級至 ≥1 vCPU 方案或水平擴展。

### 議題 7：測試自動化邊界與部署效能驗證

- **議題內容(Issue)**：測試要涵蓋到什麼程度、是否將負載測試納入 CI？部署平台免費方案不足時如何處理？
- **背景(Context)**：Iteration 3 新增多個互動頁面與 AI／匯入流程，既有測試未涵蓋主要互動；同時 Render 免費方案資源低於 NFR-01 設計容量，需區分應用層效能與部署環境限制，避免把環境問題誤判為程式缺陷。
- **考量方案(Alternatives)**：(A) 只做單元測試；(B) 分層自動測試（L0 純函式、L1 React 元件、L2 真實 Postgres API、遷移鏈）＋ CI 靜態檢查＋獨立負載腳本，外部服務以 fixture 與人工 smoke 補足；(C) 全部放進 CI 含負載與外部登入。
- **決策與理由(Decision and Rationale)**：選 (B)。CI 保持無 secrets、快速、可重現；新增 PlanPage／ImportDialog／ClassifyDialog／AdminPages 測試補齊主要互動流程，覆蓋率以 `@vitest/coverage-v8` 量測（Statements 65.27%、Lines 68.11%）；`verify:load` 對執行中服務量測 NFR-01 並輸出 JSON 證據，本機與 Render 各跑一次，避免把環境效能問題誤判為應用程式錯誤。
- **後果(Consequences)**：CI 不執行負載測試，需在部署前手動執行 `npm run verify:load`；Render 免費方案未達 1.5 秒 P95 目標，列為已知限制並在 STD 缺失報告追蹤（D-15）；未來可換較高規格方案或加入快取／請求合併。真實 Google OAuth 與 AIS 登入仍需人工驗收。

---

## <span id="ch9">9. 定位與限制 (Positioning and Limits)</span>

### 9.1 定位

UniDays 是**學生自主規劃與畢業檢核參考工具**，不是學校正式畢業審核。核心輸入是「修課紀錄 ＋ 規則 JSON ＋ 學生分類指定」；課程主檔（`courses`）除搜尋與規劃驗證外，提供可穩定判定的課程屬性（通識、通識領域、體育、語文、開課單位）供規則以 `attr` 比對。系統對不確定的項目一律顯示「待分類／待確認」，不以課名或課號猜測後當成定論。

### 9.2 A／B 路線比較：為什麼站在中間

| 路線 | 做法 | 優點 | 根本限制 |
| --- | --- | --- | --- |
| A. LLM 諮詢 | 學生把成績單與修業規定交給 LLM 來回確認 | 零維護、彈性高、可解釋 | 沒有可驗證性與一致性；同一份資料可能得到不同答案；不能當檢核依據、無法稽核 |
| B. 校內系統 | 學校以課程主檔欄位（系碼、學制、通識領域、核心選修、學程、抵免紀錄）直接以程式檢核 | 精確、可稽核、可自動化、可跨單位治理 | 需要校內資料權限與跨單位資料治理，學生端與外部專案拿不到 |
| 本專案（中介） | 三層分類：課號前綴硬規則 → 課程主檔欄位 → 官方白名單；缺漏者由學生以 `assignments` 指定 | 學生端可落地、規則透明且可追溯來源、可通用到不同系所 | 資料權威性不足；主檔未收錄或無對應欄位的屬性只能靠白名單或待確認 |

中間路線的風險是「用推估補資料」造成無止境的規則 bug（113 資工規則曾以課名後綴猜博雅領域、以課號前綴一概而論 B9 系列、以 AIS 科目類別當成畢業必修）。因此本版將推估移除，改為下列可驗證的三層來源：

| 層級 | 來源 | 113 資工規則對應 |
| --- | --- | --- |
| 1. 課號硬規則 | 首碼＝學制（`B` 日間學士、`E` 進修部、`M` 碩士、`T` 碩士在職、`D` 博士）；前 3 碼＝開課單位（115-2 主檔 112 前綴 ↔ 112 單位、0 衝突） | `B57`／`M57` 系內選修；`B92`／`E48` 體育；`B9M`／`E49` 通識中心；`B9K014`／`E4M014` 國文；`B9D019`／`E4N214` 大一英文；`B9D02` 進階英文；`B9K` 第二外語（額外共同教育）；`B93` 軍訓排除 |
| 2. 課程主檔欄位 | `records`／`plan_items` LEFT JOIN `courses` 取得 `primaryArea`／`secondaryArea`／`requirementKind`／`department`，規則以 `attr` 精確比對 | `secondaryArea:人文探索/社會脈動/科技創新/跨域永續` → 博雅四領域；`primaryArea:體育課程`；`attr:type:通識` 後備 |
| 3. 官方白名單 | 依官方文件維護的課號／課名清單 | 18 門系訂必修（`requirements` 與 `classify`）、14 門核心選修（手冊）、共同教育指定課號（`B9M01024` 人工智慧概論、`B9M01Z64` 海洋科學概論、`B9D03TVQ` 英文精進）、113–115 曾修且主檔已無之 4 門博雅課號 |
| 4. 待確認 | 前三層都查不到 | 進 `unclassified` 或無領域標籤的 `general`，由學生在進度頁「領域／標籤」Popover 指定（`assignments`），不猜課名 |

統計依據（115-2 主檔 1953 門）：課號前 3 碼與開課單位 1:1、0 衝突；首碼與學制 100% 一致；博雅四領域在 `secondaryArea` 涵蓋 95/101 門新制博雅，6 門舊制領域無法自動對應；課號字元位置與博雅領域無決定性關係；91 個前綴同時有 required 與 elective，課號無法分辨必修／選修。完整分析與逐項可推導性表見 [課程主檔的課號與屬性分析](course-code-attribute-analysis.md)。

**額外共同教育 8 學分的建模**：規則維持三個畢業分類（CE 28／REQ 50／ELE 57），不另設虛擬分類。博雅四領域 cap 超額時以 `overflowTo: ELE` 轉入選修；第二外語（`B9K`）直接分類到 ELE 並加 `extraCE` 標籤；ELE 以 `{ scope: 'tag', id: 'extraCE', maxCredits: 8, inCategory: 'ELE' }` 限制「額外共同教育計入選修」的總學分為 8（同一 `extraCE` 標籤在 CE 內計入博雅時不消耗此額度），超過者不計。早期版本曾以獨立的 `CEE` 轉接分類實作，會讓 UI 多出一張目標 0 的分類卡；已由 `inCategory` 標籤上限取代。

### 9.3 目前資料缺口

| 缺口 | 影響 | 目前處理 |
| --- | --- | --- |
| 課程主檔僅 115-2 一學期（1953 門） | 113～115-1 舊課號查無主檔屬性（如 `B5711M97` 微積分(上)、`B5702N57` 資料結構、`B5703660` 作業系統、`B5703N54` 資料庫系統、`B9M014LV`、`B9M015L3`、`B990159U/W`） | 113 資工規則以課號前綴與歷史白名單 fallback（實測 63 筆紀錄結果不變）；其他依賴 `secondaryArea` 的規則會退為 `general` 或待確認 |
| 通識領域舊制 6 門（博雅人文藝術 3、科技與社會 1、中外經典 1、人格培育與多元文化 1） | 無法自動對到現行四領域 | 不自動對應，列待確認／由系辦對照表補登 |
| `requirementKind` 的 required／elective 是 AIS 科目類別，非畢業必修清單 | 例：資工系專題(一)/(二) 主檔標 elective、113 檢核表列必修；舊課號無此欄位 | 畢業必修以官方 18 門白名單為準，不採用 `requirementKind` 判必修 |
| 主檔無核心選修、學程、系內外採計、共同教育 28 學分歸屬欄位 | 無法自動判定核心／學程／抵用 | 官方白名單表（目前僅 14 門核心；學程與電資學院白名單 R25、電子商務 R29 待系辦確認） |
| 無完整抵免／免修紀錄（只有 AIS「抵」與 0 學分英文畢業門檻） | 進階英文／大一英文抵免學分需 AIS 有學分紀錄才計入 | `outcome=exempt` 有學分者視為抵免學分計入；0 學分只作證據 |
| `assignments` 未綁定 `rule_id` | 切換系所規則可能殘留舊分類指定 | 已知限制，列後續加強 |
| 非學分畢業條件（操行、英文畢業門檻、游泳、體育四學期） | 無法由修課紀錄自動判定 | checklist 人工設定或 `derive` 推導，不宣稱正式審核 |

### 9.4 學校端需要哪些欄位（要走 B 路線）

| 欄位 | 用途 | 本專案目前來源 |
| --- | --- | --- |
| 開課系所／學制（系碼） | 系內外、學士／碩博／在職／進修區分 | 課號前 3 碼（已可穩定推出，無須學校提供） |
| 課程類別（必修／選修／通識／體育／教育學程） | 分類與必修檢核 | 主檔 `requirementKind`（部分不足，需以各系畢業必修表校正） |
| 通識子領域（四領域，含舊制對應） | 博雅 14、各領域上限 4、跨域永續至少 2 | 主檔 `secondaryArea`（新制 95/101 完整、舊制 6 門缺） |
| 學程歸屬（軟工、RFID、3D 多媒體、物聯網、海洋事務與資源管理、地理資訊應用、電子商務） | 系內／外系採計白名單 | 無，需向系辦索取現行白名單 |
| 核心選修標記 | 核心至少 12 學分 | 無，目前靠 113 手冊 14 門課名白名單 |
| 各入學年度畢業必修清單 | 18 門指定必修與替代認定 | 官方文件 → 規則白名單 |
| 抵免／免修紀錄（學分數、科目、是否給學分） | 共同教育與選修抵免、英語文抵免 2/4/6 學分 | AIS「抵」備註與英語文抵免辦法；僅有學分紀錄時計入 |
| 成績、操行、體育、游泳完成狀態 | 非學分畢業條件（學則第 39 條） | AIS 同步／人工設定 |

> 結論：在取得校內完整欄位前，本工具對缺口一律以白名單或「待確認」呈現，不把推估結果當成正式結論；若要成為校內精確檢核，必須由學校提供上表欄位（尤其是通識領域、核心選修、學程歸屬、畢業必修清單與抵免紀錄），才能把中介層的白名單與手動指定全部換成資料驅動。
