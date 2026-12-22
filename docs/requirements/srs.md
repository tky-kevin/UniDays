# UniDays 軟體需求文件（SRD）

- **專案名稱**：UniDays — 通用畢業檢核與修課規劃平台
- **文件版本**：2.1（Iteration 3 最終版）
- **撰寫日期**：2026/12/22
- **發展者**：tky-kevin、Fritzcoding、MickXie、OscarAFK-code、Yili-code（UniDays 團隊）
- **配套文件**：[使用者需求文件（URD）](urd.md)、[軟體設計文件（SDD）](../design/sdd.md)、[測試文件（TD）](../design/test-plan.md)

## 目錄

1. [接受準則 (Acceptance Criteria)](#section1)
2. [系統概述 (System Description)](#section2)
3. [操作概念 (Operational Concepts)](#section3)
4. [使用者故事地圖 (User Story Map)](#section4)
5. [使用者介面分析 (User Interface Analysis)](#section5)
6. [功能需求 (Functional Requirements)](#section6)
7. [非功能需求 (Non-functional Requirements)](#section7)
8. [資料與規則語意](#section8)
9. [驗收與追溯](#section9)

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1–0.9 | 初版、Iteration 1／2 需求擴充、規則描述模型與管理流程 | 2026/10–11/16 |
| 1.0–1.1 | Iteration 2 定稿、I2 重估、課程主檔與 what-if | 2026/11/17–11/18 |
| 2.0 | 對齊 Iteration 3 最終重構：通用 UniDays 定位、單一規則引擎與單一 JSON、個人副本與公開分享、規劃／比較、AI 匯入與分類、GPA passingScore 合併、移除版本鏈與系所管理員；補齊量化非功能需求、測試對應與專案管理改為 GitHub Projects | 2026/12/22 |
| 2.1 | 最終品質校對：補充 PlanPage／ImportDialog／ClassifyDialog／AdminPages 等 UI 測試、100 並發負載測試（本機與 Render 實測）與覆蓋率數據；更新 NFR-01／NFR-02／NFR-07 驗證狀態、修正 URD 對應與錯字、確認需求與 SDD／TD／實作一致 | 2026/12/22 |

---

## <span id="section1">1 接受準則 (Acceptance Criteria of this document)</span>

本文件符合課程要求之接受準則：

- **清楚且適當**：每項需求以「系統應／使用者可」描述，具唯一編號，避免含糊用語。
- **完整**：涵蓋登入、修課紀錄、規則、檢核進度、分類、規劃、匯入、AI、GPA、管理端、帳號與課程主檔，以及量化品質需求。
- **一致**：與 [URD](urd.md)、[SDD](../design/sdd.md)、[TD](../design/test-plan.md) 及目前程式碼一致；舊版 Iteration 2 的規則包／版本鏈／系所管理員流程已被取代。
- **可實作、可驗證**：每項功能需求均有優先級、實作狀態與測試對應（§9 與 TD）。

---

## <span id="section2">2 系統概述 (System Description)</span>

### 2.1 問題與目標

大學生的畢業條件分散在修業規定、檢核表、通識領域、體育與其他門檻；不同系所與入學年度規則不同。UniDays 讓學生在單一介面：

1. 匯入或手動建立修課紀錄；
2. 選擇或建立一份畢業規則（以 JSON 宣告分類、子分類、上限、指定課程、其他門檻）；
3. 看到三種視角（已完成／包含修課中／包含規劃中）的缺額；
4. 規劃未來學期並比較方案；
5. 管理員維護官方規則、學生可分享自己的規則。

### 2.2 系統邊界與外部關係

```mermaid
flowchart LR
  Student[學生] -->|HTTPS| Web[UniDays Web SPA]
  Admin[平台管理員／最高管理員] -->|HTTPS| Web
  Web -->|REST API / cookie session| API[Node.js API Server]
  API --> DB[(PostgreSQL)]
  API -->|OIDC Authorization Code + PKCE| Google[Google Identity]
  API -->|課表／成績同步 adapter| AIS[海大 AIS（選用）]
  UserAI[使用者自備 AI 助理] -.->|複製提示詞／貼回 JSON| Web
  Catalog[公開課程目錄／主檔 ingestion 腳本] --> DB
```

- **前端**：React + TypeScript + Vite SPA，與 API 同源部署。
- **後端**：Node.js `node:http` + `pg`，單一 API 服務提供 REST API 與靜態檔。
- **資料庫**：PostgreSQL（JSONB 儲存規則 payload；關聯資料表儲存紀錄、指定、規劃、同步狀態與課程主檔）。
- **身分驗證**：Google OpenID Connect（授權碼 + PKCE），後端簽章 cookie 工作階段；非 production 提供 Demo 身分切換。
- **AI**：採 BYO-AI（使用者自備助理），伺服器不儲存 AI API key；系統產生提示詞並驗證使用者貼回的 JSON。
- **部署**：Docker／Docker Compose 本機同源部署；正式展示環境已部署於 Render（Web Service + PostgreSQL 16，<https://unidays-4ves.onrender.com>），同源提供 React SPA 與 API；GitHub Actions CI 把關，keep-alive workflow 以 best effort 定期戳 `/healthz`（免費方案閒置仍可能休眠，首次請求需 cold start）。

### 2.3 預計實作方案

| 層 | 技術 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite、Tailwind CSS、Radix UI、wouter、Recharts、sonner、Testing Library |
| 後端 | Node.js 22+、TypeScript、`node:http`、`pg`、自製 router／envelope／auth session |
| 資料庫 | PostgreSQL 16；SQL migrations 0001–0040（共 38 個 migration 檔，最終 schema 由 0040 重整） |
| 測試 | Vitest（單元／元件／真實 DB 整合）、jsdom、Testing Library、`@vitest/coverage-v8`、`scripts/verify-load.mjs` 並發負載測試、migration 鏈檢查腳本 |
| CI/CD | GitHub Actions：`web`（typecheck、build、test、perf）、`docs`（spike、文件連結、規則覆蓋、OpenAPI lint）、`api`（Postgres service 的 DB 測試與 migrations）；Render 自動部署 Docker 服務 |
| 專案管理 | GitHub Projects（看板、Issue、PR、里程碑與任務 checklist；[看板](https://github.com/users/tky-kevin/projects/2)） |

---

## <span id="section3">3 操作概念 (Operational Concepts)</span>

### 3.1 情境一：學生首次查看畢業進度

1. 使用者以 Google 登入（或非 production 切換 Demo 身分）。
2. 進度頁載入目前選用的規則；若尚未選規則，顯示規則選擇卡（官方／公開學生規則清單）。
3. 選用官方或公開規則時，後端自動建立（或沿用）**個人副本**（`owner_id + base_rule_id` 唯一），複製 checklist 覆蓋狀態；官方規則保持唯讀。
4. 頁面顯示總學分四段進度條（已得／修課中／規劃中／尚缺；無規劃時隱藏規劃中）、各分類與子分類進度、指定課程門檻與缺少課程名稱、其他門檻 checklist、待分類課程提示。
5. 使用者可切換「已完成／包含修課中／包含規劃」三種視角；同一筆資料依規則 `passingScore` 即時判定是否通過。

### 3.2 情境二：匯入與修正修課紀錄

1. 在修課紀錄頁新增單筆（課名、學分必填；可填課號、學期、分數、等第、類別、狀態、outcome）或編輯／刪除既有紀錄。
2. 匯入檔案／貼上：支援 CSV、JSON、純文字或 `unidays.import/v1` JSON；可上傳 `.csv/.json/.txt`、自動偵測欄位、手動調整欄位對應。
3. 缺學分的項目在預覽中標示為 invalid，未補填不得提交；可逐筆勾選新增／更新項目後提交，建立匯入批次並可一鍵撤銷（還原新增與覆寫）。
4. AI 轉錄成績單：複製成績單提示詞給使用者自備 AI，貼回 JSON 後驗證、預覽、匯入。
5. 海大學生可選擇 AIS 同步（學號＋密碼＋驗證碼，密碼只在記憶體、不落庫）；也可完全手動使用，不受 AIS 影響。

### 3.3 情境三：分類課程與指定領域

1. 規則以 `assignments`（個人指定）優先於規則的 `classify` 與 `typeMap`，未命中者列為待分類。
2. 進度頁每筆課程列可從分類下拉改分類，或從「領域／標籤」Popover 勾選目前規則定義的子分類標籤（例如把「社會企業經營與行銷〈全球〉」標為「社會脈動」）。
3. 修課紀錄頁的「AI 分類課程」對話框依目前選定規則動態產生提示詞，包含主分類、子分類（父分類／上下限／tags）、typeMap、可用標籤字典、完整 classify 線索與待分類課程；貼回 `unidays.classify/v1` JSON 後驗證 categoryId 與課程 key，預覽後批次寫入 assignments。
4. 規則自動推導的標籤在 UI 顯示為鎖定；使用者自訂標籤與規則標籤合併後由引擎計算。

### 3.4 情境四：規劃未來學期與比較

1. 在規劃頁建立多份規劃（方案 A、方案 B…）。
2. 可手動輸入課程，或搜尋課程主檔並加入正式開課班別（帶入學期、課號、課名、學分、授課教師、時段快照）；規劃項目只存在 `plan_items`，不寫入 `records`。
3. 規劃項目走同一 `evaluate()` 引擎：同分類採計順序「已通過 > 修課中 > 規劃中」，重複科目不重複計入、超額項目 `itemContribution=0` 並說明原因。
4. 規劃驗證器檢查每學期學分上下限、開課學期、已知先修課號與衝堂；無課程主檔時仍檢查每學期學分並明確標示其他檢查未驗證。
5. 兩份規劃可並排比較總缺口與分類缺口。

### 3.5 情境五：維護與分享規則

1. 平台管理員在 `/admin` 查看規則清單（官方規則、學生規則），建立官方草稿、以共用表單編輯基本資料／分類／typeMap／checklist 與進階 JSON（摺疊，顯示項目數），執行規則測試案例，發布或建立副本。
2. **已發布規則不可修改**：編輯 API 回 409 `RULE_VERSION_IMMUTABLE`；修改流程為「建立副本 → 修改草稿 → 發布新規則 → 手動刪除舊規則」，沒有版本鏈或審批流程。
3. 學生可在規則編輯頁自建規則、修改自己的規則、設定公開分享；其他學生可搜尋並套用公開規則（套用時仍複製為個人副本）。
4. 平台管理員可刪除任何規則（含學生公開規則），但不可修改學生規則內容。
5. 最高管理員可搜尋帳號、調整 admin 角色；系統角色只有 student／admin／sysadmin。

### 3.6 情境六：成績分析

1. 成績頁呼叫 `GET /api/me/gpa`，以目前選定規則的 `passingScore`（未選規則用 60）判定通過與取得學分，與檢核引擎共用 `isPassed`。
2. 顯示整體／主修加權平均、平均績點、取得學分、每學期趨勢；計分規定（bands）只做分數→等第／績點對照，可選內建或自訂，不含及格線設定。

### 3.7 情境七：歷史使用者故事地圖

使用者故事地圖以 Miro 維護（[Miro 故事地圖](https://miro.com/app/board/uXjVEazHH8w=/)），工作任務與完成狀態以 GitHub Projects 追蹤（[GitHub Projects](https://github.com/users/tky-kevin/projects/2)）。repo 內 `wireframes/` 保留 Iteration 1／2 線稿與故事地圖資產作為歷史對照，最新畫面規格以 [SDD 第 4 節](../design/sdd.md) 與實際頁面為準。

---

## <span id="section4">4 使用者故事地圖 (User Story Map)</span>

### 4.1 主幹與切片

| 主幹活動 | 準備個人資料 | 掌握畢業進度 | 修正與分類課程 | 規劃未來學期 | 檢核與比較 | 維護規則 |
| --- | --- | --- | --- | --- | --- | --- |
| **I1 展示** | US-01 模擬資料 | US-02 基本學分檢核 | — | — | — | US-12 測試規則 |
| **I2 正式使用** | US-03 Google 登入、US-04 AIS 同步 | US-02 三視角進度、US-05 缺口 | US-06 個人修正、US-07 條件覆蓋 | US-08 課程搜尋、US-09 單學期規劃 | US-10 缺額收斂、US-11 先修風險 | US-12 規則編輯、US-13 管理發布 |
| **I3 最終（本版）** | 通用貼上匯入、頭像／偏好 | 四段進度條、子分類領域、checklist | AI 轉錄、AI 分類、領域標籤 | 多份規劃、兩方案比較、規劃驗證 | 同一引擎＋GPA 一致 | 個人副本、公開分享、管理端無版本鏈 |

### 4.2 MVP 使用者故事卡片（節選）

| 代號 | 故事 | 註記 | 測試方式 |
| --- | --- | --- | --- |
| US-02 | 作為學生，我希望看到總學分、分類與子分類缺口，以便知道還缺什麼。 | 三種視角；未分類不佔進度條；子分類顯示上下限（如跨域永續至少 2、其他領域無最低上限 4）。 | `ProgressPage.test.tsx`、`engine.test.ts`、`cse113Seed.test.ts` |
| US-03 | 作為學生，我希望以 Google 登入並保存自己的資料。 | OIDC + PKCE、HttpOnly session cookie；Demo 僅非 production。 | `oidc.test.ts`、`cookies.test.ts`、`session.db.test.ts`、`auth.db.test.ts` |
| US-06 | 作為學生，我希望新增／修改／刪除／匯入修課紀錄。 | 學分必填；缺學分匯入需補填；批次可撤銷。 | `RecordsPage.test.tsx`、`ImportDialog.test.tsx`、`aiPrompts.test.ts`、`unified.db.test.ts` |
| US-07 | 作為學生，我希望手動設定分類、標籤與 checklist，不確定者留待分類。 | 個人 `assignments` 優先；checklist override 可恢復自動。 | `ProgressPage.test.tsx`、`ClassifyDialog.test.tsx`、`engine.test.ts`、`unified.db.test.ts` |
| US-08 | 作為學生，我希望建立多份規劃並比較缺口。 | 規劃不寫回 records；重複／超額不重複計入。 | `PlanPage.test.tsx`、`unified.db.test.ts`、`planValidator.test.ts`、`engine.test.ts` |
| US-12 | 作為規則維護者，我希望表單化編輯規則、測試後發布。 | 進階設定預設收起；已發布規則唯讀、需副本修改。 | `RuleEditorForm.test.tsx`、`AdminPages.test.tsx`、`unified.db.test.ts` |
| US-13 | 作為平台管理員，我希望管理官方規則與使用者角色。 | 管理員可刪除任何規則但不能改學生規則；sysadmin 改角色。 | `AdminPages.test.tsx`、`unified.db.test.ts`、`AdminAccessGate.test.tsx` |
| US-14 | 作為學生／使用者，我希望用 AI 轉錄與分類，但結果可驗證。 | BYO-AI；標示「AI 產生，未經官方驗證」；貼回驗證預覽才套用。 | `aiPrompts.test.ts`、`ImportDialog.test.tsx`、`ClassifyDialog.test.tsx`、`ProgressPage.test.tsx` |

---

## <span id="section5">5 使用者介面分析 (User Interface Analysis)</span>

### 5.1 頁面與導覽

| 路由 | 頁面 | 對象 | 重點 |
| --- | --- | --- | --- |
| `/` | 畢業進度 | 學生 | 規則選擇卡、三視角切換、四段進度條、分類／子分類、目標學分 inline 編輯、課程列分類與領域標籤、指定課程缺少清單、checklist 覆蓋 |
| `/grades` | 成績分析 | 學生 | 目前及格分數與來源、GPA 摘要、學期趨勢、計分規定選擇與自訂對話框 |
| `/plan` | 課表規劃 | 學生 | 多份規劃、手動／課程主檔加入、規劃驗證、試算、貢獻明細、兩方案比較 |
| `/records` | 修課紀錄 | 學生 | 紀錄列表、搜尋／篩選／排序、新增編輯對話框、AIS 同步、匯入檔案（CSV／貼上／欄位對應）、AI 轉換成績單、AI 分類課程 |
| `/rules/new`、`/rules/:ruleId` | 個人規則編輯 | 學生／規則維護者 | 共用 `RuleEditorForm`：基本欄位、分類、typeMap、checklist、進階設定摺疊、中文規則預覽、AI 產生規則、儲存／分享／套用／還原 |
| `/admin` | 規則管理 | 平台管理員 | 官方與學生規則列表、建立草稿、編輯、副本、發布、刪除、測試案例 |
| `/admin/rules` | 管理端規則編輯 | 平台管理員 | 與學生共用表單、發布／測試、無法修改已發布規則 |
| `/admin/users` | 帳號管理 | 最高管理員 | 搜尋帳號、調整 admin 角色 |

### 5.2 主要畫面結構

- **固定殼層**：桌面頂部導覽（logo、四個主分頁、全域搜尋、帳號選單）；手機底部浮動分頁；管理端側欄／分頁；`Ctrl/⌘+K` 全域搜尋；跳至主要內容連結。
- **進度頁**：由上而下為規則名稱與來源（官方／個人副本）、總學分與四段進度條、待分類提示、其他門檻 checklist、分類列表（目標可編輯、子分類上下限與超額、課程列）、指定課程門檻（含「缺少：…」）。
- **規劃頁**：左／上規劃選擇與名稱、規劃驗證結果、項目列表、手動新增表單、課程主檔搜尋、試算摘要與缺口、項目貢獻明細、並排比較卡。
- **修課紀錄頁**：摘要（總筆數、目前及格分數與來源）、搜尋、狀態篩選、排序表、列操作（編輯／刪除）；對話框表單與提示。
- **成績頁**：及格分數卡（連到規則修改）、四張摘要卡、每學期趨勢表、計分規定卡與編輯對話框。
- **設計系統**：語意 CSS tokens（`src/design-system/tokens.css`、`src/index.css`）；字體 Geist／Space Grotesk；深／淺色主題；焦點環、鍵盤操作、`aria-live` 通知與行動版無橫向溢位（390×844 驗證）。

### 5.3 畫面狀態

每個頁面都處理四態：**載入中**（skeleton／status）、**空資料**（原因＋下一步）、**錯誤**（訊息、requestId 概念、重試）、**無權限／未登入**（登入引導或返回）。非同步操作顯示忙碌狀態、成功／失敗 toast，失敗保留輸入。

---

## <span id="section6">6 功能需求 (Functional Requirements)</span>

> 優先級：M＝MVP 必要；S＝加分／擴充。狀態：已實作並有自動測試驗證者標「已驗證」。

| 編號 | 需求 | 優先級 | 狀態 | 驗收條件／測試 |
| --- | --- | --- | --- | --- |
| FR-01 | 系統應以 Google OIDC（授權碼 + PKCE + state/nonce）登入，使用後端工作階段 cookie；提供登出撤銷與 `/auth/session`。非 production 提供 Demo 身分。 | M | 已驗證 | `oidc.test.ts`、`cookies.test.ts`、`session.db.test.ts`、`auth.db.test.ts`、`demo.test.ts` |
| FR-02 | 系統應提供海大 AIS 成績／課表同步（學號、密碼、驗證碼），密碼僅存記憶體、不落庫日誌前端；未設定 AIS 時其他功能正常。 | M | 已驗證（adapter fixtures；真人 OIDC/AIS 登入需人工驗收） | `server/ais/*.test.ts`、`SyncDialog.test.tsx`、`importers.ts` |
| FR-03 | 系統應允許學生新增、修改、刪除自己的修課紀錄（課名與學分必填；狀態、分數、學期、課號、type、outcome 等）；數字成績依規則 `passingScore` 即時判定。 | M | 已驗證 | `RecordsPage.test.tsx`、`unified.db.test.ts`、`passing` 相關測試 |
| FR-04 | 系統應以 `evaluate(rule, records, ctx)` 單一引擎檢核：分類優先序（exclude → assignment → classify → typeMap → 待分類）、同科目取最佳、重修去重、分類與 tag 上限／overflowTo、子分類、requirements、tagRules、checklist derive/override、總學分與整體結果。 | M | 已驗證 | `engine.test.ts`、`cse113Seed.test.ts`、`genericRule.test.ts`、`unified.db.test.ts` |
| FR-05 | 系統應支援三種進度視角（completed／inProgress／planned）與四段進度條；待分類不佔學分；規劃項目走同一引擎且不寫入 `records`。 | M | 已驗證 | `engine.test.ts`、`ProgressPage.test.tsx`、`unified.db.test.ts` |
| FR-06 | 系統應提供規則個人副本：選用官方／公開規則時自動建立／沿用（`owner_id + base_rule_id` 唯一），複製 checklist 狀態；可還原來源內容。 | M | 已驗證 | `unified.db.test.ts`、`rules` route |
| FR-07 | 系統應允許個人分類指定（`assignments`）、子分類 tags、checklist override／恢復自動；規則可設定子分類 min/max/tags/courses。 | M | 已驗證 | `ProgressPage.test.tsx`、`engine.test.ts`、`unified.db.test.ts` |
| FR-08 | 系統應顯示子分類缺口與上下限、指定課程缺少清單；總體完成需總學分、分類、子分類、requirements、tagRules、checklist 全部達標。 | M | 已驗證 | `ProgressPage.test.tsx`、`engine.test.ts`、`cse113Seed.test.ts` |
| FR-09 | 系統應允許自建規則、修改自己規則、公開分享；已發布規則不可修改；管理員可刪除任何規則但不可修改學生規則。 | M | 已驗證 | `unified.db.test.ts`、`RuleEditorForm.test.tsx`、`AdminPages.test.tsx` |
| FR-10 | 系統應提供多份修課規劃（`plans`/`plan_items`，最多 100 項），名稱／學分／課號複製進項目，不寫入 records；規劃項目以 `itemContribution` 說明採計、重複、超額、待分類。 | M | 已驗證 | `unified.db.test.ts`、`PlanPage.test.tsx`、`engine.test.ts` |
| FR-11 | 系統應提供規劃驗證器（每學期學分上下限、開課學期、已建先修課號、衝堂時段）與兩規劃並排比較；沒有主檔時仍檢查每學期學分並標示範圍。 | M | 已驗證 | `planValidator.test.ts`、`PlanPage.test.tsx`、`unified.db.test.ts` |
| FR-12 | 系統應提供通用匯入：CSV／JSON／純文字、欄位對映、預覽（add/update/duplicate/invalid）、缺學分拒絕提交、批次提交與整批撤銷（undo）。 | M | 已驗證 | `ImportDialog.test.tsx`、`aiPrompts.test.ts`、`csv-payload.test.ts`、`schema.test.ts`、`unified.db.test.ts` |
| FR-13 | 系統應提供三份 AI 提示詞（規則、成績單、分類）與 BYO-AI 流程，標示「AI 產生，未經官方驗證」；AI 分類提示詞動態含目前規則完整主分類、typeMap、子分類、可用標籤、排除與完整 classify；輸出 `unidays.classify/v1` 驗證 categoryId/課程 key 後預覽套用。 | M | 已驗證 | `aiPrompts.test.ts`、`ImportDialog.test.tsx`、`ClassifyDialog.test.tsx`、`ProgressPage.test.tsx` |
| FR-14 | 系統應提供 GPA：整體／主修加權平均、平均績點、取得學分、每學期趨勢；與引擎共用 `isPassed` 與 `passingScore`；`GradingScheme` 只含 bands/points 不含及格線；自訂計分規定可存偏好。 | M | 已驗證 | `gpa.test.ts`、`gradingSchemes.test.ts`、`GradesPage.test.tsx`、`unified.db.test.ts` |
| FR-15 | 系統應提供平台管理端：規則列表、建立草稿、編輯草稿、建立副本、發布、刪除、解析與執行規則測試案例；發布後修改回 409；管理員不能修改學生規則；規則 JSON 驗證失敗回 400 `RULE_VALIDATION_FAILED` 與欄位明細。 | M | 已驗證 | `unified.db.test.ts`、`testCases.test.ts`、`AdminPages.test.tsx` |
| FR-16 | 系統應提供最高管理員帳號管理：搜尋使用者、調整 admin 角色；所有管理 API 依角色與同源檢查授權。 | M | 已驗證 | `AdminAccessGate.test.tsx`、`AdminPages.test.tsx`、`account.test.ts`、`unified.db.test.ts` |
| FR-17 | 規則格式與引擎應與系所無關：分類 ID、標籤、子分類、檢查清單可任意命名；同一引擎可載入 113 資工與 115 商船與虛構系所規則。 | M | 已驗證 | `genericRule.test.ts`、`cse113Seed.test.ts`、`engine.test.ts` |
| FR-18 | 系統應提供課程主檔查詢（分頁、搜尋、系所／學期／選別／領域篩選、LIKE 跳脫）與公開目錄 ingestion；主檔缺失顯示空／不宣稱完整。 | S | 已驗證（API 測試；完整目錄依 bounded ingestion） | `catalog.test.ts`、`catalog:ingest`／`catalog:details` |
| FR-19 | 系統應提供帳戶設定（系所、入學年度、學制、顯示名稱、頭像上傳／裁切／刪除）、偏好（主題、計分規定）、全域搜尋與深淺色主題。 | M | 已驗證 | `account.test.ts`、`preferences.test.ts`、`AccountSettingsDialog.test.tsx`、`GlobalSearch.test.tsx`、`avatar/cropImage.test.ts` |
| FR-20 | 系統應提供規則測試案例（最多 50 個）：解析 records/assignments/checklist/plan 與期望 overall、總學分、缺口、分類狀態、缺口種類並回傳差異。 | M | 已驗證 | `testCases.test.ts`、管理端 API |
| FR-21 | 系統應提供健康檢查 `/healthz`（DB 可用回 200）與規格化錯誤 envelope；未知路由 404、DB 失敗 503、未預期錯誤 500 且不洩漏內部細節。 | M | 已驗證 | `app.test.ts`、`http/request.test.ts` |
| FR-22 | 系統應支援非學分 checklist 自動推導（exists／semesterCount／count／tagCredits／credits）與手動覆蓋衝突提示。 | M | 已驗證 | `engine.test.ts`、`unified.db.test.ts` |

### 6.1 功能需求補充：規則資料欄位

規則 JSON 基本欄位為 `name`、`school`、`totalCredits`、`passingScore`、`typeMap`、`categories[]`、`checklist[]`；`advanced` 可含 `priority`、`subCategories[]`、`caps[]`、`classify[]`、`exclude[]`、`tagRules[]`、`requirements[]`、`derive[]`、`termCredits`。比對白名單為 `code/codePrefix/name/namePrefix/nameContains/attr`，不支援 regex 或程式碼。完整語意見 [unified-rule-engine.md](../design/unified-rule-engine.md) 與 SDD §5。

---

## <span id="section7">7 非功能需求 (Non-functional Requirements)</span>

| 編號 | 類別 | 需求（量化） | 驗證方式與目前狀態 |
| --- | --- | --- | --- |
| NFR-01 | 效能－最大同時使用人數 | 設計容量：**同時在線 100 人**；在 100 個並發 API 請求下錯誤率 <1%，P95 回應 <1.5 秒（設計部署規格：至少 1 vCPU／1 GB RAM／PostgreSQL 連線池 10）。 | 本機（Node + PostgreSQL）`npm run verify:load` 100 並發×500 請求：錯誤率 0%、P95 **731.33 ms**（通過）。Render 免費方案（遠低於設計規格）同一測試：錯誤率 0%、P95 **3166.18 ms**（未達 1.5 秒），列為已知限制，見 TD §5.3／§5.4 與 `load-test-*.json`。 |
| NFR-02 | 效能－預期回應時間 | 一般 API（列表／CRUD）於正常網路由伺服器到回應 P95 **<500 ms**；`GET /api/me/progress` 對 ≤200 筆紀錄 P95 **<1.5 秒**（純引擎計算 <100 ms）；首頁首次可互動 <3 秒（本機／雲端正常網路）。 | 純引擎 200 筆×300 次 P95 遠低於 100 ms（`verify:perf`）；本機 100 並發混合 API P95 731 ms；部署端 100 並發 P95 3166 ms（免費方案 CPU 限制），單一請求健康檢查約 0.8 秒；詳見 TD §5.1／§5.3。 |
| NFR-03 | 正確性 | 同一份 rules/records/assignments/checklist 輸入，`evaluate` 為純函式且結果確定；GPA 與引擎通過與取得學分一致（差額 0）。 | `engine`／`gpa`／DB 整合測試通過；見 TD。 |
| NFR-04 | 安全性 | 密碼與 AIS 帳密不落庫、不進日誌、不回前端；session cookie HttpOnly、SameSite、簽章、DB 僅存 token hash；寫入 API 同源檢查（CSRF 防護）；角色授權僅 admins/sysadmin；輸入有長度與 schema 驗證。 | 單元／DB 測試（cookies、request、auth、account、unified）；client boundary 檢查通過。 |
| NFR-05 | 隱私與資料保護 | 規則與紀錄依 `user_id` 隔離；一般使用者只能存取自己的紀錄、規劃、偏好與 checklists；公開規則可讀不可改；頭像只接受 PNG/JPEG/WebP ≤256 KB（裁切 256×256）；AI 流程不傳資料給伺服器端 AI。 | DB 整合與元件測試；AIS/AI 無伺服器端密鑰。 |
| NFR-06 | 可用性與相容性 | 支援最新版 Chrome／Edge／Safari／Firefox 桌面，以及 390×844 行動視窗；主要頁面無橫向捲動，鍵盤與觸控可操作；主題支援 light/dark。 | `mobile` 截圖、`typography`／focus 測試；跨瀏覽器人工驗收未全數完成。 |
| NFR-07 | 可維護性 | TypeScript strict 型別檢查、共用 schema（前後端與 AI 驗證同一份）、CI 必過：build、單元／元件測試、DB 整合測試、OpenAPI lint、文件連結檢查；規則與引擎不含系所硬編碼。 | `npm run build`、`npm test`（48 檔 244 測試）、`npm run test:db`（3 檔 16 測試）、`npm run test:coverage`（Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%）、`check:docs`、OpenAPI lint 全數通過。 |
| NFR-08 | 可靠性與資料完整性 | DB 交易／約束（FK、唯一鍵、CHECK）；已發布規則唯讀；個人副本 `(owner_id, base_rule_id)` 唯一；匯入批次可撤銷；DB 失敗回 503 且 `/healthz` 顯示 db 狀態。 | migration 檢查、`unified.db.test.ts`、`app.test.ts` |
| NFR-09 | 可追溯性與文件 | 需求→設計→測試有追溯矩陣；規則來源以 data/rules coverage 與 sources manifest 保存；文件版本紀錄完整。 | 本文件、SDD、TD 與 `check-doc-links` |

---

## <span id="section8">8 資料與規則語意（與設計共用摘要）</span>

- **單一規則 JSON**：規則 payload 存於 `rules.payload`；官方規則 `owner_id IS NULL`；學生規則 `owner_id = user_id`。發布後唯讀，可建立副本。
- **修課紀錄**：`records`（`user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source, synced_at`）；`records` 儲存原始狀態與分數，通過狀態由規則 `passingScore` 即時判定。
- **分類指定**：`assignments`（`user_id, course_key, category_id, tags`）；`course_key` 為正規化課號或課名。
- **Checklist 狀態**：`checklist_states`（`user_id, rule_id, item_id, state`）；規則選用指向個人副本。
- **規劃**：`plans`（`owner_id, rule_id, name`）與 `plan_items`（課程快照，不寫回 records）。
- **課程主檔**：`courses`／`course_offerings`／`course_prerequisites`／`course_catalog_sync_state` 只用於搜尋與規劃驗證。
- **舊資料移除**：`department_admins`、`rule_bundles`、`rule_versions`、`review_records`、`student_records` 等已由 migration 0040 移除。

---

## <span id="section9">9 驗收與追溯</span>

### 9.1 高階驗收條件

- [x] 學生可登入、建立／匯入紀錄、選用規則或建立個人規則、查看三視角進度、改分類／標籤、設定 checklist。
- [x] 規劃可建立多份、加入課程、試算缺口、看每筆貢獻、並排比較與規劃驗證。
- [x] 匯入支援 CSV／貼上／AI 轉貼，缺學分補填後可匯入與撤銷；AI 分類提示詞含完整規則資訊並驗證套用。
- [x] 管理端可草稿→發布→唯讀；可建立副本；可測試案例；可刪除規則；最高管理員可管角色。
- [x] 自動測試（單元／元件／DB／遷移）、型別檢查、build、文件連結與 OpenAPI lint 全數通過；本機 100 並發負載測試通過，部署免費方案量測結果與限制已如實記錄於 TD。

### 9.2 需求對應測試

| FR | 主要測試檔案 |
| --- | --- |
| FR-01 | `server/auth/oidc.test.ts`、`server/auth/cookies.test.ts`、`server/auth/session.db.test.ts`、`server/routes/auth.db.test.ts`、`server/routes/demo.test.ts` |
| FR-02 | `server/ais/*.test.ts`、`src/components/SyncDialog.test.tsx` |
| FR-03 | `src/pages/RecordsPage.test.tsx`、`server/routes/unified.db.test.ts` |
| FR-04 | `src/rules/engine.test.ts`、`src/rules/cse113Seed.test.ts`、`src/rules/genericRule.test.ts`、`src/rules/testCases.test.ts` |
| FR-05、FR-06、FR-07、FR-08 | `src/pages/ProgressPage.test.tsx`、`src/rules/engine.test.ts`、`server/routes/unified.db.test.ts` |
| FR-09、FR-15、FR-16 | `server/routes/unified.db.test.ts`、`src/components/RuleEditorForm.test.tsx`、`src/components/AdminAccessGate.test.tsx`、`src/pages/AdminPages.test.tsx` |
| FR-10、FR-11 | `src/rules/planValidator.test.ts`、`src/pages/PlanPage.test.tsx`、`server/routes/unified.db.test.ts`、`src/rules/engine.test.ts` |
| FR-12、FR-13、FR-20 | `src/components/ImportDialog.test.tsx`、`src/components/ClassifyDialog.test.tsx`、`src/import/aiPrompts.test.ts`、`src/import/csv-payload.test.ts`、`src/import/schema.test.ts`、`src/rules/testCases.test.ts` |
| FR-14 | `src/grades/gpa.test.ts`、`src/grades/gradingSchemes.test.ts`、`src/pages/GradesPage.test.tsx`、`server/routes/unified.db.test.ts` |
| FR-17 | `src/rules/genericRule.test.ts`、`src/rules/cse113Seed.test.ts` |
| FR-18 | `server/routes/catalog.test.ts`；主檔 ingestion 見 TD §5 |
| FR-19 | `server/routes/account.test.ts`、`server/routes/preferences.test.ts`、`src/components/AccountSettingsDialog.test.tsx`、`src/components/GlobalSearch.test.tsx` |
| FR-21 | `server/app.test.ts`、`server/http/request.test.ts` |
| NFR-01～NFR-09 | 見 [TD](../design/test-plan.md) §5–§6 與 [Iteration 3 證據](validation/iteration-3-evidence.md) |

> 詳細測試方法、實際結果、缺陷紀錄與 NFR 量測見 [測試文件（TD）](../design/test-plan.md)。與本文件衝突時，以最新版 SRD 需求為準，並同步修訂 SDD 與 TD。
