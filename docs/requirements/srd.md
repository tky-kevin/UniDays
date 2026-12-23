---
title: 軟體需求文件(SRD)
---

# UniDays 軟體需求文件（SRD）

## 專案資訊

- **專案名稱**：UniDays — 通用畢業檢核與修課規劃平台
- **文件版本**：2.2（Iteration 3 最終版）
- **撰寫日期**：2026/12/23
- **發展者**：tky-kevin、Fritzcoding、MickXie、OscarAFK-code、Yili-code（UniDays 團隊）
- **配套文件**：[軟體設計文件（SDD）](../design/sdd.md)、[測試文件（STD）](../design/test-plan.md)、[Iteration 3 範圍](iteration-3-scope.md)、[Iteration 3 驗收標準](iteration-3-acceptance.md)
- **文件定位**：本文件已合併原使用者需求文件（URD），為唯一需求基準；使用者角色、US 需求、品質期待、使用情境與 FR／NFR／追溯皆在本文件維護。

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1–0.9 | 初版、Iteration 1／2 需求擴充、規則描述模型與管理流程 | 2026/10–11/16 |
| 1.0–1.1 | Iteration 2 定稿、I2 重估、課程主檔與 what-if | 2026/11/17–11/18 |
| 2.0 | 對齊 Iteration 3 最終重構：通用 UniDays 定位、單一規則引擎與單一 JSON、個人副本與公開分享、規劃／比較、AI 匯入與分類、GPA passingScore 合併、移除版本鏈與系所管理員；補齊量化非功能需求、測試對應與專案管理改為 GitHub Projects | 2026/12/22 |
| 2.1 | 最終品質校對：補充 PlanPage／ImportDialog／ClassifyDialog／AdminPages 等 UI 測試、100 並發負載測試（本機與 Render 實測）與覆蓋率數據；更新 NFR-01／NFR-02／NFR-07 驗證狀態、修正 URD 對應與錯字、確認需求與 SDD／TD／實作一致 | 2026/12/22 |
| 2.2 | 格式對齊範例：補 YAML front matter、`專案資訊` 與版次順序；整併 US 編號（US-02～US-19）；補完整 MVP 使用者故事卡；補使用者角色、品質期待與使用情境；補行動版畫面；新增 US→FR 對照表與 US-Q→NFR 對照；合併原 URD 為單一 SRD 並將檔案更名為 `srd.md`；統一測試文件名稱為 STD；Miro 使用者故事地圖依角色（學生／平台管理員／系統管理員）拆分並嵌入 §4.1 | 2026/12/23 |

## 目錄

1. [接受準則 (Acceptance Criteria)](#section1)
2. [系統概述 (System Description)](#section2)
3. [操作概念 (Operational Concepts)](#section3)
4. [使用者故事地圖 (User Story Map)](#section4)
5. [使用者介面分析 (User Interface Analysis)](#section5)
6. [功能需求 (Functional Requirements)](#section6)
7. [非功能需求 (Non-functional Requirements)](#section7)
8. [資料與規則語意](#section8)（延伸章節）
9. [驗收與追溯](#section9)（延伸章節）

---

## <span id="section1">1 接受準則 (Acceptance Criteria of this document)</span>

本文件符合課程要求之接受準則：

- **Clearly and properly stated（需求需清楚且適當的陳述）**：每項需求以「系統應／使用者可」描述，具唯一編號，避免含糊用語。
- **Complete（需求需完整）**：涵蓋登入、修課紀錄、規則、檢核進度、分類、規劃、匯入、AI、GPA、管理端、帳號與課程主檔，以及量化品質需求；US-02～US-19 均可追溯至 FR。
- **Consistent with each other（需求之間需維持一致性）**：與 SDD、STD 及目前程式碼一致；舊版 Iteration 2 的規則包／版本鏈／系所管理員流程已被取代。
- **Uniquely identified（每項需求有明確之識別）**：使用需求 `US-02～US-19`、品質期待 `US-Q1～US-Q5`、功能需求 `FR-01～FR-22`、非功能需求 `NFR-01～NFR-09` 均具唯一編號。
- **Appropriate to implement（需求需可被實作）**：每項功能需求均有優先級、實作狀態與測試對應（§9 與 STD）。
- **Verifiable（需求需可被驗證）**：每項需求均可對應至 STD 的測試案例或量化非功能量測。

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
  Admin[平台管理員／系統管理員] -->|HTTPS| Web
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

### 2.4 產品定位、使用者角色與範圍

UniDays 是一個可供**任意學校、系所與入學年度**使用的畢業檢核與修課規劃平台。學生上傳或匯入自己的修課紀錄、選用一份畢業規則後，即可看到已取得學分、仍缺少的分類／指定課程／其他門檻，並用規劃頁模擬未來學期。平台管理員可維護官方規則；學生可建立、修改、公開分享自己的規則。

系統的檢核結果**只依賴「修課紀錄 ＋ 規則 ＋ 學生個人分類指定」**；課程主檔只用於課程搜尋與規劃驗證（先修、開課學期、衝堂）。結果供自主規劃參考，不是學校正式畢業審核。

- **Iteration 1（已完成）**：前端 Demo 與基本檢核概念驗證。
- **Iteration 2（已完成）**：真實 AIS 同步、113 資工規則、課程主檔、個人劃記與修正、管理端發布流程。
- **Iteration 3（最終交付）**：重整為單一規則引擎與通用規則格式；支援任意系所規則、個人副本、公開分享、多份規劃與比較、通用匯入（CSV／貼上／AI 轉錄）與 AI 分類、GPA 及格線合併、行動版與品質改善。

| 角色 | 說明 | 主要目標 |
| --- | --- | --- |
| 學生 | 一般使用者（Google 登入或非 production 的 Demo 身分） | 掌握畢業進度、管理修課紀錄、分類課程、安排與比較修課規劃、維護個人規則 |
| 平台管理員（admin） | 可管理官方規則與學生規則的帳號 | 建立官方規則草稿、發布、建立副本、刪除規則、測試規則案例 |
| 系統管理員（sysadmin） | 具平台管理員權限，另可管理使用者角色 | 指派／取消 admin、維護平台官方規則 |
| 規則維護者 | 平台管理員或建立個人規則的學生 | 依官方文件建立可驗證的規則 JSON、測試後發布或分享 |

本專案已移除「系所管理員」角色與系所審批流程：規則不再分系所管理員審批，改由平台管理員維護官方規則；學生可自建與分享規則；管理員可刪除任何規則，但不可修改學生規則內容。

**範圍界外**：

- 不代辦正式選課、不保證開課或衝堂結果、不出具校方畢業資格認證。
- 不支援自訂系所審批流程、規則版本鏈、系所管理員。
- 伺服器端不代管 AI API key；AI 只用複製提示詞與貼回結果的 BYO-AI 模式。
- 課程主檔為 bounded catalog（目前只匯入指定學期與系所），非全校歷年完整目錄。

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
5. 系統管理員可搜尋帳號、調整 admin 角色；系統角色只有 student／admin／sysadmin。

### 3.6 情境六：成績分析

1. 成績頁呼叫 `GET /api/me/gpa`，以目前選定規則的 `passingScore`（未選規則用 60）判定通過與取得學分，與檢核引擎共用 `isPassed`。
2. 顯示整體／主修加權平均、平均績點、取得學分、每學期趨勢；計分規定（bands）只做分數→等第／績點對照，可選內建或自訂，不含及格線設定。

### 3.7 情境七：歷史使用者故事地圖

使用者故事地圖以 Miro 維護（[Miro 故事地圖](https://miro.com/app/board/uXjVEazHH8w=/)），工作任務與完成狀態以 GitHub Projects 追蹤（[GitHub Projects](https://github.com/users/tky-kevin/projects/2)）。repo 內 `wireframes/` 保留 Iteration 1／2 線稿與故事地圖資產作為歷史對照，最新畫面規格以 [SDD 第 4 節](../design/sdd.md) 與實際頁面為準。

### 3.8 重要使用情境總覽

1. **首次使用**：登入 → 選擇畢業規則（自動建立個人副本）→ 從 AIS 同步、CSV／貼上匯入或手動新增紀錄 → 在進度頁查看三種視角與缺額。
2. **分類不確定**：在進度頁課程列開啟「領域／標籤」Popover，手動勾選子分類標籤（如社會脈動）；或在修課紀錄頁使用「AI 分類課程」複製含完整規則的提示詞，貼回 JSON 驗證後匯入。
3. **規劃未來學期**：在規劃頁建立方案 A／B，手動輸入或從課程主檔加入課程 → 試算缺口與每筆貢獻 → 驗證每學期學分／先修／衝堂 → 比較兩方案。
4. **維護規則**：平台管理員在 `/admin` 建立官方草稿 → 用表單或進階 JSON 編輯 → 測試案例 → 發布；修改已發布規則時建立副本 → 修改 → 發布新規則 → 刪除舊規則。
5. **學生分享規則**：學生在規則編輯頁建立／修改個人規則，設為公開後其他學生可搜尋並套用（系統複製為對方個人副本）。

---

## <span id="section4">4 使用者故事地圖 (User Story Map)</span>

### 4.1 Miro 使用者故事地圖（依使用者角色）

> Miro 看板：[UniDays 使用者故事地圖](https://miro.com/app/board/uXjVEazHH8w=/)｜最後更新：2026/12/23（SRD v2.2）。地圖依角色拆分為 **學生**、**平台管理員（admin）**、**系統管理員（sysadmin）** 三張；「規則維護者」為學生（US-12 個人規則）與平台管理員（US-13 官方規則）共同身分，不另開獨立地圖。US-18 為全角色共用；US-19 為平台管理員／系統管理員共用。歷史 US-01、US-09、US-10 保留於學生地圖頁尾追溯，不列入現行 US。

#### 4.1.1 學生

![學生使用者故事地圖（Miro，2026/12/23）](validation/story-maps/student.png)

- **涵蓋 US**：US-02、US-03、US-04、US-05、US-06、US-07、US-08、US-11、US-12、US-14、US-15、US-16、US-17、US-18。
- **活動主幹**：登入與資料、修課紀錄、畢業進度、分類與門檻、規劃與比較、成績與設定、個人規則與 AI。

#### 4.1.2 平台管理員（admin）

![平台管理員（admin）使用者故事地圖（Miro，2026/12/23）](validation/story-maps/admin.png)

- **涵蓋 US**：US-13（官方規則生命週期、規則測試、學生規則治理限制）、US-18（共用）、US-19（共用）。
- **活動主幹**：官方規則草稿與編輯、發布與唯讀治理、規則測試與學生規則、平台維運與個人設定。

#### 4.1.3 系統管理員（sysadmin）

![系統管理員（sysadmin）使用者故事地圖（Miro，2026/12/23）](validation/story-maps/sysadmin.png)

- **涵蓋 US**：US-13（角色與帳號管理、承襲 admin 的官方規則維護）、US-18（共用）、US-19（共用）。
- **活動主幹**：角色與帳號管理、官方規則維護（承襲 admin）、平台可靠性與個人設定。

### 4.2 MVP／最終範圍使用者故事卡

> 故事卡依 US 編號排列，角色地圖見 §4.1；US-13 與 US-19 為管理端／平台共用，US-18 為全角色共用。

#### US-02 三視角畢業進度與缺口

- **代號**：US-02
- **故事**：作為學生，我希望看到目前已完成、包含修課中、包含規劃中三種視角的畢業進度，以及總學分／分類／子分類缺口，以便知道還缺什麼。
- **註記**：待分類不佔進度條；規劃項目走同一引擎且不寫入 `records`；無規劃時隱藏「規劃中」。
- **測試方法**：`ProgressPage.test.tsx`、`engine.test.ts`、`cse113Seed.test.ts` 驗證三視角切換、四段進度條與缺口。

#### US-03 Google 登入與資料保存

- **代號**：US-03
- **故事**：作為學生，我希望用 Google 帳號登入並持續保存我的資料，以便跨裝置使用。
- **註記**：OIDC 授權碼 + PKCE + state/nonce；HttpOnly session cookie；Demo 身分僅非 production。
- **測試方法**：`oidc.test.ts`、`cookies.test.ts`、`session.db.test.ts`、`auth.db.test.ts`、`demo.test.ts`。

#### US-04 海大 AIS 同步（選用）

- **代號**：US-04
- **故事**：作為海大學生，我希望可選擇從教務系統（AIS）同步修課紀錄，以減少手動輸入；沒有 AIS 也能使用其他匯入方式。
- **註記**：密碼僅存記憶體、不落庫／日誌／前端；未設定 AIS 時其他功能正常。
- **測試方法**：`server/ais/*.test.ts`、`SyncDialog.test.tsx`、client boundary 檢查；真人 AIS 登入列人工 smoke（STD §5.4）。

#### US-05 指定課程與其他門檻缺口

- **代號**：US-05
- **故事**：作為學生，我希望看到指定必修與其他門檻的缺額及缺少課程清單，以便知道還缺哪些項目。
- **註記**：總學分、分類、子分類、指定課程、其他門檻缺額皆須顯示；未分類／未知不得顯示為已完成。
- **測試方法**：`ProgressPage.test.tsx`、`engine.test.ts`、`cse113Seed.test.ts`。

#### US-06 修課紀錄與通用匯入

- **代號**：US-06
- **故事**：作為學生，我希望新增、修改、刪除或匯入修課紀錄，並保留成績、學分、學期與類別等欄位；匯入支援 CSV／JSON／成績單文字與 AI 提示詞轉換，缺少學分時必須補填，匯入可整批撤銷。
- **註記**：課名與學分必填；預覽 `add/update/duplicate/invalid`；數字成績依目前規則 `passingScore` 即時判定。
- **測試方法**：`RecordsPage.test.tsx`、`ImportDialog.test.tsx`、`csv-payload.test.ts`、`schema.test.ts`、`aiPrompts.test.ts`、`unified.db.test.ts`。

#### US-07 個人分類、標籤與 checklist 覆蓋

- **代號**：US-07
- **故事**：作為學生，我希望逐門課指定分類與子分類／領域標籤（不確定者留在待分類、不被猜測），並針對非學分門檻手動設定已達／未達、可恢復自動推導。
- **註記**：個人 `assignments` 優先於規則 `classify`／`typeMap`；規則標籤鎖定、與手動標籤合併計算；checklist override 可恢復 derived。
- **測試方法**：`ProgressPage.test.tsx`、`ClassifyDialog.test.tsx`、`engine.test.ts`、`unified.db.test.ts`。

#### US-08 多份規劃、課程主檔搜尋與比較

- **代號**：US-08
- **故事**：作為學生，我希望搜尋課程主檔並建立多份修課規劃，將課程主檔或手動輸入的課程排入學期，試算缺口變化、查看每筆規劃項目的採計結果，並並排比較兩份規劃。
- **註記**：規劃不寫回 `records`；可帶入開課快照；同分類採計「已通過 > 修課中 > 規劃中」，重複／超額不重複計入並說明貢獻。
- **測試方法**：`PlanPage.test.tsx`、`planValidator.test.ts`、`catalog.test.ts`、`unified.db.test.ts`、`engine.test.ts`。

#### US-11 規劃驗證

- **代號**：US-11
- **故事**：作為學生，我希望規劃時得到每學期學分、開課、衝堂與先修提醒（若已匯入先修資料）。
- **註記**：無課程主檔時仍檢查每學期學分上下限並明確標示其他檢查未驗證；不保證未來開課。
- **測試方法**：`planValidator.test.ts`、`PlanPage.test.tsx`、`unified.db.test.ts`。

#### US-12 個人規則建立、編輯、測試與分享

- **代號**：US-12
- **故事**：作為學生／規則維護者，我希望建立個人規則、修改、測試、發布／分享，以及從官方或公開規則建立副本。
- **註記**：共用 `RuleEditorForm`；進階設定預設收起並顯示項目數；已發布規則唯讀、需副本修改；AI 產生規則標示「未經官方驗證」。
- **測試方法**：`RuleEditorForm.test.tsx`、`AdminPages.test.tsx`、`aiPrompts.test.ts`、`unified.db.test.ts`。

#### US-13 官方規則管理與角色維護

- **代號**：US-13
- **故事**：作為平台管理員／系統管理員，我希望建立官方規則草稿、編輯、發布、建立副本、測試案例、刪除規則，並搜尋使用者、調整 admin 角色；已發布規則不可修改。
- **註記**：發布後 PUT 回 409；管理員不可修改學生規則；角色只有 student／admin／sysadmin。
- **測試方法**：`AdminPages.test.tsx`、`AdminAccessGate.test.tsx`、`testCases.test.ts`、`unified.db.test.ts`。

#### US-14 AI 轉錄成績單與 AI 分類

- **代號**：US-14
- **故事**：作為學生，我希望用 AI 轉錄成績單與分類課程；AI 分類提示詞包含目前規則的分類、子分類與可用標籤，AI 輸出經系統驗證預覽後才套用。
- **註記**：BYO-AI（伺服器不存 API key）；三份提示詞（規則、成績單、分類）；標示「AI 產生，未經官方驗證」；貼回 JSON 驗證預覽才套用。
- **測試方法**：`aiPrompts.test.ts`、`ImportDialog.test.tsx`、`ClassifyDialog.test.tsx`、`ProgressPage.test.tsx`。

#### US-15 個人副本與還原

- **代號**：US-15
- **故事**：作為學生，我希望選用官方或公開規則時系統自動建立我的個人副本，日後修改不影響官方規則，也能還原為來源版本。
- **註記**：`(owner_id, base_rule_id)` 唯一並沿用；複製 `checklist_states`；官方規則保持唯讀。
- **測試方法**：`unified.db.test.ts`（規則選用、個人副本與 restore）。

#### US-16 GPA 與 passingScore 一致性

- **代號**：US-16
- **故事**：作為學生，我希望查看 GPA 平均、等第／績點對照與每學期趨勢；及格與取得學分一律依目前規則的 passingScore 判定。
- **註記**：與引擎共用 `isPassed`／`passingScore`；`GradingScheme` 只含 bands/points；自訂計分規定可存偏好。
- **測試方法**：`gpa.test.ts`、`gradingSchemes.test.ts`、`GradesPage.test.tsx`、`unified.db.test.ts`。

#### US-17 通用規則與單一引擎

- **代號**：US-17
- **故事**：作為通用平台使用者，我希望規則格式不綁定特定系所，可用同一引擎處理不同學校／系所的規則。
- **註記**：引擎與 schema 無系所硬編碼；同一 `evaluate()` 用於進度、規劃、規則測試案例；白名單比對禁止 regex／程式碼。
- **測試方法**：`genericRule.test.ts`、`cse113Seed.test.ts`、`engine.test.ts`。

#### US-18 帳戶設定、偏好與全域搜尋

- **代號**：US-18
- **故事**：作為使用者，我希望有全域搜尋、深淺色主題、個人偏好與頭像設定、帳戶設定等基本體驗。
- **註記**：頭像 PNG/JPEG/WebP ≤256 KB 並裁切為 256×256；全域搜尋快捷鍵 `Ctrl/⌘+K`；偏好含主題與計分規定。
- **測試方法**：`account.test.ts`、`preferences.test.ts`、`AccountSettingsDialog.test.tsx`、`GlobalSearch.test.tsx`、`avatar/cropImage.test.ts`。

#### US-19 健康檢查與一致錯誤回應

- **代號**：US-19
- **故事**：作為平台使用者／維護者，我希望系統提供健康檢查與一致的錯誤回應，以便故障可被偵測、錯誤不洩漏內部細節並可安全重試。
- **註記**：`/healthz` DB 可用回 200、失敗 503；未知路由 404；失敗使用統一 error envelope；未預期錯誤 500 不洩漏 stack。
- **測試方法**：`app.test.ts`、`http/request.test.ts`。

### 4.3 使用者需求清單（US）

> 原 URD §3.1 併入本節；US 對應 FR 見 §9.2，各 US 的故事卡與測試方法見 §4.2。US-01、US-09、US-10 為歷史故事，保留於 §4.1 地圖，不列入現行需求。

| 編號 | 使用者 | 使用者需求 |
| --- | --- | --- |
| US-02 | 學生 | 作為學生，我希望看到目前已完成、包含修課中、包含規劃中三種視角的畢業進度，以及總學分／分類／子分類缺額。 |
| US-03 | 學生 | 作為學生，我希望用 Google 帳號登入並持續保存我的資料，以便跨裝置使用。 |
| US-04 | 學生（海大） | 作為海大學生，我希望可選擇從教務系統（AIS）同步修課紀錄，以減少手動輸入；沒有 AIS 也能使用其他匯入方式。 |
| US-05 | 學生 | 作為學生，我希望看到指定必修與其他門檻的缺額及缺少課程清單，以便知道還缺哪些項目。 |
| US-06 | 學生 | 作為學生，我希望新增、修改、刪除或匯入修課紀錄，並保留成績、學分、學期與類別等欄位；匯入支援 CSV／JSON／成績單文字與 AI 提示詞轉換，缺少學分時必須補填，匯入可整批撤銷。 |
| US-07 | 學生 | 作為學生，我希望逐門課指定分類與子分類／領域標籤（例如課名未標示領域的通識課，不確定者留在待分類、不被猜測），並針對非學分門檻（如操行、英文門檻、游泳）手動設定已達／未達、可恢復自動推導。 |
| US-08 | 學生 | 作為學生，我希望搜尋課程主檔並建立多份修課規劃，將課程主檔或手動輸入的課程排入學期，試算缺口變化、查看每筆規劃項目的採計結果，並並排比較兩份規劃。 |
| US-11 | 學生 | 作為學生，我希望規劃時得到每學期學分、開課、衝堂與先修提醒（若已匯入先修資料）。 |
| US-12 | 學生／規則維護者 | 作為學生，我希望建立個人規則、修改、測試、發布／分享，以及從官方或公開規則建立副本。 |
| US-13 | 平台管理員／系統管理員 | 作為平台管理員／系統管理員，我希望建立官方規則草稿、編輯、發布、建立副本、測試案例、刪除規則，並搜尋使用者、調整 admin 角色；已發布規則不可修改。 |
| US-14 | 學生 | 作為學生，我希望用 AI 轉錄成績單與分類課程；AI 分類提示詞包含目前規則的分類、子分類與可用標籤，AI 輸出經系統驗證預覽後才套用。 |
| US-15 | 學生 | 作為學生，我希望選用官方或公開規則時系統自動建立我的個人副本，日後修改不影響官方規則，也能還原為來源版本。 |
| US-16 | 學生 | 作為學生，我希望查看 GPA 平均、等第／績點對照與每學期趨勢；及格與取得學分一律依目前規則的 passingScore 判定。 |
| US-17 | 通用平台使用者（全角色） | 作為通用平台使用者，我希望規則格式不綁定特定系所，可用同一引擎處理不同學校／系所的規則。 |
| US-18 | 全角色 | 作為使用者，我希望有全域搜尋、深淺色主題、個人偏好與頭像設定、帳戶設定等基本體驗。 |
| US-19 | 平台管理員／系統管理員 | 作為平台使用者／維護者，我希望系統提供健康檢查與一致的錯誤回應，以便故障可被偵測、錯誤不洩漏內部細節並可安全重試。 |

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
| `/admin/users` | 帳號管理 | 系統管理員 | 搜尋帳號、調整 admin 角色 |

### 5.2 主要畫面結構

- **固定殼層**：桌面頂部導覽（logo、四個主分頁、全域搜尋、帳號選單）；手機底部浮動分頁；管理端側欄／分頁；`Ctrl/⌘+K` 全域搜尋；跳至主要內容連結。
- **進度頁**：由上而下為規則名稱與來源（官方／個人副本）、總學分與四段進度條、待分類提示、其他門檻 checklist、分類列表（目標可編輯、子分類上下限與超額、課程列）、指定課程門檻（含「缺少：…」）。
- **規劃頁**：左／上規劃選擇與名稱、規劃驗證結果、項目列表、手動新增表單、課程主檔搜尋、試算摘要與缺口、項目貢獻明細、並排比較卡。
- **修課紀錄頁**：摘要（總筆數、目前及格分數與來源）、搜尋、狀態篩選、排序表、列操作（編輯／刪除）；對話框表單與提示。
- **成績頁**：及格分數卡（連到規則修改）、四張摘要卡、每學期趨勢表、計分規定卡與編輯對話框。
- **設計系統**：語意 CSS tokens（`src/design-system/tokens.css`、`src/index.css`）；字體 Geist／Space Grotesk；深／淺色主題；焦點環、鍵盤操作、`aria-live` 通知與行動版無橫向溢位（390×844 驗證）。

### 5.3 畫面狀態

每個頁面都處理四態：**載入中**（skeleton／status）、**空資料**（原因＋下一步）、**錯誤**（訊息、requestId 概念、重試）、**無權限／未登入**（登入引導或返回）。非同步操作顯示忙碌狀態、成功／失敗 toast，失敗保留輸入。

### 5.4 主要畫面截圖（行動版 390×844）

Iteration 3 最終版（2026/12/23，dev-student 種子資料）的主要行動版畫面如下；四個主分頁對應 §5.1 的「畢業進度／成績分析／課表規劃／修課紀錄」，桌面版採相同元件與設計 tokens，實測無橫向溢位：

![畢業進度頁（行動版）](validation/mobile/home.png)

![成績分析頁（行動版）](validation/mobile/grades.png)

![課表規劃頁（行動版）](validation/mobile/plan.png)

![修課紀錄頁（行動版）](validation/mobile/records.png)

> 需求的線稿歷史對照另見 [wireframes/](wireframes/README.md)；線稿為 Iteration 1／2 的 `AP-UI`／`AP-US` 舊編號，現行需求以本文件 US／FR 為準。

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
| FR-16 | 系統應提供系統管理員帳號管理：搜尋使用者、調整 admin 角色；所有管理 API 依角色與同源檢查授權。 | M | 已驗證 | `AdminAccessGate.test.tsx`、`AdminPages.test.tsx`、`account.test.ts`、`unified.db.test.ts` |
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
| NFR-01 | 效能－最大同時使用人數 | 設計容量：**同時在線 100 人**；在 100 個並發 API 請求下錯誤率 <1%，P95 回應 <1.5 秒（設計部署規格：至少 1 vCPU／1 GB RAM／PostgreSQL 連線池 10）。 | 本機（Node + PostgreSQL）`npm run verify:load` 100 並發×500 請求：錯誤率 0%、P95 **731.33 ms**（通過）。Render 免費方案（遠低於設計規格）同一測試：錯誤率 0%、P95 **3166.18 ms**（未達 1.5 秒），列為已知限制，見 STD §5.3／§5.4 與 `load-test-*.json`。 |
| NFR-02 | 效能－預期回應時間 | 一般 API（列表／CRUD）於正常網路由伺服器到回應 P95 **<500 ms**；`GET /api/me/progress` 對 ≤200 筆紀錄 P95 **<1.5 秒**（純引擎計算 <100 ms）；首頁首次可互動 <3 秒（本機／雲端正常網路）。 | 純引擎 200 筆×300 次 P95 遠低於 100 ms（`verify:perf`）；本機 100 並發混合 API P95 731 ms；部署端 100 並發 P95 3166 ms（免費方案 CPU 限制），單一請求健康檢查約 0.8 秒；詳見 STD §5.1／§5.3。 |
| NFR-03 | 正確性 | 同一份 rules/records/assignments/checklist 輸入，`evaluate` 為純函式且結果確定；GPA 與引擎通過與取得學分一致（差額 0）。 | `engine`／`gpa`／DB 整合測試通過；見 STD。 |
| NFR-04 | 安全性 | 密碼與 AIS 帳密不落庫、不進日誌、不回前端；session cookie HttpOnly、SameSite、簽章、DB 僅存 token hash；寫入 API 同源檢查（CSRF 防護）；角色授權僅 admins/sysadmin；輸入有長度與 schema 驗證。 | 單元／DB 測試（cookies、request、auth、account、unified）；client boundary 檢查通過。 |
| NFR-05 | 隱私與資料保護 | 規則與紀錄依 `user_id` 隔離；一般使用者只能存取自己的紀錄、規劃、偏好與 checklists；公開規則可讀不可改；頭像只接受 PNG/JPEG/WebP ≤256 KB（裁切 256×256）；AI 流程不傳資料給伺服器端 AI。 | DB 整合與元件測試；AIS/AI 無伺服器端密鑰。 |
| NFR-06 | 可用性與相容性 | 支援最新版 Chrome／Edge／Safari／Firefox 桌面，以及 390×844 行動視窗；主要頁面無橫向捲動，鍵盤與觸控可操作；主題支援 light/dark。 | `mobile` 截圖、`typography`／focus 測試；跨瀏覽器人工驗收未全數完成。 |
| NFR-07 | 可維護性 | TypeScript strict 型別檢查、共用 schema（前後端與 AI 驗證同一份）、CI 必過：build、單元／元件測試、DB 整合測試、OpenAPI lint、文件連結檢查；規則與引擎不含系所硬編碼。 | `npm run build`、`npm test`（48 檔 245 測試）、`npm run test:db`（3 檔 16 測試）、`npm run test:coverage`（Statements 65.27%／Branches 60.00%／Functions 57.01%／Lines 68.11%）、`check:docs`、OpenAPI lint 全數通過。 |
| NFR-08 | 可靠性與資料完整性 | DB 交易／約束（FK、唯一鍵、CHECK）；已發布規則唯讀；個人副本 `(owner_id, base_rule_id)` 唯一；匯入批次可撤銷；DB 失敗回 503 且 `/healthz` 顯示 db 狀態。 | migration 檢查、`unified.db.test.ts`、`app.test.ts` |
| NFR-09 | 可追溯性與文件 | 需求→設計→測試有追溯矩陣；規則來源以 data/rules coverage 與 sources manifest 保存；文件版本紀錄完整。 | 本文件、SDD、STD 與 `check-doc-links` |

### 7.1 使用者品質期待（US-Q）

> 原 URD §3.2 併入本節；品質期待以可量化或可驗證的 NFR 對應。

| 編號 | 使用者期待 | 對應 NFR |
| --- | --- | --- |
| US-Q1 | 結果由哪些資料與規則計算而來要清楚可追溯；未分類／未知不得顯示為已完成。 | NFR-03、NFR-09 |
| US-Q2 | 個人資料、成績與 AIS 帳密受到保護；密碼不落庫、不進日誌、不回前端。 | NFR-04、NFR-05 |
| US-Q3 | 手機與桌面都能完成主要操作，鍵盤與螢幕閱讀器可操作主要互動。 | NFR-06 |
| US-Q4 | 常用操作即時回應；儲存、套用、匯入失敗時保留輸入並明確告知。 | NFR-02、NFR-08 |
| US-Q5 | 同一份規則與紀錄的檢核、GPA 與規劃結果須一致；文件與實際系統行為須一致且可驗證。 | NFR-03、NFR-07、NFR-09 |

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
- [x] 管理端可草稿→發布→唯讀；可建立副本；可測試案例；可刪除規則；系統管理員可管角色。
- [x] 自動測試（單元／元件／DB／遷移）、型別檢查、build、文件連結與 OpenAPI lint 全數通過；本機 100 並發負載測試通過，部署免費方案量測結果與限制已如實記錄於 STD。

### 9.2 使用者需求（US）對應功能需求（FR）

> 本表為 `US → FR → TC` 追溯的單一來源；US 需求敘述與故事卡見 §4.2～§4.3。US-01、US-09、US-10 為歷史故事（見 §4.1），不列入現行對照。

| US | 使用者需求摘要 | 對應功能需求（FR） |
| --- | --- | --- |
| US-02 | 三視角畢業進度、總學分／分類／子分類缺額 | FR-05、FR-08 |
| US-03 | Google 登入與資料保存 | FR-01 |
| US-04 | 海大 AIS 同步（選用） | FR-02 |
| US-05 | 指定必修與其他門檻缺額、缺少課程清單 | FR-08 |
| US-06 | 修課紀錄 CRUD、通用匯入、缺學分補填與撤銷 | FR-03、FR-12 |
| US-07 | 個人分類／子分類標籤、非學分門檻手動覆蓋與恢復 | FR-07、FR-13、FR-22 |
| US-08 | 課程主檔搜尋、多份規劃、貢獻明細與並排比較 | FR-10、FR-11、FR-18 |
| US-11 | 規劃驗證（每學期學分、開課、先修、衝堂） | FR-11、FR-18 |
| US-12 | 個人規則建立、編輯、測試、公開分享、建立副本 | FR-06、FR-09 |
| US-13 | 官方規則草稿／發布／副本／刪除／測試、admin／sysadmin 角色 | FR-15、FR-16、FR-20 |
| US-14 | AI 轉錄成績單、AI 分類課程、提示詞與輸出驗證 | FR-07、FR-12、FR-13 |
| US-15 | 選用官方／公開規則自動建立個人副本與還原 | FR-06、FR-09 |
| US-16 | GPA 平均／等第績點對照／趨勢，依 passingScore 判定 | FR-14 |
| US-17 | 通用規則格式與單一規則引擎，不綁定系所 | FR-04、FR-17 |
| US-18 | 全域搜尋、主題、偏好、頭像與帳戶設定 | FR-19 |
| US-19 | 健康檢查與一致錯誤 envelope | FR-21 |

### 9.3 需求對應測試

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
| FR-18 | `server/routes/catalog.test.ts`；主檔 ingestion 見 STD §5 |
| FR-19 | `server/routes/account.test.ts`、`server/routes/preferences.test.ts`、`src/components/AccountSettingsDialog.test.tsx`、`src/components/GlobalSearch.test.tsx` |
| FR-21 | `server/app.test.ts`、`server/http/request.test.ts` |
| NFR-01～NFR-09 | 見 [STD](../design/test-plan.md) §5–§6 與 [Iteration 3 證據](validation/iteration-3-evidence.md) |

> 詳細測試方法、實際結果、缺陷紀錄與 NFR 量測見 [測試文件（STD）](../design/test-plan.md)。與本文件衝突時，以最新版 SRD 需求為準，並同步修訂 SDD 與 STD。
