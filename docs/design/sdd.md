---
# System prepended metadata

title: SDD

---

# 軟體設計文件（SDD）

| 項目 | 內容 |
| --- | --- |
| 專案名稱 | NTOUER Academic Planner－海大智慧修課與畢業規劃系統 |
| 撰寫日期 | 2026/11/18 |
| 發展者 | 鄧崑巖、陳輝、張壹理、謝侑均、顏家駿（第七組） |
| 文件版本 | 1.0 |
| 對應需求 | 系統需求文件（SRS）v1.1、使用者需求文件（URD）v1.5 |
| 文件結構 | 主文 8 章（可獨立閱讀）＋ 附錄 A～E（詳細規格） |
| 文件狀態 | Iteration 2 設計基準；實作進度以測試與驗證證據為準 |

> **參考用，非官方畢業審核。** 本系統是修課與畢業門檻的**參考規劃器**：整理修課紀錄、呈現缺額、模擬修課安排。它**不做官方畢業資格認證、不代辦選課、不保證開課**，也**不宣稱已完成全校所有系所的完整檢核**。Iteration 2 的目標範圍是 113 學年度資工系（`cse-113-day`）與 115 學年度商船系（`mmd-115-day`）兩份規則包，以及 115-1 學期的目標系所課程主檔。
>
> **閱讀方式**：主文只放「設計長什麼樣、為什麼這樣設計」，可獨立讀完；欄位級、錯誤碼級、token 級的細節放附錄，並在章末標明 owner 文件。任何數字只在其 owner 文件定義一次，主文引用而不重算，避免同一事實出現兩個版本。

---

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
| --- | --- | --- |
| 0.1 | 初版：C4 容器展開、規則包格式、引擎演算法、發布狀態機、資料表概覽 | 2026/11/16 |
| 0.2 | 補 API 契約、資料庫欄位設計、測試計畫、ADR-0001～0006；I2 收尾流程（修課紀錄修正、條件覆蓋、管理端版本清單） | 2026/11/17 |
| 0.3 | I2 重估：課程主檔、單一學期計畫與 what-if、CSV 匯入、form-first 編輯器、UI/UX v2 重設計 | 2026/11/18 |
| 1.0 | 依課程 SDD 八章目錄整併為主文＋附錄；補領域類別圖、介面需求表、CSV／what-if 流程圖、設計議題與 ADR 摘要 | 2026/11/18 |

---

## 目錄

1. [系統模型與架構 (System Model / System Architecture)](#ch1)
2. [介面需求與設計 (Interface Requirement and Design)](#ch2)
3. [流程設計 (Process Design)](#ch3)
4. [使用者畫面設計 (User Interface Design)](#ch4)
5. [資料設計 (Data Design)](#ch5)
6. [類別圖設計 (Class Diagram)](#ch6)
7. [實作方案 (Implementation Languages and Platforms)](#ch7)
8. [設計議題 (Design Issue)](#ch8)
- [附錄 A：API 規格](#appA)
- [附錄 B：資料庫欄位](#appB)
- [附錄 C：UI/UX 規格](#appC)
- [附錄 D：規則模型與範例](#appD)
- [附錄 E：測試計畫與證據](#appE)

---

## <span id="ch1">1. 系統模型與架構 (System Model / System Architecture)</span>

### 1.1 目的與範圍

本文件描述 Iteration 2（I2）的系統設計：一個讓海大學生「匯入修課資料 → 看到畢業缺額 → 做最小修課規劃」，並讓系所管理員「編輯 → 驗證 → 送審 → 核准 → 發布」畢業規則的 Web 系統。

**I2 的設計範圍**

| 範圍 | 內容 | 不在本版 |
| --- | --- | --- |
| 身分 | Google OIDC 登入、後端工作階段、三種角色（學生／系所管理員／系統管理員） | 校內 SSO、密碼登入 |
| 資料匯入 | 按需 AIS 同步（含驗證碼）、CSV 匯入、手動新增／修正／排除／恢復 | 自動排程同步、完整歷史匯入 |
| 檢核 | 規則包（六型節點、池與上限、三態）、已完成／含修課中／規劃中三情境 | 官方畢業認證 |
| 規劃 | 目標系所課程主檔搜尋、單一學期計畫、what-if 重算、風險標示 | 多計畫比較、完整衝堂、排課最佳化 |
| 規則治理 | 規則包版本、結構驗證、測試案例、審核、發布、稽核、diff | 全校所有系所、自動發布 |
| 規則來源 | 官方 PDF／網頁的人工登錄與（I3）AI 草稿 | 自動讀取官網、規章變更偵測 |

**設計邊界的一句話**：I2 交付「可跑的閉環」與「可審的規則」，不是「全校完整的畢業檢核服務」。所有畫面與文件都必須維持這個說法，不得把部分檢核寫成完整認證（SRS NFR-06）。

### 1.2 利害關係人與關注點

| 利害關係人 | 關注點 | 對應設計決策 |
| --- | --- | --- |
| 學生 | 缺什麼、下一步做什麼、資料從哪來、能不能相信 | 缺口優先的進度頁、三態、來源與版本可回溯（第 4 章、第 3.4 節） |
| 系所管理員 | 條文怎麼對應節點、改了什麼、發布後誰受影響 | 三層規則模型、結構驗證、結構化 diff、發布前檢查清單（第 3.5 節、附錄 D） |
| 系統管理員 | 誰能發布、跨系所權限、歷史不能被改寫 | 後端三元組授權、不可變版本、稽核 trigger（第 2.7、5.6 節） |
| 教師／評閱者 | 需求是否被設計承接、有沒有誠實揭露限制 | 章末「詳細設計」對照、限制清單（第 8 章） |
| 維運者 | 能不能部署、壞了怎麼知道 | 同源單一服務、`/healthz`、結構化日誌（第 7 章） |

### 1.3 設計原則

1. **規則即資料，版本不可變。** 畢業規則以 JSON 規則包表示；發布後形成唯讀快照，修改一律產生新版本，學生端永遠綁定 `ruleVersionId`（ADR-0001）。
2. **引擎不知道系名。** 引擎只認 schema 的六種節點與採計機制；新增系所＝新增一份 JSON，不改程式碼。
3. **同一份資料只計一次。** 用「池 ＋ 優先序」保證；子集合用不消耗額度的 `credits` 節點表達。
4. **不確定就顯示不確定。** 三態輸出；未解衝突、缺資料、未建模都不得顯示「已滿足」，也不得把 `unknown` 當成 `notMet`（第 8.2 節）。
5. **每個數字都能回頭查。** 節點有 `clauseId`，結果有 `ruleVersionId` 與逐筆採計 trace。
6. **介面契約先於實作。** HTTP 形狀、錯誤碼、資料欄位都有唯一 owner 文件；程式與文件衝突時修程式或修文件，不讓兩份同時存在。
7. **邊界要寫出來。** 「沒做」與「不會做」都要明示（單一 AIS 憑證、bounded catalog、AI 不自動發布）。

### 1.4 C4 Context（系統在環境中的位置）

```mermaid
flowchart LR
    student["學生"]
    admin["系所管理員"]
    sysadmin["系統管理員"]
    planner["Academic Planner<br/>（本系統）"]
    google["Google OIDC"]
    ais["AIS 教務系統"]
    catalog["課程目錄／大綱"]
    pdf["官方 PDF 與網頁<br/>（修業規定、檢核表）"]

    student -->|"HTTPS：進度、紀錄、規劃"| planner
    admin -->|"HTTPS：規則編輯與發布"| planner
    sysadmin -->|"HTTPS：指派與代理發布"| planner
    planner -->|"OIDC 授權碼＋PKCE"| google
    planner -->|"登入後抓成績與課表"| ais
    planner -->|"匯入課程主檔（bounded）"| catalog
    pdf -->|"人工登錄來源與條文"| planner
    planner -->|"來源定位與版本"| student
```

**外部依賴的四個特性**（也是設計限制的來源）：

| 依賴 | 特性 | 設計上的因應 |
| --- | --- | --- |
| Google OIDC | 外部身分服務；不可用時無人能登入 | 明確的失敗頁；不在前端存 token；`google_sub` 為唯一鍵 |
| AIS | 舊式 Web Form、有驗證碼、回應慢、欄位不足 | 三段式同步（開圖 → 輸入 → 抓取）、45 秒上限、缺欄位留 `unknown` |
| 課程目錄 | 只有部分學期／系所有資料 | bounded catalog、fail-closed、缺資料標「未驗證」 |
| 官方 PDF | 格式不固定，可能互相衝突 | 三層規則模型、`conflicts[]` 擋住「已滿足」 |

### 1.5 C4 Container（五個容器）

```mermaid
flowchart TB
    subgraph Client["使用者裝置"]
        browser["瀏覽器<br/>Chrome / Edge（桌機與手機）"]
    end

    subgraph Host["部署單元（同源）"]
        web["Web UI（React + TS）<br/>單一 SPA：/、/records、/plan、/admin/*"]
        api["Planner API（Node + TS）<br/>身分、權限、檢核、規則、規劃、同步"]
    end

    db[("PostgreSQL 16<br/>使用者／規則版本／紀錄／計畫／稽核")]
    ais["AIS 教務系統"]
    google["Google OIDC"]
    catalog["課程目錄來源"]

    browser -->|"HTTPS：靜態檔"| web
    browser -->|"HTTPS／JSON"| api
    api -->|"SQL（pg，無 ORM）"| db
    api -->|"HTTPS＋cookie"| ais
    api -->|"OIDC token 交換"| google
    api -->|"匯入腳本（離線）"| catalog
```

**為什麼是同源單一服務**：OIDC 回呼與 `SameSite=Lax` 的 session cookie 必須留在同一 origin；拆成兩個網域就得開 CORS 與 `SameSite=None`，等於自己拆掉 CSRF 防線（ADR-0006、ADR-0003）。

### 1.6 C4 Component（API 內部的十個元件）

```mermaid
flowchart TB
    subgraph UI["Web UI"]
        StuPages["學生頁<br/>進度／紀錄／規劃"]
        AdmPages["管理頁<br/>總覽／編輯／審核"]
        SharedUI["共用元件<br/>StatusBar／四態／Drawer"]
    end

    subgraph API["Planner API"]
        Authz["Authz<br/>主體＋動作＋系所"]
        RuleStore["RuleStore<br/>版本讀寫與投影"]
        Validator["RuleValidator<br/>結構驗證"]
        TestRunner["TestRunner<br/>案例執行"]
        Evaluator["Evaluator<br/>純函式引擎"]
        Audit["Audit<br/>稽核與 diff"]
        SyncSvc["SyncService<br/>AIS 同步"]
        PlanSvc["PlanService<br/>計畫與 what-if"]
        CourseQuery["CourseQuery<br/>課程主檔查詢"]
        Classifier["Classifier<br/>課名／課號 → 分類與 tag"]
    end

    subgraph Data["PostgreSQL"]
        V["rule_versions.payload"]
        P["rule_sources / rule_clauses"]
        S["student_* 個人資料"]
        R["review_records / test_runs"]
        C["courses / offerings / prerequisites / aliases"]
    end

    Ext1["Google OIDC"]
    Ext2["AIS"]
    Ext3["官方 PDF／網頁"]

    StuPages --> Authz
    AdmPages --> Authz
    SharedUI --> StuPages
    Authz --> RuleStore
    Authz --> S
    Authz --> Ext1
    RuleStore --> V
    RuleStore --> P
    Validator --> RuleStore
    TestRunner --> Evaluator
    TestRunner --> R
    Evaluator --> V
    Evaluator --> S
    Audit --> R
    SyncSvc --> Ext2
    SyncSvc --> Classifier
    SyncSvc --> S
    PlanSvc --> C
    PlanSvc --> Evaluator
    CourseQuery --> C
    Validator --> Ext3
```

**Evaluator 是純函式**：輸入（規則包、有效紀錄、情境、狀態、覆蓋）→ 輸出（三態結果、逐筆 trace），不碰資料庫、不呼叫外部服務。這讓同一份邏輯同時供 API、管理端預覽與自動測試使用，是 NFR-01「同輸入必得同結果」的機制保證，而不是承諾。

### 1.7 部署圖

```mermaid
flowchart LR
    subgraph User["使用者"]
        B["瀏覽器"]
    end

    subgraph Docker["Docker Compose（本機／示範）"]
        APP["app: node:22-alpine<br/>PORT 3000<br/>node server/index.ts"]
        DB[("db: postgres:16-alpine<br/>127.0.0.1:5433 → 5432")]
        VOL[("volume: planner-db")]
    end

    RP["反向代理／平台層<br/>HTTPS 終結（取得主機後）"]

    B -->|"HTTPS"| RP
    RP -->|"HTTP 127.0.0.1:3000"| APP
    APP -->|"DATABASE_URL（compose：db:5432）"| DB
    DB --- VOL
    APP -->|"HTTPS"| G["Google OIDC"]
    APP -->|"HTTPS"| A["AIS"]
```

| 環境 | 現況 | 資料庫 | 備註 |
| --- | --- | --- | --- |
| Dev | 已具備：Vite 5173（`/api`、`/auth` proxy 到 3000）或同源 3000 | 容器，可重建 | 遷移＋seed 可重跑 |
| Prod／Demo | **可部署產出已交付，尚未部署** | 需備份 | `Dockerfile`＋`compose.yaml`＋entrypoint＋`.env.example` |
| Staging | 不建立 | — | 5 人團隊，多一層環境只有維運成本（ADR-0006） |

「可部署」不等於「已部署」：目前沒有對外主機，I2 的驗證都在本機同源 3000 完成。

### 1.8 模組職責

| 模組 | 職責 | 不負責 | 主要介面 |
| --- | --- | --- | --- |
| `Authz` | 以「主體＋動作＋資源（系所）」判斷；角色不快取 | 畫面顯示 | `can(actor, action, dept)` |
| `AuthN` | OIDC 授權碼＋PKCE、ID token 驗證、session 建立與撤銷 | 密碼、註冊 | `/auth/google/start`、`/auth/callback`、`/auth/session` |
| `RuleStore` | 讀寫規則包與版本、展開投影表、取最新已發布版 | 判斷規則對錯 | `getPublishedBundle`、`saveDraft` |
| `RuleValidator` | schema／條文參照／selector／池參照檢查 | 執行案例 | `validateBundle(bundle)` |
| `TestRunner` | 以測試紀錄跑引擎、寫 `test_runs` | 產生測試資料 | `runSuite(versionId)` |
| `Evaluator` | 六型節點、池、上限、三態、trace；純函式 | 資料庫、外部服務 | `evaluate(bundle, records, options)` |
| `Classifier` | AIS 課名／課號 → `category`／`tags`／`owner`；對不上就 `unknown` | 猜測分類 | `classify(record)` |
| `SyncService` | AIS 三段式同步、正規化、單一交易 upsert、同步狀態 | 長期保存帳密 | `POST /api/me/sync/ais` |
| `PlanService` | 單一學期計畫、整份取代、what-if 轉 `planned` 紀錄 | 寫回修課紀錄 | `GET/PUT /api/me/plan` |
| `CourseQuery` | 課程主檔搜尋、開課、先修、別名 | 判斷採計 | `GET /api/courses` |
| `Audit` | 發布流程稽核、結構 diff | 改寫歷史 | `review_records`、`GET …/diff` |
| `Web UI` | 三態呈現、缺口優先、四態、a11y | 任何授權判斷 | fetch 層（`src/api/*`） |

### 1.9 關鍵資料流

```mermaid
flowchart LR
    AIS["AIS 成績頁 HTML"] --> N["normalize<br/>解析列、學期、學分、狀態"]
    N --> C["classify<br/>113-cse-classification.json"]
    C --> R["student_records<br/>raw＋category／tags／owner"]
    O["student_overrides<br/>個人修正"] --> E
    R --> E["有效紀錄<br/>（合併＋排除）"]
    P["student_plans<br/>計畫列"] --> W["planned 暫存紀錄"]
    W --> E
    E --> EV["Evaluator<br/>規則包＋情境＋覆蓋"]
    RB["rule_versions.payload<br/>已發布版本"] --> EV
    CO["student_condition_overrides"] --> EV
    EV --> OUT["overall／requirements／gap<br/>trace（採計與排除）"]
    OUT --> UI["進度頁／條件 drawer／what-if 摘要"]
```

**兩個不變式**：

1. `student_records` 永遠是 AIS 原始快照；個人修正只寫 `student_overrides`。因此「恢復原始值」不需要歷史表。
2. what-if 產生的 `planned` 紀錄只存在於單次請求的記憶體，**不寫回** `student_records`，避免把假設變成事實。

### 1.10 品質屬性與設計對應

| 品質屬性（SRS） | 設計機制 | 驗證落點 |
| --- | --- | --- |
| NFR-01 正確性 | 純函式引擎、`courseCode` 排序後歸池、版本不可變 | L0 引擎測試、TC-01～33 |
| NFR-02 互動效能 | 單次檢核 O(R×P＋R×C)，R≤300；版本 LRU | `performance-summary.json`、TC 效能紀錄 |
| NFR-03 基本負載 | 索引等值查詢、無 N+1、無外部呼叫在檢核路徑 | I3 才驗收（誠實標示） |
| NFR-04 安全 | `HttpOnly` cookie、只存 token hash、Origin 檢查、帳密不落地 | L2 權限測試、TC-13／27 |
| NFR-05 可追溯 | `clauseId`、`versionId`、`contentHash`、trace | TC-34、覆蓋清單腳本 |
| NFR-06 誠實呈現 | 三態、未解衝突擋「已滿足」、全站免責 | L1 文案測試、TC-08／26／32 |
| NFR-07 可用性 | 語意 token、四態、390×844、鍵盤 | UI 驗收清單（附錄 C） |
| NFR-08 儲存可靠 | 單一交易、trigger 不可變、失敗回滾 | L2、TC-23 |
| NFR-09 可維護 | 引擎可脫離 UI、規則不硬寫在頁面 | `ruleEngine.test.ts`、spike |
| NFR-10 課程搜尋 | `lower(course_name_zh)` 索引、bounded catalog | L0 查詢測試、TC-16（I3 才驗收 NFR 全量） |

> **詳細設計**：元件職責與資料流的完整版本見 repo 的 `docs/design/system-design.md` §3、§14、§15；本節是其摘要，數字與欄位以第 5 章與附錄 B 為準。

---

## <span id="ch2">2. 介面需求與設計 (Interface Requirement and Design)</span>

### 2.1 介面清單與分類

系統的介面分三類，混在一起講最容易出錯：

| 類別 | 介面 | 提供者 | 使用者 | 連結方式 |
| --- | --- | --- | --- | --- |
| 外部 | Google OIDC | Google | Planner API | HTTPS（授權碼＋PKCE） |
| 外部 | AIS 教務資料 | AIS | SyncService | HTTPS（表單 POST＋cookie） |
| 外部 | 課程目錄／大綱 | AIS 公開目錄 | 匯入腳本（離線） | HTTPS（HTML 解析） |
| 外部 | 官方 PDF／網頁 | 系所、教務處 | 規則維護者（人）＋Validator | 人工登錄（檔案／網址） |
| 對外 | HTTP API | Planner API | Web UI、測試腳本 | HTTPS／JSON |
| 內部 | 引擎、驗證器、授權、儲存 | 後端模組 | 後端其他模組 | TypeScript 函式呼叫 |

### 2.2 介面需求表（外部與對外）

| 介面 | 方向 | 協定／格式 | 認證 | 錯誤處理 | 限制 | 版本 |
| --- | --- | --- | --- | --- | --- | --- |
| Google OIDC 授權 | 出（302） | HTTPS；query 參數 | `client_id`、PKCE `code_challenge`、`state`、`nonce` | 失敗一律導回前端失敗頁，網址不帶細節 | `state`／`code_verifier` 存 5 分鐘簽章 cookie | 標準 OIDC（授權碼流程） |
| Google token 交換 | 出 | HTTPS POST `application/x-www-form-urlencoded` | `client_secret`（僅伺服器環境變數） | 交換失敗記 `error` 日誌（不含 token），不建 session | 驗 `iss`／`aud`／`exp`／`nonce`／`sub` | 標準 OIDC |
| AIS 登入頁 | 出 | HTTPS GET；HTML＋PNG | 無（訪客） | `AIS_UNAVAILABLE`／`AIS_TIMEOUT`（502，可重試） | 單次同步只收一次驗證碼 | 依 AIS 現行頁面（無對外版本） |
| AIS 登入 | 出 | HTTPS POST 表單 | 帳密（部署環境變數）＋驗證碼 | `AIS_LOGIN_REJECTED`、`CAPTCHA_RECOGNITION_EXHAUSTED` | 驗證碼四碼；pending TTL 5 分鐘 | 同上 |
| AIS 成績／課表 | 出 | HTTPS GET；HTML | AIS session cookie（只在記憶體） | 逾時上限 45 秒；失敗保留前次快照 | 不含抵免／免修／英文門檻欄位 | 同上 |
| 課程目錄／大綱 | 出（離線） | HTTPS GET；HTML | 公開訪客（必要時用既有 session） | 明細失敗保留列表，欄位留 null | 只抓目標系所／學期 | 以 `source_pkno` 為識別 |
| 官方 PDF／網頁 | 入（人工） | 檔案或網址；條文原文 | 維護者登入 | 來源缺漏不得形成可發布版本 | 需 `sourceId`＋`locator`＋`sha256` | 以來源文件自身的版本為準 |
| Planner HTTP API | 雙向 | HTTPS；JSON（UTF-8） | `planner_session` cookie（`HttpOnly`、`Secure`、`SameSite=Lax`） | 統一 envelope；`error.code` 為契約 | 變更類請求須同源 `Origin` | 目前＝v1（省略前綴） |
| 檔案匯入（CSV） | 入（瀏覽器端解析） | `text/csv`（UTF-8） | 學生本人 session | 逐列錯誤，**不部分匯入** | 固定六欄；單次上限見附錄 C | 無版本（欄位固定） |

### 2.3 外部介面的設計要點

**Google OIDC（ADR-0003）**

- 只用授權碼＋PKCE；不用隱含流程，token 不進網址、不進 `localStorage`。
- `users.google_sub` 是唯一身分鍵；email 只作顯示。`hd` claim 不可靠，所以「誰是管理員」只能由系統管理員指派。
- 登入成功才建立 `sessions` 列；cookie 內容是隨機 opaque 值，資料庫只存其 SHA-256，登出寫 `revoked_at`。

**AIS（FR-02）**

- 三段式：`POST /api/me/sync/ais` 取得驗證碼圖 → 使用者輸入 → `POST /api/me/sync/ais/{syncId}` 完成。
- 一次同步只收一次驗證碼：送出後即關閉輸入通道，第二次請求回 `CAPTCHA_RETRY_REQUIRED`，避免「伺服器還在等人、前端已顯示完成」的鬼狀態。
- 帳密只允許存在部署環境變數與 pending 記憶體；不得進資料庫、日誌、回應或前端儲存（NFR-04）。
- 成績頁缺的欄位（抵免認定、英文門檻、操行）一律 `unknown`，由學生手動設定；不以課名相似度猜測。

**官方 PDF／網頁（FR-11、FR-18）**

- 維護者要登錄「來源卡」（名稱、URL、版本、頁碼定位、取得日、SHA256）與「條文卡」（原文逐字＋白話說明）。
- **條件節點只能引用條文卡，不能憑空出現數字**；結構驗證會擋下沒有 `clauseId` 的節點。
- 兩份文件寫法不同時建 `conflicts[]`，不得自行擇一；未解衝突會讓整體結果停在「待確認」。

### 2.4 HTTP API 通則

| 項目 | 規則 | 理由 |
| --- | --- | --- |
| 傳輸 | 僅 HTTPS；HTTP 308 導向 | NFR-04 |
| 格式 | JSON，`Content-Type: application/json; charset=utf-8`；中文直接輸出 | 前端與測試只需一種解析 |
| 時間 | ISO 8601 帶時區；資料庫存 UTC | 伺服器與使用者時區不同 |
| 識別碼 | 版本 `bundleId@versionNo`；使用者 UUID | 版本號要能原樣出現在 API 與稽核 |
| 命名 | JSON `camelCase`；DB `snake_case` | 與 TypeScript／SQL 各自慣例一致 |
| 未知欄位 | 請求拒絕（`additionalProperties: false`）；回應可增加，客戶端須忽略 | 防止前端送錯欄位被默默接受 |
| 空值 | 缺資料用 `null`；`null` ≠ `unknown` 狀態 | 避免「沒有」與「不確定」混用 |
| 成功／失敗 | 成功有 `data`，失敗有 `error`，兩者都帶 `meta.requestId` | 呼叫點只寫一次解析 |
| 認證 | 只有 cookie session，不用 `Authorization` 標頭 | 登出要能即時撤銷 |
| CSRF | 變更類請求檢查同源 `Origin`，不同源回 `AUTH_ORIGIN_MISMATCH` | 縱深防禦 |
| 分頁 | 稽核用 `limit`＋`cursor`，禁用 `offset` | 稽核只增不減，offset 會漂 |
| 冪等 | `PUT /api/me/plan` 為「整份取代」，重複送同一份結果相同 | 網路重試不得產生重複列 |
| 版本 | 現行路徑即 v1；第一次破壞性變更才引入 `/api/v2` 並加 `Sunset` | 只有一個同源前端，`/v1` 只是多維護一處 |

**錯誤碼分層**（完整表見附錄 A）：

| 前綴／類別 | 例子 | HTTP | 客戶端行為 |
| --- | --- | --- | --- |
| `AUTH_*` | `AUTH_REQUIRED`、`AUTH_FORBIDDEN`、`AUTH_DEPT_OUT_OF_SCOPE` | 401／403 | 導向登入或顯示無權限，不重試 |
| `RULE_*` | `RULE_VERSION_NOT_FOUND`、`RULE_VERSION_IMMUTABLE`、`RULE_VALIDATION_FAILED` | 404／409／422 | 換版本、建新草稿、修規則 |
| `SYNC_*`／`AIS_*` | `SYNC_EXPIRED`、`AIS_LOGIN_REJECTED`、`AIS_TIMEOUT` | 400／404／409／502 | 重新開始同步或稍後重試 |
| `REQUEST_INVALID` | 查詢參數或 body 格式錯 | 400 | 依 `details` 修欄位 |
| `RATE_LIMITED` | 保留代碼（I2 未啟用） | 429 | 依 `Retry-After` |
| `INTERNAL` | 未預期錯誤 | 500 | 顯示 `requestId` 回報 |

### 2.5 端點摘要

| 群組 | 方法與路徑 | 用途 | 權限 |
| --- | --- | --- | --- |
| 身分 | `GET /auth/session` | 目前工作階段（角色、系所範圍、到期） | 已登入 |
| 身分 | `DELETE /auth/session` | 登出並撤銷 | 已登入 |
| 身分 | `GET /auth/google/start`、`GET /auth/callback` | OIDC 開始與回呼 | 匿名 |
| 學籍 | `PATCH /api/me/profile` | 補系所／入學年度／學制 | 學生本人 |
| 同步 | `POST /api/me/sync/ais` | 開始同步，回驗證碼圖與 `syncId` | 學生本人 |
| 同步 | `POST /api/me/sync/ais/{syncId}` | 送驗證碼、寫入快照 | 學生本人 |
| 同步 | `DELETE /api/me/sync/ais/{syncId}` | 取消未完成同步 | 學生本人 |
| 紀錄 | `GET／POST /api/me/records` | 紀錄清單、新增個人紀錄 | 學生本人 |
| 紀錄 | `PATCH /api/me/records/{recordKey}` | 修正學分／分類／狀態／課名 | 學生本人 |
| 紀錄 | `DELETE /api/me/records/{recordKey}` | 刪除個人新增（`manual:`） | 學生本人 |
| 紀錄 | `DELETE /api/me/records/{recordKey}/override` | 恢復 AIS 原始值 | 學生本人 |
| 進度 | `GET /api/me/progress` | 三情境進度與 trace | 學生本人 |
| 覆蓋 | `PUT／DELETE /api/me/condition-overrides/{requirementId}` | 設定／清除條件覆蓋 | 學生本人 |
| 課程 | `GET /api/courses` | 目錄搜尋（分頁、篩選） | 已登入／公開唯讀 |
| 課程 | `GET /api/courses/{courseCode}` | 課程、開課、先修、別名 | 已登入／公開唯讀 |
| 計畫 | `GET／PUT /api/me/plan` | 單一學期計畫、整份取代 | 學生本人 |
| 規則 | `GET /api/rules/{versionId}` | 版本中繼資料、來源、條文 | 已登入 |
| 規則 | `GET /api/rules?dept=&year=` | 取最新已發布版本（I3） | 已登入 |
| 管理 | `GET /api/admin/rules` | 管理範圍內的規則包與最新版本 | 系所管理員／系統管理員 |
| 管理 | `POST /api/admin/rules/{bundleId}/draft` | 建立草稿（可複製最新版） | 系所管理員 |
| 管理 | `GET／PUT /api/admin/rules/{versionId}` | 讀寫草稿（含 `allowedActions`） | 系所管理員 |
| 管理 | `POST …/validate`、`…/test` | 結構驗證、案例測試 | 系所管理員 |
| 管理 | `POST …/submit`、`…/approve`、`…/reject` | 送審、核准、退回 | 系所管理員 |
| 管理 | `POST …/publish` | 發布（`proxy` 依權限） | 系所管理員／系統管理員 |
| 管理 | `GET …/diff`、`GET /api/admin/audit` | 版本差異、稽核時間軸 | 系所管理員／系統管理員 |
| 維運 | `GET /healthz` | DB `select 1` | 匿名 |

`GET /api/check`、`POST /api/admin/departments/{deptId}/admins` 等列為 I3；I2 的系所管理員以受控 SQL／seed 設定。

### 2.6 內部模組介面

老師要求的「介面提供者／使用者」在後端同樣成立：提供者是某個模組，使用者是另一個模組，連結方式是 TypeScript 函式呼叫而不是 HTTP。

| 介面名稱 | 提供者 | 使用者 | 連結方式 | 輸入 | 輸出 | 介面描述 |
| --- | --- | --- | --- | --- | --- | --- |
| `evaluate` | Evaluator | Progress API、TestRunner、PlanService | TS 函式（同步、純函式） | `RuleBundle`、`CourseRecordInput[]`、`EvaluationOptions` | `EvaluationResult` | 六型節點、池與上限、三態、trace |
| `validateBundle` | RuleValidator | 管理端 validate／publish | TS 函式 | `unknown`（待驗證的規則包） | `BundleValidation`（errors[]） | schema、條文參照、selector、池參照 |
| `parseSelector` | Evaluator | Classifier、PlanService | TS 函式 | `string`（如 `tag:inner`） | `{ kind, value }` | selector 語法唯一解析點 |
| `can` | Authz | 所有需授權的路由 | TS 函式 | `Actor`、`Action`、`deptId?` | `boolean` | 主體＋動作＋系所三元組 |
| `getPublishedBundle` | RuleStore | Progress API、PlanService | TS 非同步 | `bundleId`／`{dept, year, program}` | `{ versionId, bundle }` | 只回已發布版本；行程內 LRU |
| `saveDraft` | RuleStore | 管理端 PUT | TS 非同步 | `versionId`、`payload` | `{ contentHash }` | 僅 `draft` 可寫；展開投影表 |
| `runSuite` | TestRunner | 管理端 test | TS 非同步 | `versionId` | `{ passed, failed, detail }` | 以測試紀錄跑引擎、寫 `test_runs` |
| `classify` | Classifier | SyncService、CSV 匯入 | TS 函式 | `{ courseCode, courseName, requirementKind }` | `{ category, tags[], owner, reason }` | 對不上就 `unknown`，不猜 |
| `normalizeAisRecord` | AIS adapter | SyncService | TS 函式 | HTML 片段 | `CourseRecordInput[]` | 解析列、學期、學分、狀態 |
| `diffBundle` | Audit | 管理端 diff | TS 函式 | 兩個 `RuleBundle` | 分區差異（新增／變更／刪除） | 結構比較，不靠 AI |
| `toPlannedRecords` | PlanService | Progress API | TS 函式 | `student_plans` 列、`courses` | `CourseRecordInput[]`（`status=planned`） | what-if 不寫回紀錄 |
| `fetch`（envelope 解析） | Web UI `src/api/*` | 各頁面 | TS 函式 | 路徑、選項 | `data` 或丟出 `ApiError` | 前端唯一 HTTP 出口 |

**契約要點**

- `evaluate` 不得讀取 `Date.now()`、不得依物件鍵序；紀錄先依 `courseCode` 排序，確保同輸入同輸出。
- `can` 的判斷必須在後端每個端點各自執行；UI 隱藏入口只是體驗，不是授權。
- `getPublishedBundle` 只回 `published`；遇到草稿回 `RULE_VERSION_NOT_PUBLISHED`，不得默默降級。

### 2.7 對外錯誤與限制的一致性

| 情境 | 介面回應 | 畫面呈現 |
| --- | --- | --- |
| 沒有適用規則 | 404 `RULE_BUNDLE_NOT_FOUND` | 「此系所／年度尚無已發布規則」，不改套其他年度 |
| 規則版本是草稿 | 409 `RULE_VERSION_NOT_PUBLISHED` | 提示改用最新已發布版，不顯示草稿結果 |
| AIS 同步失敗 | 502 `SYNC_FAILED`／`AIS_TIMEOUT` | 「保留前次資料，這次沒有更新」＋重試 |
| 儲存失敗 | 5xx 或 `INTERNAL` | 保留輸入、顯示 `requestId`、可重試；不假稱成功 |
| 跨系所操作 | 403 `AUTH_DEPT_OUT_OF_SCOPE` | 無權限頁＋返回；同時寫稽核 |

> **詳細設計**：統一回應 envelope、28 個錯誤碼、每個端點的請求／回應範例見附錄 A；機器可讀版本是 repo 的 `docs/design/openapi.yaml`（OpenAPI 3.1，14 條 path），兩者衝突時以 `openapi.yaml` 為準。

---

## <span id="ch3">3. 流程設計 (Process Design)</span>

### 3.1 流程總覽

| # | 流程 | 觸發者 | 主要產出 | 對應需求 |
| --- | --- | --- | --- | --- |
| 3.2 | 登入與工作階段 | 任何使用者 | `sessions` 列、前端角色與系所範圍 | FR-01 |
| 3.3 | AIS 教務資料同步 | 學生 | `student_records` 快照、同步狀態 | FR-02 |
| 3.4 | 分類與待確認 | 同步／CSV／手動 | `category`、`tags`、`owner`、`unmatched` | FR-02、FR-05 |
| 3.5 | 畢業檢核 | 開啟進度頁 | 三態結果、缺額、trace | FR-03、FR-04 |
| 3.6 | 規則發布 | 系所管理員／系統管理員 | 新 `published` 版本、稽核紀錄 | FR-12、FR-18 |
| 3.7 | CSV 匯入 | 學生 | 逐列驗證後的紀錄或全數拒絕 | FR-05 |
| 3.8 | 待確認隊列與個人修正 | 學生 | `student_overrides`、更新後結果 | FR-05、FR-06 |
| 3.9 | 規劃 what-if | 學生 | 計畫快照、假設情境結果（不落地） | FR-04、FR-08 |

### 3.2 登入流程（OIDC＋後端工作階段）

```mermaid
sequenceDiagram
    autonumber
    actor U as 使用者
    participant B as 瀏覽器（SPA）
    participant A as Planner API
    participant G as Google OIDC
    participant DB as PostgreSQL

    U->>B: 開啟網站
    B->>A: GET /auth/session
    A->>DB: 查 sessions（token_hash、expires_at、revoked_at）
    alt 工作階段有效
        DB-->>A: user_id、role、deptScopes
        A-->>B: 200 data：user、role、deptScopes、expiresAt
        B-->>U: 顯示進度頁
    else 沒有或已過期
        A-->>B: 401 AUTH_REQUIRED
        B->>A: GET /auth/google/start
        A->>A: 產生 state 與 code_verifier，存 5 分鐘簽章 cookie
        A-->>B: 302 到 accounts.google.com（openid email，PKCE）
        B->>G: 授權請求
        U->>G: 選擇帳號並同意
        G-->>B: 302 /auth/callback?code=…&state=…
        B->>A: GET /auth/callback
        A->>A: 比對 state（不符即中止）
        A->>G: 交換 token（code ＋ code_verifier ＋ client_secret）
        G-->>A: ID token
        A->>A: 驗簽章、iss、aud、exp、nonce、sub
        A->>DB: upsert users（google_sub 唯一）
        A->>DB: insert sessions（只存 SHA-256）
        A-->>B: 302 回前端 ＋ Set-Cookie planner_session
        B-->>U: 顯示進度頁
    end
```

| 失敗情況 | 伺服器行為 | 使用者看到 |
| --- | --- | --- |
| `state` 不符或過期 | 中止、不建 session、記稽核 | 登入失敗頁（網址不帶錯誤細節） |
| Google 回 `access_denied` | 同上 | 「你取消了登入」 |
| ID token 驗證失敗 | 中止、記 `error` 日誌（不含 token） | 「登入暫時無法完成，請再試一次」 |
| 使用者不存在 | 以 `google_sub` 建 `student` | 直接進入進度頁 |
| 登出 | `revoked_at = now()`、清 cookie | 回到登入頁 |
| 系所管理員被撤銷 | 下一個請求即失效（角色不快取） | 管理端入口消失；直接打 API 得 403 |

### 3.3 AIS 同步流程（三段式）

```mermaid
sequenceDiagram
    autonumber
    actor U as 學生
    participant B as 瀏覽器
    participant A as Planner API
    participant AIS as AIS
    participant DB as PostgreSQL

    U->>B: 按「同步教務資料」
    B->>A: POST /api/me/sync/ais
    A->>AIS: GET /Default.aspx（登入頁）
    AIS-->>A: 表單 ＋ 驗證碼 PNG
    A->>A: 記憶體建立 pending（syncId、5 分鐘 TTL）
    A-->>B: 202 syncId、captchaImage、expiresAt、accountMasked
    B-->>U: 顯示驗證碼圖片
    U->>B: 輸入四碼
    B->>A: POST /api/me/sync/ais/{syncId}
    A->>AIS: POST 登入（驗證碼）
    alt 登入成功
        AIS-->>A: session cookie（只在記憶體）
        A->>AIS: GET 歷年成績（＋設定時的當學期課表）
        AIS-->>A: HTML
        A->>A: normalize → classify
        A->>DB: 單一 statement upsert student_records、清掉 AIS 已移除者
        A->>DB: 更新 student_sync_state.last_success_at
        A-->>B: 200 counts、unmatched、profile.missing、warnings
        B-->>U: 顯示同步結果，重新載入進度
    else 登入失敗
        AIS-->>A: 錯誤頁／新驗證碼
        A->>DB: student_sync_state.last_result = failed（不改 last_success_at）
        A-->>B: 502 AIS_LOGIN_REJECTED 或 CAPTCHA_RECOGNITION_EXHAUSTED
        B-->>U: 「保留前次資料，這次沒有更新」＋重試
    end
    A->>AIS: 登出（不論成敗）
```

**三個設計決定**

1. **失敗不改 `last_success_at`**：畫面顯示的「資料時間」必須是最後一次成功，不是最後一次嘗試（TC-12）。
2. **單一 statement upsert**：同步要嘛整批成功、要嘛不動；避免「同步到一半」的半套資料。
3. **一次只收一張驗證碼**：`pending` 有 TTL，送出即關閉輸入通道；過期回 `SYNC_EXPIRED`，使用者重新開始。

### 3.4 分類與待確認隊列

```mermaid
flowchart TD
    Start["取得一筆紀錄<br/>課號＋課名＋選別"] --> K{"課號命中等價／別名表？"}
    K -->|是| Canon["改用 canonical 課號"]
    K -->|否| N{"課名完全命中<br/>官方清單？"}
    Canon --> N
    N -->|是| Tag["寫 category／tags／owner"]
    N -->|否| P{"課號前綴可判定？<br/>例：B57＝資工系"}
    P -->|是| Tag
    P -->|否| U["category = unknown<br/>列入 unmatched"]
    Tag --> Save["寫入 student_records<br/>（含 reason 與來源）"]
    U --> Save
    Save --> Q{"有待確認紀錄？"}
    Q -->|是| Tab["紀錄頁「待確認」tab<br/>進度頁狀態列顯示筆數"]
    Q -->|否| Done["完成"]
    Tab --> Fix["學生修正分類或回溯原始值"]
    Fix --> Rec["重新檢核<br/>（不要求重新同步）"]
```

| 決策 | 理由 |
| --- | --- |
| 只採用官方清單明列的課名或 AIS 明確欄位（選別＝通識） | AIS 成績頁沒有「開課系所」，用相似度猜會把外系課算進系內選修 |
| 課號優先於課名 | 真實資料中「微積分」上下冊同名不同課號（`B5711M97`／`B5721M97`） |
| 對不上就 `unknown` 並列出 | 未知必須可見（NFR-06）；修正後可用 `db:reclassify` 重跑，不必重登 AIS |
| 分類結果寫 `tags`／`owner` | 引擎 selector 的輸入；否則 `tag:inner` 的池永远是空的 |

### 3.5 畢業檢核流程

```mermaid
flowchart TD
    A["GET /api/me/progress<br/>scenario＋bundleId"] --> B{"有適用已發布版本？"}
    B -->|否| E1["404 RULE_BUNDLE_NOT_FOUND<br/>畫面：尚無已發布規則"]
    B -->|是| C["載入 payload（LRU）<br/>＋ 快照 ＋ 修正 ＋ 覆蓋"]
    C --> D["依 scenario 篩選<br/>completed < inProgress < planned"]
    D --> F["去重：同 courseCode 取最佳一筆<br/>已及格 > 抵免／免修 > 修課中 > 計畫"]
    F --> G["依 precedence 歸池<br/>套 pool.max、perCourseCreditsMax、caps"]
    G --> H["計算各節點<br/>total／pool／credits／courseSet／status"]
    H --> I{"credits 節點 notMet<br/>且有未分類紀錄？"}
    I -->|是| J["該節點改為 unknown"]
    I -->|否| K["保留計算結果"]
    J --> L["套用個人覆蓋<br/>再往上重算 and／or"]
    K --> L
    L --> M{"任一必要節點 notMet？"}
    M -->|是| N1["overall = incomplete"]
    M -->|否| O{"有 unknown 或未解衝突？"}
    O -->|是| N2["overall = unconfirmed"]
    O -->|否| N3["overall = complete"]
    N1 --> R["回傳 requirements／gap／trace<br/>＋ versionId、dataSyncedAt"]
    N2 --> R
    N3 --> R
```

**演算法複雜度**：O(R×P＋R×C)，R≤300、P≤6、C≤10，單次檢核遠低於 1 毫秒；效能瓶頸會在資料庫與 AIS，不在引擎。

**決定性**：紀錄先依 `courseCode` 排序才歸池；不依賴物件鍵序或時間，因此同一輸入必得同一份 trace（NFR-01）。

### 3.6 規則發布流程

```mermaid
stateDiagram-v2
    [*] --> draft : 建立草稿（人工或 AI 初稿）
    draft --> validating : 送出結構驗證
    validating --> draft : 驗證失敗（列出條文／節點／selector）
    validating --> testing : 結構通過
    testing --> draft : 案例未全過
    state "in-review" as inReview
    testing --> inReview : 案例全過，送審
    inReview --> draft : 退回（必填原因）
    inReview --> approved : 系所管理員核准
    approved --> published : 具發布權者發布
    published --> superseded : 新版本發布
    superseded --> [*]

    note right of draft
        學生端看不到，可自由修改
    end note
    note right of published
        不可原地修改；content_hash 固定
        proxy=true 代表未經系所審核
    end note
```

```mermaid
sequenceDiagram
    autonumber
    actor M as 系所管理員
    participant UI as 管理端
    participant API as Planner API
    participant V as Validator／TestRunner
    participant DB as PostgreSQL
    participant S as 學生端

    M->>UI: 編輯草稿（form-first，JSON fallback）
    UI->>API: PUT /api/admin/rules/{versionId}
    API->>API: 驗權限（主體＋動作＋系所）
    API->>DB: 寫 payload（僅 draft）
    API-->>UI: 200
    M->>UI: 送出驗證與測試
    UI->>API: POST …/validate、…/test
    API->>V: 結構驗證 ＋ 案例
    V-->>API: 錯誤清單或全數通過
    API->>DB: 寫 test_runs、review_records
    API-->>UI: 200（未過則停在 draft）
    M->>UI: 送審
    UI->>API: POST …/submit
    API->>DB: status = in-review
    M->>UI: 核准並發布
    UI->>API: POST …/approve、…/publish
    API->>API: 重新驗權限（不信任前端）
    API->>DB: 交易內寫 published ＋ superseded ＋ review_records
    API-->>S: 下次檢核讀到新 versionId
```

**四條不可協商的規則**

1. `draft` 不得供學生端使用；學生永遠讀 `published`。
2. 三道關卡（結構驗證、測試案例、審核）任一未過都不能發布。
3. `published` 不可原地修改；修改＝從目前版本複製成新 `draft`。
4. 發布當下後端重驗權限，並把結果寫入稽核（含 `contentHash`、`actorDeptScope`）。

### 3.7 CSV 匯入流程（I2 新增）

```mermaid
flowchart TD
    A["學生選檔<br/>courseCode,courseName,credits,category,status,term"] --> B["瀏覽器端解析<br/>UTF-8、逗號、引號"]
    B --> C{"標頭六欄齊全？"}
    C -->|否| E1["整檔拒絕<br/>指出缺少的欄位"]
    C -->|是| D["逐列驗證<br/>學分 ≥ 0、狀態列舉、學期格式"]
    D --> E{"有任何一列錯誤？"}
    E -->|是| E2["顯示逐列錯誤<br/>不匯入任何一列"]
    E -->|否| F["預覽：新增／覆蓋／重複"]
    F --> G{"學生確認？"}
    G -->|否| X["取消，不改資料"]
    G -->|是| H["逐筆寫 student_overrides<br/>record_key = manual:uuid 或既有鍵"]
    H --> I["重新檢核＋更新待確認筆數"]
    I --> J["顯示：匯入 N 筆、影響 M 個條件"]
```

| 規則 | 說明 |
| --- | --- |
| 全有或全無 | 只要有一列不合法，整檔不匯入；避免「匯了一半」的資料讓學生誤判 |
| 不猜欄位 | I2 固定六欄；欄位對應精靈列 nice-to-have（cut line 第 1 項） |
| 不重複計分 | 同 `courseCode` 已存在時，預設「覆蓋個人修正」而非新增第二列 |
| 可回溯 | 個人新增用 `manual:<uuid>`，可刪除；原始紀錄只能排除或恢復 |

### 3.8 待確認隊列與個人修正

```mermaid
flowchart LR
    A["紀錄頁 tabs<br/>全部／待確認／已修正／個人新增"] --> B{"要做什麼？"}
    B -->|分類不對| C["修正 category／tags"]
    B -->|學分不對| D["修正 credits"]
    B -->|狀態不對| E["修正 status"]
    B -->|這筆不算| F["排除（保留 AIS 快照）"]
    B -->|還原| G["恢復原始值"]
    C --> H["寫 student_overrides<br/>（field, value, updated_at）"]
    D --> H
    E --> H
    F --> H
    G --> I["刪除該欄位的 override"]
    H --> J["重新載入進度<br/>顯示影響的條件數"]
    I --> J
```

**邊界**：`student_records` 保留 AIS 原始快照；修正只寫 `student_overrides`。因此「恢復」是刪一列，不需要歷史表；`previous_raw` 只保留上一次同步，供「原始值已更新」比較。

### 3.9 規劃與 what-if

```mermaid
sequenceDiagram
    autonumber
    actor U as 學生
    participant P as 規劃頁
    participant A as Planner API
    participant C as CourseQuery
    participant E as Evaluator
    participant DB as PostgreSQL

    U->>P: 選學期（115-1）＋輸入關鍵字
    P->>A: GET /api/courses?term=115-1&q=…
    A->>C: 查 courses ＋ offerings
    C-->>A: 課名、學分、開課、時段、先修
    A-->>P: 分頁結果（標 offered／historical／unknown）
    U->>P: 加入課程
    P->>P: 檢查：已修過？同課重複？有班別時間？
    P->>A: PUT /api/me/plan（整份取代）
    A->>DB: on conflict 更新；刪除不在新清單的列
    A-->>P: 200 計畫快照
    P->>A: GET /api/me/progress?scenario=planned&planTerm=115-1
    A->>DB: 讀 student_plans ＋ student_records
    A->>A: 計畫列 → status=planned 暫存紀錄
    A->>E: evaluate(bundle, records＋planned)
    E-->>A: 結果與 trace（含缺口變化）
    A-->>P: planned 結果（不寫回紀錄）
    P-->>U: 總學分前後、缺口收斂、風險數、儲存
```

| 風險標示 | 判定 | 文案 |
| --- | --- | --- |
| 已修過 | 同 `courseCode` 已有及格紀錄 | 「此課已修過，加入計畫不會重複計分」 |
| 重複加入 | 同課程同班別已在計畫 | 阻止加入 |
| 先修 | `course_prerequisites.confidence = parsed` 且課號未完成 | 「已知先修未滿足」；`text-only` 顯示原文並標「先修未驗證」 |
| 開課 | 該學期無 offering | `offering = historical／unknown`；不寫「無衝堂」 |
| 衝堂 | 同時段 `meeting_slots` 重疊 | 「可能衝堂」；缺時段顯示「未驗證」 |

### 3.10 例外處理總表

| 例外 | 流程落點 | 處理 | 使用者可見結果 |
| --- | --- | --- | --- |
| AIS 驗證碼過期 | 3.3 | `SYNC_EXPIRED`；清 pending | 重新開始同步 |
| 同步中重複請求 | 3.3 | `SYNC_ALREADY_RUNNING` | 「已有同步在進行」 |
| 學號與帳號不符 | 3.3 | `AIS_STUDENT_IDENTITY_MISMATCH`，不重試 | 「請確認帳號」 |
| 規則包結構錯誤 | 3.6 | `RULE_VALIDATION_FAILED`＋逐條錯誤 | 停在 draft，指出條文／節點 |
| 測試案例未過 | 3.6 | `RULE_TEST_FAILED` | 顯示失敗案例，無送審按鈕 |
| 對已發布版本送 PUT | 3.6 | `RULE_VERSION_IMMUTABLE` | 「請建立新草稿」 |
| CSV 有壞列 | 3.7 | 整檔拒絕 | 逐列錯誤，原資料不動 |
| 計畫含目錄外課程 | 3.9 | 422 | 不寫入，提示「目錄未收錄」 |
| 未解衝突存在 | 3.5 | `overall = unconfirmed` | 「尚有條件待確認」＋衝突來源 |

> **詳細設計**：狀態機與稽核欄位的完整版見 repo 的 `docs/design/system-design.md` §7；錯誤碼與 HTTP 對照見附錄 A。

---

## <span id="ch4">4. 使用者畫面設計 (User Interface Design)</span>

### 4.1 設計立場與資訊架構

產品定位是**參考規劃器**，所以畫面的第一句話永遠是「還缺什麼、下一步做什麼」，而不是把所有條件等權重列出。全站固定標示「參考用，非官方畢業審核」。

```mermaid
flowchart TB
    Root["NTOUER Academic Planner"] --> S["學生端"]
    Root --> M["管理端"]
    Root --> X["維運"]
    S --> S1["/ 畢業進度（Dashboard）"]
    S --> S2["/records 修課紀錄"]
    S --> S3["/plan 修課規劃"]
    S1 --> S1a["RequirementDrawer<br/>條件詳情／手動設定"]
    S2 --> S2a["RecordDrawer<br/>原始 vs 有效"]
    S2 --> S2b["ImportWizard<br/>CSV 匯入"]
    S3 --> S3a["WhatIfSummary<br/>缺口收斂"]
    M --> M1["/admin 規則包總覽"]
    M --> M2["/admin/validate 草稿編輯＋驗證"]
    M --> M3["/admin/review 審核＋發布＋稽核"]
    X --> X1["/healthz"]
```

| 裝置 | 導覽 | 版面 |
| --- | --- | --- |
| 桌機（≥1150px） | 頂部品牌＋學生三入口；管理端左側欄 | 進度頁單欄、規劃頁雙欄（搜尋／計畫） |
| 平板（900–1150px） | 同上 | 規劃頁改上下堆疊 |
| 手機（≤580px / 390×844） | 底部三個主入口；管理端頂部下拉 | 表格改卡片；drawer 全頁；what-if 摘要 sticky |

### 4.2 學生端三頁

**`/` 畢業進度**

| 區塊 | 內容 | 空／錯狀態 |
| --- | --- | --- |
| `StatusBar` | 資料時間、規則版本、待確認筆數、未解衝突、「參考用」 | loading 用同尺寸 skeleton；error 顯示重試 |
| `OverallSummary` | 整體狀態、總學分／門檻、尚缺學分、已達成條件數 | 無資料顯示「尚未同步 → 同步 AIS」 |
| `GapPriority` | 依影響排序的 top 3 缺口，每項有「找課補缺」 | 沒有缺口顯示「目前沒有已知缺口」 |
| `RequirementGroup` | 學分池／指定必修／共同教育／非學分，可收合，標題顯示 `x/y` | 群組內空顯示「此群組沒有條件」 |
| `RequirementCard` | 狀態 pill、學分進度、缺額、下一步 CTA | — |
| `RequirementDrawer` | 門檻、採計／排除、來源條文、手動設定 | 儲存中／失敗可重試 |
| `TracePanel` | 全部採計與排除明細（收合） | 沒有 trace 則隱藏 |

排序：`required notMet → required unknown → optional notMet → optional unknown → met`，同狀態內 gap 由大到小。

**`/records` 修課紀錄**

- 摘要列：來源比例（AIS／手動／種子）、待確認數、最後同步時間。
- Tabs：全部／待確認／已修正／個人新增；「待確認」只收 `category=unknown` 或分類原因未定者。
- 工具列：搜尋、狀態篩選、CSV 匯入、新增個人紀錄。
- 桌機表格／手機卡片：課名、課號、學分、分類、狀態、來源、影響條件數。
- `RecordDrawer`：原始／有效對照、修正表單、恢復原始值、關聯條件。

**`/plan` 修課規劃**

- `TermSelector`：目前／未來學期，可新增（文字輸入 `115-1`）。
- 桌機雙欄：左 `CourseSearch`（課名／課號／系所／選別／領域／學分／本學期開課），右 `PlanList`。
- 手機：先搜尋，加入後切到清單，底部 sticky `WhatIfSummary`。
- `PlanItem`：課名、學分、班別、風險 badge（先修／開課／衝堂／已修）、移除。
- `WhatIfSummary`：總學分前後、缺口收斂（每個 requirement 的 before→after）、風險數、儲存。
- `RiskNotice`：沒有班別時間時寫「未驗證」，**不寫「無衝堂」**。

### 4.3 管理端三頁

| 頁面 | 第一屏要回答的問題 | 主要區塊 |
| --- | --- | --- |
| `/admin` | 「有什麼需要我處理？」 | 待處理（待送審、待核准、驗證失敗、草稿閒置＞3 天）、規則包卡（bundleId、最新版本、狀態、主要動作） |
| `/admin/validate` | 「這條規則改了什麼、能不能送？」 | 左章節（基本資料／條件樹／採計池與上限／來源與條文／測試案例）、中央表單、右側即時摘要與錯誤、上方 sticky 動作列、JSON fallback tab |
| `/admin/review` | 「這版能不能發、發了影響誰？」 | 分區 diff（條件／池／上限／來源／條文）、影響摘要、發布前檢查清單、發布確認、稽核時間軸 |

編輯器表單欄位（每個節點）：`id`、名稱、`kind`、`clauseId`、`required`、`min`、`poolId`、`selectors`／`courses`、`mode`、`statusKey`。`and`／`or` 可新增／刪除／排序子節點。

### 4.4 Design tokens（摘要）

語意命名，頁面不得直接使用顏色名稱；沿用白底、藍色主色、細灰框、3–4px 圓角。

| 群組 | 代表 token | 值／規則 |
| --- | --- | --- |
| 表面 | `--color-bg`、`--color-surface`、`--color-surface-alt` | `#ffffff`／`#ffffff`／`#f7f8fa` |
| 文字 | `--color-text`、`--color-text-muted`、`--color-text-inverse` | `#2b2f33`／`#6b7480`／`#ffffff` |
| 主色 | `--color-primary`、`--color-primary-hover`、`--color-primary-tint` | `#4a6fa5`／`#3d5f90`／`#e8eef7` |
| 狀態 | `--state-met-fg/bg`、`--state-unmet-fg/bg`、`--state-unknown-fg/bg` | 文字＋底色成對，不得只靠顏色 |
| 間距 | `--space-1`～`--space-10` | 4px 級距 |
| 字級 | `--fs-xs` 13px … `--fs-display` 34px | 內文 15px、行高 1.6 |
| 動態 | `--motion-fast` 120ms、`--motion-base` 180ms | `prefers-reduced-motion` 全關 |

**硬規則**：數字用 `tabular-nums`；內文最小 13px；觸控目標 ≥44×44；對比 ≥4.5:1；焦點環 2px＋offset 2px；不得移除 outline 而不補替代。

### 4.5 元件與四種狀態

| 類別 | 元件 |
| --- | --- |
| 既有／整理 | `AppShell`、`AdminShell`、`Alert`、`EmptyState`、`Skeleton`、`ErrorState`、`Icon`、`ProfileForm`、`SyncDialog`、`DemoIdentitySwitch` |
| 進度 | `StatusBar`、`OverallSummary`、`GapPriority`、`RequirementGroup`、`RequirementCard`、`RequirementDrawer` |
| 紀錄 | `RecordsSummary`、`RecordToolbar`、`RecordTable`／`RecordCard`、`RecordDrawer`、`ImportWizard` |
| 規劃 | `TermSelector`、`CourseSearch`、`PlanList`、`PlanItem`、`WhatIfSummary`、`RiskBadge` |
| 管理 | `FormSection`、`SelectorEditor`、`NodeEditor`、`AllocationEditor`、`SourceEditor`、`DiffView`、`ImpactSummary`、`ApprovalChecklist` |
| 回饋 | `Toast`、`LiveRegion` |

| 狀態 | 規格 | 反例（不可接受） |
| --- | --- | --- |
| Loading | 骨架與實際版面同尺寸 | 全頁 spinner 蓋住版面 |
| Empty | 圖示＋標題＋原因＋下一步 | 只寫「無資料」 |
| Error | 錯誤碼、可讀訊息、`requestId`、重試 | 顯示 stack 或英文例外 |
| 無權限 | 說明角色與需要的權限、返回入口 | 顯示空白頁或別人的資料 |

非同步儲存：儲存中按鈕 disabled＋「儲存中…」；成功用 `aria-live="polite"` 宣告；失敗保留輸入並提供重試。

### 4.6 無障礙與響應式

- 目標：WCAG 2.1 AA 的實務子集；所有互動元素可用鍵盤操作，Tab 順序符合視覺順序。
- 對話框／drawer：focus trap、`Esc` 關閉、關閉後焦點回原元素。
- 表單：`label` 對應、錯誤以 `aria-describedby` 連結、必填以文字說明。
- 表格：`caption`、`th scope`；手機改卡片時保留欄位標籤。
- 狀態 pill：文字＋顏色＋形狀；不得只靠紅／綠。
- 進度條：提供文字替代（`aria-hidden` 視覺條＋可讀文字）。
- 斷點：`1150px`、`900px`、`580px`；驗收尺寸 `1366×768`、`390×844`，核心流程不得橫向溢位。

### 4.7 關鍵畫面（低擬真）

下列為五個主要畫面的區塊配置。repo 內另有高擬真線稿 PNG（11 張），HackMD 版以文字骨架呈現，確保不依賴本機圖片；若需附圖，清單見 SDD 附錄 C 與 SRS 文末。

**畫面 1：畢業進度 `/`（桌機）**

```text
【狀態列】NTOUER 學術規劃器 ｜ 畢業進度 ｜ 修課紀錄 ｜ 修課規劃 ｜ 登入者
          資料時間 2026/11/18 ｜ 規則 cse-113-day@4 ｜ 待確認 3 ｜ 未解衝突 1
          參考用，非官方畢業審核
────────────────────────────────────────────────────────────
【整體摘要】 尚有條件待確認    總學分 135／135    尚缺 0    已達成 15／19
【情境切換】 (●) 已完成   ( ) 含修課中   ( ) 規劃中（需先存計畫）
【優先處理】
  1. 系內選修 46        缺 6      [找課補缺]
  2. 英文門檻           待確認    [手動設定]
  3. 博雅跨域永續 2     缺 2      [找課補缺]
【條件群組】▾ 學分池 5/6   ▸ 指定必修 12/18   ▸ 共同教育 4/6   ▸ 非學分 2/3
  系內選修 40/46   未達標   缺 6   [詳情]
  核心選修 12/12   已達標
【採計明細】▸ 全部採計與排除（trace 87 筆）
```

**畫面 2：條件詳情 drawer（桌機右側）**

```text
【標題】系內選修 46                                  [關閉]
【狀態】未達標 ｜ 40／46 ｜ 缺 6
【來源】113 修業規定 頁 2 第 3 條
【版本】cse-113-day@4（已發布，未經系所審核）
【已採計 12 門】資料結構 3 ｜ 演算法 3 ｜ …
【被排除】外系選修 3（非系內）
【手動設定】( ) 已達標  ( ) 未達標  (●) 採用系統判斷
          [儲存]  [恢復系統判斷]
```

**畫面 3：修課紀錄＋CSV 匯入 `/records`**

```text
【摘要】AIS 47 ｜ 手動 5 ｜ 待確認 3 ｜ 最後同步 2026/11/17 21:04
【Tabs】[全部] [待確認 3] [已修正 2] [個人新增 5]
【工具列】搜尋課名／課號    狀態▾    [匯入 CSV]   [＋新增個人紀錄]
────────────────────────────────────────────────────────────
課名              課號           學分  分類     狀態     來源   影響條件
資料結構          B5702M57       3     系內     已及格   AIS    4
英文(大一英文)    B9…            2     unknown  待確認   AIS    3   [修正]
專題(一)          manual:9f…     1     系內     修課中   手動   2
────────────────────────────────────────────────────────────
【匯入精靈】① 選檔 → ② 欄位預覽 → ③ 逐列錯誤 → ④ 確認匯入
```

**畫面 4：修課規劃 `/plan`（what-if）**

```text
【標題】修課規劃    學期 [115-1 ▾]  [新增學期]        參考用，非官方畢業審核
────────────────────────────────────────────────────────────
【左：課程搜尋】                      【右：115-1 計畫（4 門／10 學分）】
搜尋 [資料結構______]                 資料結構 3    [已修過]        [移除]
系所▾  選別▾  領域▾  □本學期開課      作業系統 3    [先修未驗證]    [移除]
                                      計算機網路 3  [可能衝堂]      [移除]
資料結構 B5702M57  3 學分             專題(二) 1    [未驗證]        [移除]
作業系統 B5703M11  3 學分  [加入]    ──────────────────────────────
計算機網路 B5704M22 3 學分  [加入]    總學分 135 → 145    缺口 3 → 1
                                      風險 2              [儲存計畫]
```

**畫面 5：管理端編輯與審核 `/admin/validate`・`/admin/review`**

```text
【動作列】規則 cse-113-day@5（draft） [儲存草稿] [驗證] [測試] [送審]
────────────────────────────────────────────────────────────
【左：章節】      【中央：條件節點 R06】        【右：摘要】
基本資料          名稱  系內選修 46              條件 19 ｜ 池 3
條件樹 ●          kind  [credits ▾]              上限 6 ｜ 未對應 0
採計池與上限      clauseId [C06 ▾]  必要 [v]     驗證：通過
來源與條文        selectors [tag:inner]          測試：27/27
測試案例          min [46]   pool [inner ▾]      注意：未解衝突 X01
JSON fallback     [+ 新增子節點]
────────────────────────────────────────────────────────────
【審核】條件 +2 ~1 −1 ｜ 影響 3 個 requirement ｜ [v] 已看過差異
        [核准]  [退回（必填原因）]  [發布]
        發布後舊版標 superseded；proxy 版本標「未經系所審核」
```


### 4.8 文案規則

| 情境 | 寫法 | 不寫 |
| --- | --- | --- |
| 未知 | 「尚未確認」 | 「無」、「已符合」 |
| 缺資料 | 「未驗證」 | 「沒有先修」、「無衝堂」 |
| 同步失敗 | 「保留前次資料，這次沒有更新」 | 「同步失敗」（無後果說明） |
| 規劃 | 「不保證開課、選課資格、衝堂或畢業審核結果」 | 「最佳課表」 |
| 發布 | 「發布後學生端會改用新版本；舊版保留為 superseded」 | 「已上線」 |
| 全站 | 「參考用，非官方畢業審核」 | 「畢業檢核通過」 |

> **詳細設計**：完整 token CSS、元件清單、四態驗收與 a11y 檢查表見附錄 C；原始規格在 repo 的 `docs/design/ui-ux-spec-v2.md`（v1 線稿與歷史段落保留在 `ui-ux-spec.md`）。

---

## <span id="ch5">5. 資料設計 (Data Design)</span>

### 5.1 設計原則與命名

| 項目 | 慣例 | 理由 |
| --- | --- | --- |
| 表名／欄位 | `snake_case`、複數表名 | 與 SQL 一致，避免引號大小寫 |
| 時間 | 一律 `timestamptz`，存 UTC，顯示轉 Asia/Taipei | 伺服器與使用者時區不同 |
| 學分 | `numeric(4,1)` 且 `>= 0` | 保留 0.5 學分空間 |
| 主鍵 | 業務識別碼用 `text`（如 `cse-113-day@3`），其餘 `uuid` | 版本號要能原樣出現在 API 與稽核 |
| 規則內容 | `jsonb`，不拆成節點表 | `payload` 是真相，投影表可重建（ADR-0002） |
| 列舉 | `text` ＋ `CHECK`，不用 PG `ENUM` | 加值不必 `ALTER TYPE` |
| 刪除 | 業務資料不做硬刪除（`revoked_at`、`superseded`） | FR-18：已發布版本與稽核不得刪改 |

### 5.2 ER 圖

```mermaid
erDiagram
    departments ||--o{ department_admins : "指派"
    departments ||--o{ rule_bundles : "擁有"
    users ||--o{ department_admins : "被指派"
    users ||--o{ sessions : "登入"
    users ||--o{ student_records : "修課快照"
    users ||--o{ student_overrides : "個人修正"
    users ||--o{ student_condition_overrides : "條件覆蓋"
    users ||--o{ student_plans : "修課計畫"
    users ||--o{ student_sync_state : "同步狀態"
    users ||--o{ review_records : "操作"
    rule_bundles ||--o{ rule_versions : "版本"
    rule_bundles ||--o{ student_condition_overrides : "適用"
    rule_versions ||--o{ rule_sources : "來源卡"
    rule_versions ||--o{ rule_clauses : "條文卡"
    rule_versions ||--o{ review_records : "稽核"
    rule_versions ||--o{ test_runs : "測試證據"
    rule_sources ||--o{ rule_clauses : "引用"
    courses ||--o{ course_offerings : "開課"
    courses ||--o{ course_prerequisites : "先修"
    courses ||--o{ course_aliases : "別名"
    courses ||--o{ student_plans : "被引用"
```

**三個刻意的設計**

1. **`rule_versions` 是版本的根**：來源、條文、稽核、測試證據都掛在版本上；刪版本等於刪證據，所以版本不可刪。
2. **`student_condition_overrides` 掛 `bundle_id` 而不是 `version_id`**：個人覆蓋要跨版本延續（TC-20），換版時才判斷哪些覆蓋還能沿用。
3. **`sessions` 獨立一張表**：簽章式 cookie 無法「立刻撤銷」，工作階段必須落在資料庫。

### 5.3 核心資料表

| 表 | 主鍵 | 關鍵欄位 | 用途 |
| --- | --- | --- | --- |
| `users` | `user_id` uuid | `google_sub` uq、`role`、`dept_id`、`entry_year`、`program` | 身分與學籍（決定適用規則包） |
| `departments` | `dept_id` text | `name`、`college`、`active` | 系所清單；`dept_id` 進 `bundleId`，不可改名 |
| `department_admins` | (dept, user) | `granted_*`、`revoked_at` | 系所管理員指派；有效列數決定發布權 |
| `sessions` | `token_hash` | `user_id`、`expires_at`、`revoked_at` | 後端工作階段，只存 hash |
| `rule_bundles` | `bundle_id` | `dept_id`、`entry_year`、`program` | 規則包身分（系所×年度×學制唯一） |
| `rule_versions` | `version_id` | `version_no`、`status`、`payload` jsonb、`content_hash`、`proxy` | 版本與內容；發布後不可變 |
| `rule_sources` | (version, source) | `title`、`url`、`locator`、`sha256` | 來源卡投影 |
| `rule_clauses` | (version, clause) | `source_id`、`locator`、`text`、`reading`、`status` | 條文卡投影；條件節點只能引用它 |
| `review_records` | `record_id` | `action`、`actor_role`、`actor_dept_scope`、`content_hash`、`diff_from` | 稽核；只增不改 |
| `test_runs` | `run_id` | `suite`、`passed`、`failed`、`detail` | 送審前置證據 |
| `student_records` | (user, `record_key`) | `course_code`、`credits`、`category`、`status`、`tags`、`owner`、`raw`、`previous_raw` | AIS 原始快照；selector 的輸入 |
| `student_overrides` | (user, record, field) | `value`、`updated_at` | 個人修正；`record_key` 不設 FK 以支援新增 |
| `student_condition_overrides` | (user, bundle, requirement) | `state`、`updated_at` | 條件覆蓋；只作用在節點結果 |
| `student_plans` | (user, term, course, section) | `sort`、`course_name`、`credits`、`category`、`source` | 單一學期計畫快照 |
| `student_sync_state` | `user_id` | `last_success_at`、`last_attempt_at`、`last_result` | 同步時間不能從紀錄推 |
| `courses` | `course_code` | 課名、學分、系所、選別、領域、先修原文、`source_pkno` | bounded catalog |
| `course_offerings` | `offering_id` | `course_code`、`term`、`section`、`meeting_slots` jsonb、`schedule_status` | 開課與時段 |
| `course_prerequisites` | `course_code` | 原文、`prerequisite_codes`、`confidence` | 先修：只有 parsed 才敢判斷 |
| `course_aliases` | (ais, canonical) | 課名、`reason`、`source` | 課號正規化（上下冊、舊課號） |
| `course_catalog_sync_state` | `scope` | `last_result`、`coverage`、`warnings` | 匯入覆蓋率與失敗，不假裝完整 |

完整欄位（型別、NULL、預設、約束、索引理由）見附錄 B；owner 文件是 repo 的 `docs/design/database-design.md`。

### 5.4 規則包 JSON 結構

規則包是「來源 → 條文 → 條件節點」三層，外加採計配置與衝突。以下為節錄（完整 schema 見附錄 D）：

```jsonc
{
  "schemaVersion": "1.0",
  "bundleId": "cse-113-day",
  "deptId": "cse",
  "entryYear": 113,
  "program": "day",
  "sources": [
    { "sourceId": "S113-03", "title": "113 學年度資工系修業規定",
      "url": "https://cse.ntou.edu.tw/…", "locator": "頁 1–3",
      "retrievedAt": "2026-10-14", "sha256": "…" }
  ],
  "clauses": [
    { "clauseId": "C06", "sourceId": "S113-03", "locator": "頁 2 第 3 條",
      "text": "系內選修至少 46 學分…", "reading": "本系開設的選修課合計至少 46 學分",
      "status": "verified" }
  ],
  "requirements": [
    { "id": "R01", "type": "total", "min": 135, "clauseId": "C01", "required": true },
    { "id": "R06", "type": "credits", "selectors": ["tag:inner"], "min": 46,
      "clauseId": "C06", "required": true },
    { "id": "R15", "type": "status", "statusKey": "englishThreshold",
      "clauseId": "C15", "required": true }
  ],
  "allocation": {
    "totalMin": 135,
    "precedence": ["ce", "req", "inner", "outside"],
    "pools": [
      { "poolId": "inner", "min": 46, "max": 57, "selectors": ["tag:inner"] }
    ],
    "caps": [
      { "capId": "CAP-COLLEGE", "selectors": ["tag:collegeNonProgram"],
        "max": 6, "clauseId": "C03" }
    ]
  },
  "conflicts": [
    { "id": "X01", "clauseIds": ["C29", "C29b"],
      "description": "電子商務學程採計：四門排除 vs 八門白名單",
      "resolution": null }
  ]
}
```

**為什麼不拆成節點表**：一份版本要能以單一快照原子寫入並算出 `content_hash`；六型節點＋AND／OR 若正規化會變成深層 join 與頻繁遷移（ADR-0001／0002）。

### 5.5 索引與約束

| 索引／約束 | 對應查詢 | 為什麼需要 |
| --- | --- | --- |
| `users (google_sub) unique` | 每次登入 | 最高頻路徑，必須等值索引 |
| `department_admins (user_id) where revoked_at is null` | 每次請求驗權限 | 授權檢查在每個需登入請求上 |
| `rule_versions (bundle_id, version_no desc) where status='published'` | 取最新已發布版 | 每次檢核的前置查詢；部分索引只掃已發布 |
| `rule_clauses (version_id, source_id)` | 條件→條文→來源 | FR-18 的追溯路徑 |
| `review_records (version_id, at)` | 稽核時間軸 | 稽核頁主要查詢 |
| `student_records (user_id, course_code)` | 同課多筆、去重 | 引擎輸入前整理 |
| `student_plans (user_id, term, sort)` | 讀計畫 | 主鍵不含 `sort` |
| `courses lower(course_name_zh)`、`(department, requirement_kind)` | 課程搜尋與篩選 | bounded catalog 的兩個主查詢 |
| `course_offerings (course_code, term)`、`(term, department)` | 詳情與規劃 | 只查目標學期 |
| 刻意不建：`payload` GIN、條文全文索引、`student_records (course_name)` | — | 沒有對應查詢；建了只拖慢發布 |

**不可變性（trigger 強制）**：`review_records`／`test_runs` 拒絕 UPDATE／DELETE；`rule_versions` 進入 `published`／`superseded` 後拒絕改 `payload`、`content_hash`、`version_no`、`bundle_id`，拒絕 DELETE；來源與條文隨未發布版本重建。

### 5.6 遷移順序

`node-pg-migrate` ＋ 純 SQL，檔案在 `db/migrations/`，每檔一件事，向前修復優先（ADR-0004）。

| 階段 | 範圍 | 代表檔案 |
| --- | --- | --- |
| 0001–0004 | 系所、使用者、工作階段、管理員指派 | `create-departments` … `create-department-admins` |
| 0005–0010 | 規則包、版本、來源、條文、稽核、測試證據 | `create-rule-bundles` … `create-test-runs` |
| 0011–0015 | 學生紀錄、修正、條件覆蓋、計畫、同步狀態 | `create-student-*` |
| 0016–0017 | 非唯一索引、不可變性 trigger | `create-indexes`、`create-triggers` |
| 0018–0021 | 條文狀態語意修正、學籍欄位、紀錄分類欄位 | `fix-clause-status` … `add-student-record-classification` |
| 0022–0023 | 課程主檔五表、計畫列快照欄位 | `create-course-catalog`、`extend-student-plans` |

入口腳本 `scripts/docker-entrypoint.sh` 依序：等資料庫 → `db:migrate` →（`SEED_ON_START=1` 時）`db:seed` → 啟動 API。正式環境 `SEED_ON_START` 留空。

### 5.7 Seed、保留與容量

| 類別 | 政策 |
| --- | --- |
| Seed | 只放有事實依據的資料：`cse`／`mmd` 兩系、兩個 bundle、兩份示例 JSON 建成 `@1` 的 **draft**；**不 seed 使用者**（第一位系統管理員由 `BOOTSTRAP_ADMIN_EMAIL` 決定） |
| 規則與稽核 | `rule_versions`（含 superseded）、來源、條文、稽核、測試證據：永久保留 |
| 學生資料 | 紀錄保留現行快照＋一次 `previous_raw`；修正／覆蓋／計畫保留至帳號刪除 |
| 工作階段 | 到期後 30 天清除 |
| 容量 | 一份 payload 40–100 KB；每年每系 2–5 版；1,000 人×300 筆≈30 萬列（60–120 MB）；單一 PG 實例仍有大量餘裕 |

### 5.8 快取

| 層 | 內容 | 失效 |
| --- | --- | --- |
| L0 | 單次請求的紀錄＋修正＋覆蓋 | 請求結束即丟 |
| L1 | 已發布 `payload`（鍵：`version_id`，上限 50、TTL 1 小時） | **不需要失效**：版本不可變，新版本是新鍵 |
| L2 | 無（I2 不引入 Redis） | — |

學生資料與引擎結果**不快取**：前者會被學生自己改，後者單次 <1ms，快取只增加失效邏輯。

> **詳細設計**：欄位級規格、索引理由、遷移與保留政策見附錄 B；owner 文件是 repo 的 `docs/design/database-design.md`。

---

---

## <span id="ch6">6. 類別圖設計 (Class Diagram)</span>

### 6.1 設計說明

類別圖分成四張看：兩張領域模型（變動代表資料庫遷移）、兩張服務與引擎（變動只代表程式模組）：

- **領域模型總圖**：身分、學籍、修課紀錄、個人修正、計畫、課程、規則包、檢核結果。這張圖對應資料庫 schema，變動代表遷移。
- **規則引擎與服務類別圖**：`Evaluator`、`RuleValidator`、`RuleStore`、`TestRunner`、`Authz` 等。這張圖對應程式模組，變動不代表資料庫變更。

特殊角色以 stereotype 表達：`<<table>>`（資料庫表）、`<<module>>`（後端模組）、`<<React>>`（前端元件）、`<<handler>>`（HTTP 路由）、`<<value>>`（不可變輸入／輸出）。

### 6.2 領域模型（一）：身分、學籍與學習資料

```mermaid
classDiagram
    direction TB

    class Department {
        <<table>>
        +string deptId
        +string name
        +bool active
    }
    class DepartmentAdmin {
        <<table>>
        +string deptId
        +uuid userId
        +datetime revokedAt
    }
    class User {
        <<table>>
        +uuid userId
        +string googleSub
        +string role
        +string deptId
        +int entryYear
        +string program
    }
    class StudentProfile {
        <<value>>
        +string deptId
        +int entryYear
        +string program
    }
    class Session {
        <<table>>
        +string tokenHash
        +uuid userId
        +datetime expiresAt
        +datetime revokedAt
    }
    class StudentRecord {
        <<table>>
        +uuid userId
        +string recordKey
        +string courseCode
        +number credits
        +string category
        +string status
        +string[] tags
        +string owner
    }
    class StudentOverride {
        <<table>>
        +uuid userId
        +string recordKey
        +string field
        +string value
    }
    class ConditionOverride {
        <<table>>
        +uuid userId
        +string bundleId
        +string requirementId
        +string state
    }
    class Plan {
        <<value>>
        +uuid userId
        +string term
    }
    class PlanItem {
        <<table>>
        +string courseCode
        +string sectionId
        +int sort
        +number credits
        +string source
    }
    class Course {
        <<table>>
        +string courseCode
        +string courseNameZh
        +number credits
        +string department
    }
    class CourseOffering {
        <<table>>
        +string offeringId
        +string term
        +json meetingSlots
        +string scheduleStatus
    }
    class Prerequisite {
        <<table>>
        +string courseCode
        +string[] prerequisiteCodes
        +string confidence
    }
    class CourseAlias {
        <<table>>
        +string aisCourseCode
        +string canonicalCourseCode
        +string reason
    }
    class RuleBundle {
        <<value>>
        +string bundleId
    }

    Department "1" --> "0..*" DepartmentAdmin : 指派
    User "1" --> "0..*" DepartmentAdmin : 被指派
    User "1" --> "0..1" StudentProfile : 學籍
    User "1" --> "0..*" Session : 登入
    User "1" --> "0..*" StudentRecord : 修課快照
    User "1" --> "0..*" StudentOverride : 個人修正
    User "1" --> "0..*" ConditionOverride : 條件覆蓋
    User "1" --> "0..*" Plan : 修課計畫
    Plan "1" --> "1..*" PlanItem : 包含
    PlanItem "*" --> "1" Course : 引用
    Course "1" --> "0..*" CourseOffering : 開課
    Course "1" --> "0..1" Prerequisite : 先修
    Course "1" --> "0..*" CourseAlias : 別名
    ConditionOverride "*" ..> "1" RuleBundle : bundleId
```

### 6.3 領域模型（二）：規則、版本與檢核結果

```mermaid
classDiagram
    direction TB

    class RuleBundle {
        <<value>>
        +string bundleId
        +string deptId
        +int entryYear
        +string program
    }
    class RuleVersion {
        <<table>>
        +string versionId
        +int versionNo
        +string status
        +string contentHash
        +bool proxy
    }
    class Source {
        <<value>>
        +string sourceId
        +string title
        +string locator
        +string sha256
    }
    class Clause {
        <<value>>
        +string clauseId
        +string sourceId
        +string locator
        +string text
        +string status
    }
    class Allocation {
        <<value>>
        +number totalMin
        +string[] precedence
    }
    class RequirementNode {
        <<value>>
        +string id
        +string type
        +number min
        +string clauseId
        +bool required
    }
    class Pool {
        <<value>>
        +string poolId
        +number min
        +number max
        +number perCourseCreditsMax
    }
    class Cap {
        <<value>>
        +string capId
        +number max
        +string clauseId
    }
    class Conflict {
        <<value>>
        +string id
        +string resolution
    }
    class EvaluationResult {
        <<value>>
        +string versionId
        +string scenario
        +string overall
        +number totalCredits
    }
    class RequirementResult {
        <<value>>
        +string id
        +string state
        +number credits
        +number min
        +number gap
    }
    class TraceEntry {
        <<value>>
        +string courseCode
        +string pool
        +number credits
        +string excludedReason
    }

    RuleBundle "1" --> "1..*" RuleVersion : 版本
    RuleVersion "1" *-- "1..*" Source : 來源卡
    RuleVersion "1" *-- "1..*" Clause : 條文卡
    Source "1" --> "0..*" Clause : 被引用
    RuleVersion "1" *-- "1" Allocation : 採計配置
    RuleVersion "1" *-- "1..*" RequirementNode : 條件節點
    RuleVersion "1" *-- "0..*" Pool : 學分池
    RuleVersion "1" *-- "0..*" Cap : 採計上限
    RuleVersion "1" *-- "0..*" Conflict : 衝突
    RequirementNode "0..1" --> "0..*" RequirementNode : children
    RuleVersion "1" ..> "0..*" EvaluationResult : 被引擎讀取
    EvaluationResult "1" *-- "1..*" RequirementResult : 每個節點
    RequirementResult "0..1" --> "0..*" RequirementResult : and/or 子結果
    EvaluationResult "1" *-- "0..*" TraceEntry : 逐筆採計
```

### 6.4 規則引擎與服務類別圖（一）：路由、授權與儲存

```mermaid
classDiagram
    direction TB

    class ProgressPage {
        <<React>>
        +render()
    }
    class PlanPage {
        <<React>>
        +render()
    }
    class AdminValidatePage {
        <<React>>
        +render()
    }
    class ProgressHandler {
        <<handler>>
        +getProgress(req) Response
    }
    class PlanHandler {
        <<handler>>
        +getPlan(req) Response
        +putPlan(req) Response
    }
    class AdminHandler {
        <<handler>>
        +saveDraft(req) Response
        +validate(req) Response
        +publish(req) Response
    }
    class Authz {
        <<module>>
        +can(actor, action, dept) bool
    }
    class RuleStore {
        <<module>>
        +getPublishedBundle(dept, year, program) RuleBundle
        +getVersion(versionId) RuleVersion
        +saveDraft(versionId, payload) string
        +publish(versionId, actor) void
    }
    class RuleValidator {
        <<module>>
        +validateBundle(input) BundleValidation
    }
    class TestRunner {
        <<module>>
        +runSuite(versionId) TestRun
    }
    class SyncService {
        <<module>>
        +startSync(userId) PendingSync
        +completeSync(syncId, captcha) SyncResult
    }
    class PlanService {
        <<module>>
        +getPlan(userId, term) Plan
        +replacePlan(userId, term, items) Plan
        +toPlannedRecords(plan) CourseRecordInput[]
    }
    class CourseQuery {
        <<module>>
        +search(params) Page
        +getCourse(code) CourseDetail
    }
    class Audit {
        <<module>>
        +record(entry) void
        +diffBundle(a, b) Diff
    }
    class Evaluator {
        <<module>>
        +evaluate(bundle, records, options) EvaluationResult
    }

    ProgressPage --> ProgressHandler : fetch
    PlanPage --> PlanHandler : fetch
    AdminValidatePage --> AdminHandler : fetch
    ProgressHandler --> Authz
    ProgressHandler --> RuleStore
    ProgressHandler --> Evaluator
    ProgressHandler --> PlanService
    PlanHandler --> Authz
    PlanHandler --> PlanService
    AdminHandler --> Authz
    AdminHandler --> RuleStore
    AdminHandler --> RuleValidator
    AdminHandler --> TestRunner
    AdminHandler --> Audit
    TestRunner --> Evaluator
    SyncService --> Authz
    PlanService --> CourseQuery
    PlanService --> Evaluator
    RuleValidator --> RuleStore
```

### 6.5 規則引擎與服務類別圖（二）：Evaluator 內部

```mermaid
classDiagram
    direction LR

    class Evaluator {
        <<module>>
        +evaluate(bundle, records, options) EvaluationResult
        +isEligible(record, scenario) bool
        +parseSelector(selector) Selector
        +combineAnd(states) RequirementState
        +combineOr(states) RequirementState
        -dedupe(records) CourseRecordInput[]
        -allocate(records, allocation) AllocationResult
        -sumWithCaps(entries, caps) number
        -evaluateNode(node, ctx) RequirementResult
    }
    class CourseRecordInput {
        <<value>>
        +string courseCode
        +number credits
        +string category
        +string status
        +string[] tags
        +string owner
        +string classification
    }
    class EvaluationOptions {
        <<value>>
        +string scenario
        +map statuses
        +map overrides
    }
    class Selector {
        <<value>>
        +string kind
        +string value
    }
    class AllocationResult {
        <<value>>
        +Entry[] entries
        +number totalCredits
    }
    class RequirementState {
        <<enumeration>>
        met
        notMet
        unknown
    }

    Evaluator ..> CourseRecordInput : 讀取
    Evaluator ..> EvaluationOptions : 讀取
    Evaluator ..> Selector : 解析
    Evaluator ..> AllocationResult : 歸池結果
    Evaluator ..> RequirementState : 三態
```

> 回傳型別 `EvaluationResult`／`RequirementResult`／`TraceEntry` 定義在 6.3；`Evaluator` 只依賴值物件，不依賴資料庫或 HTTP。

### 6.6 關係與多重性

| 關係 | 多重性 | 實作落點 | 設計理由 |
| --- | --- | --- | --- |
| `User` — `Session` | 1 : 0..* | `sessions.user_id` | 一人可多裝置；登出只撤銷一列 |
| `User` — `StudentRecord` | 1 : 0..* | `(user_id, record_key)` pk | 同步即 upsert，天然去重 |
| `User` — `StudentOverride` | 1 : 0..* | `(user_id, record_key, field)` pk | 一欄一修正，恢復＝刪一列 |
| `User` — `ConditionOverride` | 1 : 0..* | `(user_id, bundle_id, requirement_id)` | 綁 bundle 讓換版可判斷能否沿用 |
| `User` — `Plan` | 1 : 0..* | `student_plans.term` | 一人多學期；I2 每個學期一份 |
| `Plan` — `PlanItem` | 1 : 1..* | `student_plans` 列 | 空計畫＝刪光列，不另建表 |
| `PlanItem` — `Course` | * : 1 | `course_code` | 目錄外課程回 422，不寫入 |
| `Course` — `CourseOffering` | 1 : 0..* | `course_offerings.course_code` | 同學期多班別各自一列 |
| `Course` — `Prerequisite` | 1 : 0..1 | `course_prerequisites.course_code` pk | 一課一份先修原文 |
| `RuleBundle` — `RuleVersion` | 1 : 1..* | `rule_versions.bundle_id` | 每年每系 2–5 版 |
| `RuleVersion` — `Source` | 1 : 1..* | `rule_sources.version_id` | 來源隨版本快照 |
| `RuleVersion` — `Clause` | 1 : 1..* | `rule_clauses.version_id` | 條文隨版本快照 |
| `Source` — `Clause` | 1 : 0..* | `(version_id, source_id)` fk | 同版本內引用，避免跨版錯接 |
| `RuleVersion` — `RequirementNode` | 1 : 1..* | `payload.requirements[]` | 組合（composition）：節點只存在於該版 |
| `RequirementNode` — `RequirementNode` | 0..1 : 0..* | `children[]` | and／or 樹；驗證器擋循環 |
| `EvaluationResult` — `RequirementResult` | 1 : 1..* | 記憶體 | 每次檢核重算，不落地 |
| `EvaluationResult` — `TraceEntry` | 1 : 0..* | 記憶體 | 供「為什麼這門課沒算」 |
| `ConditionOverride` — `RequirementNode` | * : 1 | `requirement_id` | 指向跨版本穩定的節點 ID |

### 6.7 類別職責與不變式

| 類別／模組 | 職責 | 不變式 |
| --- | --- | --- |
| `Evaluator` | 六型節點、池、上限、三態、trace | 純函式；不讀時鐘、不碰資料庫；同輸入同輸出 |
| `RuleValidator` | 結構與參照檢查 | 沒通過不得形成可發布版本；每個節點都要有 `clauseId` |
| `RuleStore` | 版本讀寫與投影 | 只有 `draft` 可寫；`published` 的 `contentHash` 不變 |
| `TestRunner` | 以案例跑引擎 | `failed = 0` 才允許送審 |
| `Authz` | 主體＋動作＋系所 | 每個端點各自驗；不信任前端送來的角色 |
| `SyncService` | AIS 三段式同步 | 失敗不動 `last_success_at`；帳密不落地 |
| `Classifier` | 課名／課號 → 分類 | 對不上就 `unknown`；不猜 |
| `PlanService` | 計畫與 what-if | `planned` 紀錄不寫回 `student_records` |
| `Audit` | 稽核與 diff | 只增不改；`contentHash` 記錄「審的是哪一版」 |


> **詳細設計**：型別定義在 repo 的 `src/engine/ruleEngine.ts`（`RuleBundle`、`RequirementNode`、`EvaluationResult`、`TraceEntry`）；資料表欄位見附錄 B。

---

## <span id="ch7">7. 實作方案 (Implementation Languages and Platforms)</span>

### 7.1 平台與執行環境

| 項目 | 內容 |
| --- | --- |
| 平台 | 獨立 Web 應用（SPA＋HTTP API），桌機與手機瀏覽器 |
| 執行環境 | Linux 容器（`node:22-alpine`）；本機開發為 Windows／macOS＋Docker |
| 瀏覽器 | Chrome／Edge 穩定版（驗收尺寸 1366×768、390×844） |
| 資料庫 | PostgreSQL 16（容器 `postgres:16-alpine`；CI 用 service container） |
| 對外協定 | HTTPS（反向代理或平台終結）；同源單一服務 |
| 檔案／資源 | 無物件儲存；規則包與快照都在資料庫 |

### 7.2 語言、框架與版本

| 層次 | 技術 | 版本（來源） | 用途 |
| --- | --- | --- | --- |
| 前端 | React | 19.3（`package.json`） | 單一 SPA、五個頁面 |
| 前端 | TypeScript | 7.0.2（devDependency） | 型別；`tsc -b` 做建置前檢查 |
| 前端 | Vite | 7.3.7 | dev server、build、proxy |
| 後端 | Node.js | ≥22.12（`engines`）；映像與 CI 用 22.x | HTTP 服務、同步、檢核 |
| 後端 | `node:http`＋自寫路由 | Node 內建 | 不引入 Express／Fastify，路由表集中在 `server/app.ts` |
| 後端 | `pg`（node-postgres） | 8.23 | SQL；**不用 ORM** |
| 後端 | `tsx` | 4.23 | 直接執行 TypeScript（映像也用它啟動） |
| 資料庫 | PostgreSQL | 16 | 唯一持久層 |
| 遷移 | 自寫最小 runner（`scripts/db/migrate.mjs`）＋純 SQL | — | 語意同 ADR-0004 的 `node-pg-migrate` up／down；記錄在 `schema_migrations` |
| 測試 | Vitest | 5.0 | L0 純函式、L1 元件 |
| 測試 | Testing Library／jsdom | 16.3／29 | 畫面行為 |
| E2E | Playwright | 本機安裝（不進 CI） | 登入→同步→進度→發布全流程 |
| 容器 | Docker／Compose | Dockerfile＋`compose.yaml` | 單一映像、非 root、HEALTHCHECK |
| CI | GitHub Actions | `.github/workflows/ci.yml` | `web`／`docs`／`api` 三個 job |

### 7.3 第三方依賴與界線

| 依賴 | 類型 | 為什麼需要 | 界線 |
| --- | --- | --- | --- |
| `react`／`react-dom` | runtime | UI | 不引入 router 或狀態管理框架；`App.tsx` 依 pathname 選頁 |
| `pg` | runtime | PostgreSQL | 所有 SQL 手寫；不用 ORM／query builder |
| `tough-cookie` | runtime | AIS 舊式 cookie 處理 | 只在 adapter 內使用，不外洩到 API 層 |
| `vite`、`@vitejs/plugin-react` | dev | 建置與 HMR | 產出單一 `dist/` |
| `vitest`、`jsdom`、Testing Library | dev | 測試 | L2 用真實 PostgreSQL，需 `docker compose up db` |
| `tsx` | dev／runtime | 執行 TS | 映像額外安裝同版本 `tsx` |
| `@redocly/cli` | CI（npx） | OpenAPI lint | 只讀檔，不需 secrets |
| Google OIDC | 外部服務 | 身分 | 只存 `google_sub`；不存 token |
| AIS | 外部服務 | 修課資料 | 一份部署一份憑證（見 8.3） |

**沒有引入的東西（刻意的）**：ORM、Redis、訊息佇列、前端 router、UI 元件庫、CDN 資源。理由一致：I2 的規模不需要，且每一個都會增加部署與除錯面積。

### 7.4 部署方式

```mermaid
flowchart LR
    DEV["開發者 push / PR"] --> CI["GitHub Actions<br/>web／docs／api"]
    CI -->|綠燈＋1 review| MAIN["main"]
    MAIN --> BUILD["docker compose build"]
    BUILD --> APP["app 容器（:3000）"]
    BUILD --> DB[("db 容器（:5433）")]
    APP --> HEALTH["/healthz"]
    APP --> MIG["entrypoint：等 DB → migrate →（可選）seed → 啟動"]
```

| 步驟 | 指令 | 說明 |
| --- | --- | --- |
| 建置 | `npm run build` | `tsc -b` → `vite build` → client boundary 檢查 |
| 啟動（一鍵） | `docker compose up -d --build` | db 127.0.0.1:5433、app 127.0.0.1:3000 |
| 遷移 | entrypoint 自動，或 `npm run db:migrate` | 純 SQL，記錄 `schema_migrations` |
| Seed | `SEED_ON_START=1` 或 `npm run db:seed` | 正式環境預設 0 |
| 健康檢查 | `curl /healthz` | 內含 `select 1`；DB 掛掉回 503 |
| 開發 | `npm run dev`（5173）＋`npm run start:api`（3000） | `/api`、`/auth` proxy 到 3000 |

**環境變數**（完整清單見 `.env.example`）：`DATABASE_URL`、`SESSION_SECRET`、`GOOGLE_CLIENT_ID`／`GOOGLE_CLIENT_SECRET`／`GOOGLE_REDIRECT_URI`、`AIS_ACCOUNT`／`AIS_PASSWORD`、`AIS_TIMETABLE_YEAR`／`AIS_TIMETABLE_TERM`、`AIS_GRADE_PASSING_SCORE`、`DEV_USER_SUB`、`BOOTSTRAP_ADMIN_EMAIL`、`SEED_ON_START`、`HOST`／`PORT`。

**部署邊界**：I2 交付「可部署產出」（Dockerfile、compose、entrypoint、環境變數清單），**沒有實際主機**，也沒有 CD；「可部署」不等於「已部署」。

### 7.5 CI 與測試

| Job | 內容 | 邊界 |
| --- | --- | --- |
| `web` | `npm ci` → `npm run build` → `npm test` | 不連資料庫、不用 secrets |
| `docs` | spike 27 項 → 文件連結檢查 → 46 條覆蓋對照 → OpenAPI lint | 只讀 repo |
| `api` | GitHub 的 `postgres:16-alpine` service → `db:migrate` → `db:seed` → `test:db` | service container 不是外部服務；仍不用 secrets |

| 層級 | 工具 | 指令 | 現況 |
| --- | --- | --- | --- |
| L0 純函式 | Vitest | `npm test` | 引擎、驗證器、parser |
| L1 元件 | Vitest＋Testing Library | `npm test` | 進度／紀錄／規劃／管理頁 |
| L2 整合 | Vitest＋真實 PG | `npm run test:db` | 權限、交易、遷移 |
| L3 E2E | Playwright | 本機 | 真人登入待驗 |
| M 人工 | 腳本＋人眼 | `verify-rule-coverage`、`catalog:ingest` | 覆蓋清單與資料匯入 |

**停止條件**：`npm test` 紅燈、spike 未達 27 項、文件壞連結、OpenAPI lint 失敗 → 不得合併。

### 7.6 平台與環境限制（誠實清單）

| 限制 | 影響 | 現況／對策 |
| --- | --- | --- |
| 一份部署只有一份 AIS 憑證 | 不能宣稱多人正式上線 | 文件與畫面明示「展示用」；多使用者前改成每人憑證 |
| 沒有正式主機 | 無法驗證 HTTPS／反向代理／備份 | 只交付可部署產出；不以本機結果冒充部署驗收 |
| 課程主檔是 bounded catalog | 搜尋不到未匯入的課 | 只含 115-1 資工／商船；其他顯示「尚未支援」 |
| 先修多為自由文字 | 只能對 parsed 課號宣稱「已知先修」 | `confidence=text-only` 顯示原文並標未驗證 |
| 完整衝堂／週次未建模 | 只能標「可能衝堂／未驗證」 | 不寫「無衝堂」 |
| CI 不跑 E2E 與真人 OIDC | 登入流程只能人工驗 | 保留手動檢查紀錄；I3 再評估 |
| Windows 上 esbuild 暫存檔鎖定 | 本機 build 偶爾 `Access is denied` | 把 `TEMP`／`TMP` 指到工作區；CI（ubuntu）正常 |
| `ubuntu-latest` 會漂移 | 未來 CI 可能因映像改變紅燈 | 必要時鎖 `ubuntu-24.04` |

> **詳細設計**：映像內容、entrypoint 順序、日誌欄位與告警門檻見 repo 的 `docs/design/system-design.md` §15；ADR-0006 記錄部署與 CI 的決策邊界。

---

## <span id="ch8">8. 設計議題 (Design Issue)</span>

本章依「議題／背景／考量方案／決策與理由／後果」記錄十個關鍵取捨。前六個直接影響架構，後四個影響流程與介面。最後一節是 ADR 摘要與未決事項。

### 8.1 議題 1：規則要寫在程式碼，還是變成資料？

- **議題內容**：畢業規則要用程式表達，還是用資料（JSON 規則包）表達？
- **背景**：I1 把三條門檻寫死在 `src/data/testRules.ts`。I2 要支援多系所、多入學年度，且維護者不是工程師。
- **考量方案**：(a) 繼續寫在程式碼；(b) 每種節點開一張關聯表；(c) 規則包 JSON ＋ 發布即凍結。
- **決策與理由**：採 (c)。FR-17 明訂「新增系所不得修改引擎程式碼」；FR-12／18 需要不可變快照與內容雜湊；維護者改資料比改 TypeScript 合理。關聯式建模會變成 EAV 深層 join 與頻繁遷移，且難以表达「整份版本的原子快照」。
- **後果**：好處是三系所共用一支引擎、版本可證明沒被改；代價是 `payload` 重複儲存、diff 要自己算、jsonb 需要投影表輔助、schema 演進要相容。**不是「規則變簡單」，而是把複雜度搬到資料治理**。

### 8.2 議題 2：資料不足時，要當「不符合」還是「不確定」？

- **議題內容**：AIS 成績頁沒有開課系所、抵免認定、英文門檻；分類不出來時，引擎該怎麼判？
- **背景**：若把未分類紀錄當成「不符合 selector」，就會把未知說成缺額，學生會以為自己少修了課（違反 NFR-06）。
- **考量方案**：(a) 未知 → `notMet`（保守但會誤導）；(b) 未知 → 忽略（會過度樂觀）；(c) 三態：`met`／`notMet`／`unknown`，並讓未知擋住「已滿足」。
- **決策與理由**：採 (c)。`credits` 節點算出 `notMet` 且存在「已採計但分類未確認」的紀錄時，改回 `unknown`；`total` 仍計入學分（用 `owner` 兜底），但不會因此宣稱達標。整體結果：有 `notMet` → 未完成；否則有 `unknown` 或未解衝突 → 待確認。
- **後果**：畫面必須清楚區分「缺 6 學分」與「3 筆待確認」；好處是系統不會說謊，代價是學生要多做一步分類修正（用待確認隊列與 CSV 降低摩擦）。

### 8.3 議題 3：AIS 憑證要怎麼管？

- **議題內容**：AIS 需要帳密＋驗證碼，Google 登入與 AIS 登入是兩件事。要為每位使用者保存 AIS 憑證嗎？
- **背景**：AIS 沒有 OAuth；保存多人憑證等於承擔重大個資責任，且驗證碼無法自動化。
- **考量方案**：(a) 每人一組憑證存在資料庫；(b) 每次同步請使用者輸入（不落地）；(c) 單一部署一份憑證，只給展示用。
- **決策與理由**：I2 採 (c)＋(b) 的混合：憑證只放部署環境變數，pending 只存在記憶體（TTL 5 分鐘），登入完成即丟棄；**不進資料庫、日誌、回應、前端儲存**。理由：時間與責任邊界內唯一能誠實交付的作法。
- **後果**：**不能宣稱支援多使用者**；文件與畫面都寫明「一個部署、一份 AIS 憑證」。多使用者前必須改成每人憑證或一次性授權，並補稽核。這是刻意留下的技術債，不是遺漏。

### 8.4 議題 4：UI/UX 只換顏色，還是重做資訊架構？

- **議題內容**：I2 的畫面問題是視覺，還是結構？
- **背景**：heuristic review 發現 19 個條件等權重、缺口被截斷、手動設定藏在 `<details>`、技術詞彙外洩（`CE`／`CAP-HUM`／`pool`）、手機是縮小版、免責與資料時間不顯眼。
- **考量方案**：(a) 只換 token 與配色；(b) 重做 IA＋元件＋四態＋a11y，視覺延續 CampusBook 風格。
- **決策與理由**：採 (b)。把「我還缺什麼、下一步做什麼」放第一屏：StatusBar → OverallSummary → GapPriority → RequirementGroup → Drawer。管理端改 form-first、JSON 只作 fallback。
- **後果**：多了 `StatusBar`／`GapPriority`／`ImportWizard`／`WhatIfSummary` 等元件與一輪改寫；好處是學生能在 390×844 完成主流程，且「未知」與「免責」持續可見。**風險**：重設計吃掉功能時間，因此先定 IA／tokens，再逐頁替換，不動引擎與 API。

### 8.5 議題 5：I2 要交付多少？cut line 怎麼劃？

- **議題內容**：期限內要做完課程查詢、計畫、what-if、表單編輯器、UI 重設計，還是只做核心？
- **背景**：5 人團隊、6 個工作日；原文件把課程查詢與計畫列 I3，但沒有計畫就沒有 what-if，閉環不成立。
- **考量方案**：(a) 照原文件只做進度與紀錄；(b) 把最小子集移入 I2（方案 B）；(c) 全做。
- **決策與理由**：採 (b)：匯入 → 分類（含待確認）→ 進度 → 最小規劃 what-if；管理端編輯 → 驗證 → 送審 → 核准 → 發布。第三系所、完整查詢、多計畫、完整衝堂、AI PDF 留 I3。並事先寫好 cut line（先砍 CSV 欄位對應、第三系所、缺額預填、目錄後台、進階 selector、多計畫）。
- **後果**：文件必須同步改階段標記（SRS v1.1／URD v1.5），不能只改程式；好處是 demo 有完整閉環，代價是 I3 的範圍更清楚也更硬。**不可砍的底線**：AIS／手動匯入、待確認、缺口、單一計畫 what-if、管理員表單＋發布、四態與 a11y。

### 8.6 議題 6：資料庫要不要混用兩種？

- **議題內容**：規則包適合文件式；權限與稽核需要關聯約束。要用一種還是兩種資料庫？
- **背景**：兩類資料形狀差異大：一類需要唯一約束、外鍵、跨表交易；另一類形狀會演進、要整份快照。
- **考量方案**：(a) 純關聯；(b) 純文件式（MongoDB）；(c) PostgreSQL＋jsonb（規則包存 `payload`，其餘正規化）。
- **決策與理由**：採 (c)。同一個資料庫同時滿足嚴格約束與彈性快照；發布可在單一交易完成「寫版本＋展開投影＋寫稽核」；引擎一次查詢拿到整份版本。
- **後果**：多一個必須維運的服務（本機用容器）；`payload` 與投影表可能不一致（用同交易＋可重建處理）；jsonb 沒有型別檢查（每次讀取驗 `schemaVersion` 或跑 validator）；稽核不可變要靠 DB 權限＋trigger 兩層。

### 8.7 議題 7：身分要不要自己管？

- **議題內容**：自建帳密、接校內 SSO，還是用 Google OIDC？
- **背景**：FR-01 要求 Google 登入；自建帳密要處理註冊、重設、外洩通報；校內 SSO 需協商且非既有資源。
- **考量方案**：(a) 自建；(b) 前端存 access token；(c) Google OIDC＋後端工作階段。
- **決策與理由**：採 (c)。授權碼＋PKCE，後端驗 ID token 後才建 session；cookie `HttpOnly`／`Secure`／`SameSite=Lax`，資料庫只存 hash；角色一律後端決定。
- **後果**：沒有密碼就沒有密碼外洩；Google 掛掉時無人能登入（需在錯誤頁說清楚）；`sub` 與學號的對應仍待解決；OIDC secret 只能存在部署環境（不進 CI）。

### 8.8 議題 8：測試要放進 CI 到什麼程度？

- **議題內容**：CI 要不要跑資料庫整合與 E2E？
- **背景**：CI 一旦需要 secrets 或外部服務，fork 就不能跑、紅燈也沒人修；但純函式測試抓不到權限與交易問題。
- **考量方案**：(a) 全部進 CI；(b) 只跑單元＋元件；(c) 單元＋元件＋用 GitHub service container 跑 DB 整合，E2E 留本機。
- **決策與理由**：採 (c)。`web`／`docs`／`api` 三個 job，仍不使用 secrets；`api` 用 `postgres:16-alpine` service container，不是外部服務。E2E 需要真人 Google 登入與 AIS 驗證碼，留本機手動。
- **後果**：CI 綠燈不等於系統可用（不驗登入、不驗部署），必須在報告與 Issue 說清楚。ADR-0006 原寫「兩個 job、不連資料庫」，實作後改為三個 job；**這是 ADR 與實作的偏離，已在此記錄**，後續應回頭修 ADR 或在此註明取代關係。

### 8.9 議題 9：管理端介面要表單還是 JSON？

- **議題內容**：規則包是 JSON，管理端直接編 JSON 最省工，但系所管理員不一定懂 JSON。
- **背景**：I2 初期只有整份 payload 的 JSON 編輯器，錯誤定位粗、對非工程背景的人不友善。
- **考量方案**：(a) 只做 JSON；(b) 只做表單；(c) 表單優先（六型節點＋allocation＋sources／clauses），JSON 作進階 fallback。
- **決策與理由**：採 (c)。常見操作走表單，錯誤定位到欄位；未顯示的進階欄位可切 JSON，儲存前跑同一套 `validateBundle`。
- **後果**：表單無法涵蓋所有 selector 組合（已知限制）；好處是多數管理員不必看到 JSON。風險是兩種介面可能不同步，因此**兩者共用同一個 payload 與同一支驗證器**，不另寫規則。

### 8.10 議題 10：課程主檔要抓多少？抓不到怎麼辦？

- **議題內容**：要建全校完整課程目錄，還是只抓目標系所？
- **背景**：目錄是 HTML、有分頁、明細另開頁；完整抓取耗時且容易失敗。
- **考量方案**：(a) 全校完整目錄；(b) 目標系所 bounded catalog；(c) 不建目錄，只靠 AIS 成績。
- **決策與理由**：採 (b)。以「學年＋學期＋系所」為 partition，記錄覆蓋率；列表成功但明細失敗時保留列表、欄位留 null；先修只有 parser 明確給課號才標 `parsed`。
- **後果**：搜尋不到未匯入的課，畫面必須寫「尚未支援／目錄未收錄」；好處是資料品質可說明、fail-closed 不會造假。**風險**：規則資料仍有錯（R13 重複計入、R07 核心），未修完的條件一律顯示 `unknown`，不假裝 `met`。

### 8.11 ADR 摘要

| 編號 | 決策 | 狀態 | 主要後果 |
| --- | --- | --- | --- |
| ADR-0001 | 規則即資料，`bundleId@versionNo` 發布後不可變 | Accepted | 引擎資料驅動；`payload` 重複儲存；diff 自算 |
| ADR-0002 | PostgreSQL 唯一持久層；規則包存 `payload` jsonb | Accepted | 單一交易發布；需投影表；jsonb 無型別檢查 |
| ADR-0003 | Google OIDC 唯一身分；後端工作階段 | Accepted | 無密碼；Google 依賴；`sub` 對學號待解 |
| ADR-0004 | migration 用 `node-pg-migrate`＋純 SQL | Accepted（實作偏離） | 實際採同語意的最小 runner；需回頭修 ADR |
| ADR-0005 | Vitest 單元／整合；Playwright E2E（不進 CI） | Accepted | CI 快；登入流程靠人工 |
| ADR-0006 | 同源單一服務；CI 不用 secrets；I2 只交付可部署 | Accepted（job 數偏離） | 無 CD；CI 綠燈≠可用 |

### 8.12 未決事項

1. 管理端是否支援「批次匯入多年度規則」，或一次只處理一個年度。
2. 課程等價表（舊課號→新課號）由誰維護、放在哪一層。
3. 系所管理員的離職／交接流程（目前只有指派與移除）。
4. 是否對外開放規則包的唯讀 API，讓其他團隊驗證。
5. 多使用者上線前，AIS 憑證要改成每人憑證或一次性授權；需補相應稽核。
6. ADR-0004 與 ADR-0006 應更新為實作現況（最小 runner、三個 CI job），或在此明訂取代關係。

> **詳細設計**：完整 ADR 見 repo 的 `docs/design/adr/0001`～`0006`；I2 範圍重估與 cut line 見 `docs/requirements/iteration-2-scope-reestimate-2026-11-18.md` §3、§7。

---

---

## <span id="appA">附錄 A：API 規格</span>

本附錄是主文第 2 章的細節版。**owner 文件**：repo 的 `docs/design/api-spec.md` 與 `docs/design/openapi.yaml`（OpenAPI 3.1，14 條 path，機器可讀）；兩者衝突時以 `openapi.yaml` 為準。

### A.1 統一回應 envelope

**成功**

```json
{
  "data": { "…": "端點內容" },
  "meta": {
    "requestId": "b7f3c2a1-4e8d-4f6b-9a1e-2c5d7e9f0a12",
    "ruleVersionId": "cse-113-day@3",
    "generatedAt": "2026-11-16T03:20:41+08:00"
  }
}
```

| 欄位 | 型別 | 必要 | 說明 |
| --- | --- | --- | --- |
| `data` | object | 是 | 空結果給 `{}` 或 `[]`，不得省略 |
| `meta.requestId` | string | 是 | 與 `X-Request-Id` 相同 |
| `meta.ruleVersionId` | string | 否 | 只在結果與規則版本有關時出現 |
| `meta.generatedAt` | string | 是 | 伺服器時間 |

**失敗**

```json
{
  "error": {
    "code": "RULE_VERSION_NOT_FOUND",
    "message": "找不到規則版本 cse-113-day@9。",
    "details": [{ "field": "versionId", "reason": "not found" }],
    "retryable": false
  },
  "meta": { "requestId": "…", "generatedAt": "…" }
}
```

**兩條規矩**：前端依 `code` 分支，不依 `message`；成功與失敗都不看 HTTP 狀態判斷 body 形狀（狀態碼仍正確設定，供快取與監控）。

### A.2 錯誤碼

| `code` | HTTP | 何時回 | 客戶端該做什麼 | 可重試 |
| --- | --- | --- | --- | --- |
| `AUTH_REQUIRED` | 401 | 沒有 cookie、無效、過期或已撤銷 | 導向登入 | 否 |
| `AUTH_FORBIDDEN` | 403 | 角色不能做這件事 | 顯示無權限 | 否 |
| `AUTH_DEPT_OUT_OF_SCOPE` | 403 | 系所不在被指派範圍 | 同上，並記稽核 | 否 |
| `AUTH_ORIGIN_MISMATCH` | 403 | 變更類請求非同源 | 視為程式錯誤 | 否 |
| `REQUEST_INVALID` | 400 | 參數或 body 格式錯 | 依 `details` 修 | 否 |
| `RESOURCE_NOT_FOUND` | 404 | 路徑不存在 | 404 頁 | 否 |
| `RULE_BUNDLE_NOT_FOUND` | 404 | `bundleId` 不存在 | 提示尚無規則 | 否 |
| `RULE_VERSION_NOT_FOUND` | 404 | `versionId` 不存在 | 改用最新已發布版 | 否 |
| `RULE_VERSION_NOT_PUBLISHED` | 409 | 學生端請求草稿 | 改抓已發布版 | 否 |
| `RULE_VERSION_IMMUTABLE` | 409 | 改已發布／已取代版本 | 建新草稿 | 否 |
| `RULE_VALIDATION_FAILED` | 422 | 結構驗證失敗 | 顯示逐條錯誤 | 否 |
| `RULE_TEST_FAILED` | 422 | 案例未全過 | 顯示失敗案例 | 否 |
| `SYNC_FAILED` | 502 | 同步失敗或逾時 | 保留前次快照、重試 | 是 |
| `SYNC_ALREADY_RUNNING` | 409 | 已有未完成同步 | 先完成或取消 | 否 |
| `SYNC_NOT_FOUND` | 404 | `syncId` 不存在或已過期 | 重新開始 | 否 |
| `SYNC_EXPIRED` | 409 | 驗證碼期限已過 | 重新開始 | 是 |
| `SYNC_CAPTCHA_INVALID` | 400 | 驗證碼不是四碼 | 修正重送 | 否 |
| `CAPTCHA_RETRY_REQUIRED` | 409 | 同一次同步重複要求輸入 | 重新開始（一次只收一張） | 否 |
| `AIS_CREDENTIALS_NOT_CONFIGURED` | 400 | 伺服器沒有 AIS 憑證 | 補環境變數 | 否 |
| `AIS_LOGIN_REJECTED` | 502 | AIS 拒絕登入 | 重新開始並重輸驗證碼 | 是 |
| `CAPTCHA_RECOGNITION_EXHAUSTED` | 502 | 驗證碼錯誤達上限 | 重新開始 | 是 |
| `AIS_TIMEOUT`／`AIS_UNAVAILABLE` | 502 | AIS 逾時／連不上 | 稍後重試 | 是 |
| `AIS_STUDENT_IDENTITY_MISMATCH` | 502 | 學號與帳號不一致 | 停止，確認帳號 | 否 |
| `RATE_LIMITED` | 429 | 超過速率（I2 未啟用） | 依 `Retry-After` | 是 |
| `INTERNAL` | 500 | 未預期錯誤 | 顯示 `requestId` 回報 | 不一定 |

**訊息規矩**：不得只寫「發生錯誤」；不得洩漏帳密、SQL、stack、內部路徑；不得把 `unknown` 當成 5xx 或成功。

### A.3 關鍵端點

**`GET /api/me/progress`**

| 參數 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `scenario` | enum | 否 | `completed`（預設）／`inProgress`／`planned` |
| `bundleId` | string | 否 | 省略時用學生系所＋入學年度的最新已發布版 |
| `planTerm` | string | 否 | `scenario=planned` 時指定學期，如 `115-1` |
| `includeTrace` | boolean | 否 | 預設 `true` |

```json
{
  "data": {
    "bundleId": "cse-113-day", "versionId": "cse-113-day@3",
    "scenario": "completed", "overall": "unconfirmed", "totalCredits": 135,
    "requirements": [
      { "id": "R06", "name": "系內選修 46", "state": "met", "credits": 46, "min": 46, "gap": 0 },
      { "id": "R15", "name": "英文畢業門檻", "state": "unknown", "statusKey": "englishThreshold" }
    ],
    "openConflicts": ["X01"],
    "trace": [{ "courseCode": "B5702M57", "courseName": "資料結構", "pool": "inner",
                "credits": 3, "cappedBy": null, "excludedReason": null }],
    "dataSyncedAt": "2026-11-17T21:04:00+08:00"
  },
  "meta": { "requestId": "…", "ruleVersionId": "cse-113-day@3", "generatedAt": "…" }
}
```

狀態碼：200；400 `REQUEST_INVALID`；401；403 `AUTH_DEPT_OUT_OF_SCOPE`；404／409。

**`POST /api/me/sync/ais` → 202**

```json
{ "data": { "syncId": "…", "captchaImage": "data:image/png;base64,…",
            "expiresAt": "2026-11-18T10:05:00+08:00", "accountMasked": "B12****789" } }
```

**`POST /api/me/sync/ais/{syncId}`**：body `{ "captcha": "A1B2" }`；200 回 `counts`（新增／更新／移除）、`unmatched[]`、`profile.missing[]`、`warnings[]`。**不接受第二次驗證碼**（`CAPTCHA_RETRY_REQUIRED`）。

**`GET /api/me/records`**：回 `records[]`（原始值＋有效值＋來源＋影響條件數）、`overrides[]`、`syncState`。
**`PATCH /api/me/records/{recordKey}`**：body 可含 `credits`、`category`、`status`、`courseName`；`credits` 負值或 `status` 非法 → 400，且不改既有資料。
**`DELETE /api/me/records/{recordKey}`**：只允許 `manual:`；AIS 紀錄回 400。

**`GET /api/courses`**

| 參數 | 說明 |
| --- | --- |
| `q` | 課名或課號關鍵字（LIKE 已跳脫） |
| `term`／`dept`／`kind`／`area` | 篩選；`term` 格式 `115-1` |
| `limit`／`cursor` | 分頁；預設 20、上限 50 |

回 `data.items[]`（課名、學分、系所、選別、最近開課）＋`data.nextCursor`；無結果回空陣列與 `nextCursor: null`，不回 404。

**`GET／PUT /api/me/plan`**：`GET` 以 `term` 查詢；`PUT` 為整份取代，body `{ "term": "115-1", "items": [{ "courseCode": "...", "sectionId": "" }] }`。同課程重複 → 422；超過 30 門 → 422；目錄外課程 → 422 且不動原計畫；空 `items` 代表清空該學期。

**管理端**：`POST /api/admin/rules/{bundleId}/draft` → 201（省略 payload 時複製最新版）；`PUT /api/admin/rules/{versionId}` 只允許 `draft`；`POST …/validate`／`…/test` 失敗回 422；`…/submit`、`…/approve`、`…/reject`、`…/publish` 各自驗權限；`GET …/diff` 回分區差異；`GET /api/admin/audit?versionId=` 用 `limit`＋`cursor`（禁 `offset`）。

### A.4 版本策略

| 版本 | 識別 | 誰管 | 例子 |
| --- | --- | --- | --- |
| 規則版本 | `versionId = bundleId@versionNo` | 發布流程 | `cse-113-day@3` |
| API 版本 | 路徑前綴（目前省略，即 v1） | 後端 | `/api/me/progress` |

1. 現行路徑就是 v1；`/api/v1/...` 等價但不必寫。
2. 第一次破壞性變更才引入 `/api/v2`，v1 至少保留一個 Iteration 並加 `Sunset`。
3. 非破壞性變更（新增欄位／端點／錯誤碼）不升版；客戶端要容忍未知 `code`。
4. 規則版本換號不是 API 變更。

### A.5 認證與 CSRF

| 項目 | 規則 |
| --- | --- |
| Cookie | `planner_session`；`HttpOnly; Secure; SameSite=Lax; Path=/` |
| 伺服器 | 只存 SHA-256 於 `sessions.token_hash` |
| 到期 | 7 天（滑動或固定由實作決定）；到期回 401 |
| 登出 | `DELETE /auth/session` 寫 `revoked_at`；該 cookie 立刻失效 |
| CSRF | 變更類請求必須同源 `Origin`；不同源 403 `AUTH_ORIGIN_MISMATCH` |
| 權限 | 後端以「主體＋動作＋資源（系所）」三元組；前端角色不採信 |

---

## <span id="appB">附錄 B：資料庫欄位</span>

**owner 文件**：repo 的 `docs/design/database-design.md`（型別、NULL、預設、索引理由、遷移、保留）。此處為完整欄位表，供設計審閱；實作以遷移檔為準（`db/migrations/`）。

符號：`pk` 主鍵、`fk` 外鍵、`uq` 唯一、`nn` NOT NULL。

### B.1 `departments`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `dept_id` | text | pk | 穩定 slug（`cse`、`mmd`）；進 `bundleId`，不可改名 |
| `name` | text | nn, uq | 顯示名稱 |
| `college` | text |  | 學院；未確認留空 |
| `active` | boolean | nn, default true | 停用保留歷史 |
| `created_at` | timestamptz | nn, default now() | — |

### B.2 `users`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk, default gen_random_uuid() | — |
| `google_sub` | text | nn, uq | OIDC `sub`，唯一身分鍵 |
| `email` | text | nn | 顯示用，可變 |
| `role` | text | nn, default 'student', check | `student`／`sysadmin` |
| `dept_id` | text | fk → departments | 學生所屬系所 |
| `entry_year` | smallint | check 100–130 | 入學年度（民國） |
| `program` | text | nn, default 'day' | 學制 |
| `created_at` | timestamptz | nn | — |
| `last_login_at` | timestamptz |  | — |

### B.3 `sessions`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `token_hash` | text | pk | cookie 的 SHA-256；不存原始值 |
| `user_id` | uuid | nn, fk → users, cascade | — |
| `created_at` | timestamptz | nn | — |
| `expires_at` | timestamptz | nn | 到期即失效 |
| `revoked_at` | timestamptz |  | 登出／強制撤銷 |
| `user_agent` | text |  | 排查用 |

### B.4 `department_admins`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `dept_id` | text | pk 之一, fk | — |
| `user_id` | uuid | pk 之一, fk | — |
| `granted_by` | uuid | nn, fk → users | 指派人 |
| `granted_at` | timestamptz | nn | — |
| `revoked_at` | timestamptz |  | 非 null＝已撤銷；不刪列 |
| `revoked_by` | uuid | fk | — |

### B.5 `rule_bundles`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `bundle_id` | text | pk | `{dept}-{entry_year}-{program}` |
| `dept_id` | text | nn, fk | — |
| `entry_year` | smallint | nn, check | — |
| `program` | text | nn | `day`… |
| `title` | text | nn | 顯示名稱 |
| `created_at` | timestamptz | nn | — |

唯一約束：`(dept_id, entry_year, program)`。

### B.6 `rule_versions`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `version_id` | text | pk | `bundle_id@version_no` |
| `bundle_id` | text | nn, fk | — |
| `version_no` | integer | nn | 同 bundle 遞增 |
| `status` | text | nn, check | `draft`／`validating`／`testing`／`in-review`／`approved`／`published`／`superseded` |
| `payload` | jsonb | nn | 整份規則包（真相） |
| `schema_version` | text | nn | 對應 schema 版本 |
| `content_hash` | text | nn | payload SHA-256；發布後不變 |
| `created_by` | uuid | nn, fk | — |
| `created_at` | timestamptz | nn | — |
| `submitted_at` | timestamptz |  | — |
| `reviewed_by` | uuid | fk | — |
| `reviewed_at` | timestamptz |  | — |
| `published_by` | uuid | fk | — |
| `published_at` | timestamptz |  | — |
| `proxy` | boolean | nn, default false | 系統管理員代理發布 |
| `superseded_at` | timestamptz |  | 被取代時間 |
| `notes` | text |  | 退回原因 |

### B.7 `rule_sources`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `version_id` | text | pk 之一, fk, cascade | — |
| `source_id` | text | pk 之一 | `S113-01` |
| `title` | text | nn | 文件名稱 |
| `url` | text |  | 官方網址；紙本可空 |
| `locator` | text | nn | 頁碼／條號 |
| `sha256` | text |  | 官方快照雜湊 |
| `retrieved_at` | date |  | 取得日 |
| `status` | text | nn, default 'active' | `active`／`retired`／`unresolved` |

### B.8 `rule_clauses`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `version_id` | text | pk 之一, fk, cascade | — |
| `clause_id` | text | pk 之一 | `C06`；同版本唯一、跨版本穩定 |
| `source_id` | text | nn, fk → rule_sources | 同版本來源 |
| `locator` | text | nn | 條文定位 |
| `text` | text | nn, check length>0 | 原文逐字 |
| `reading` | text |  | 白話說明（不得放寬／加嚴） |
| `status` | text | nn, default 'verified' | `verified`／`pending`／`conflict` |

### B.9 `review_records`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `record_id` | bigint | pk, identity | — |
| `version_id` | text | nn, fk | — |
| `action` | text | nn, check | `created`／`validated`／`tested`／`submitted`／`approved`／`rejected`／`published`／`superseded` |
| `actor_id` | uuid | fk | 系統動作可空 |
| `actor_role` | text | nn | 動作當下的角色快照 |
| `actor_dept_scope` | text |  | 動作當下的系所 |
| `at` | timestamptz | nn | — |
| `detail` | jsonb |  | 錯誤、通過率、意見 |
| `content_hash` | text | nn | 動作當下的雜湊 |
| `diff_from` | jsonb |  | 相對前一版差異 |

### B.10 `test_runs`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `run_id` | bigint | pk, identity | — |
| `version_id` | text | nn, fk | — |
| `suite` | text | nn | 套件名 |
| `passed` | integer | nn, >=0 | — |
| `failed` | integer | nn, >=0 | — |
| `detail` | jsonb |  | 逐項結果 |
| `run_by` | uuid | fk | — |
| `at` | timestamptz | nn | — |

### B.11 `student_records`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk 之一, fk, cascade | — |
| `record_key` | text | pk 之一 | 來源紀錄鍵；手動為 `manual:uuid` |
| `course_code` | text | nn | 課號 |
| `course_name` | text |  | 課名 |
| `credits` | numeric(4,1) | nn, >=0 | 學分 |
| `category` | text | nn, default 'unknown', check | `CE`／`REQ`／`ELE`／`unknown` |
| `status` | text | nn, check | `passed`／`failed`／`inProgress`／`transfer`／`waived`／`unknown` |
| `tags` | text[] | nn, default '{}' | selector 用標籤 |
| `owner` | text | nn, default 'own', check | `own`／`other` |
| `term` | text |  | `113-1` |
| `raw` | jsonb | nn | 原始資料（不含帳密） |
| `previous_raw` | jsonb |  | 上次同步快照 |
| `previous_synced_at` | timestamptz |  | — |
| `synced_at` | timestamptz | nn | 本筆最後成功同步 |

### B.12 `student_overrides`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk 之一, fk, cascade | — |
| `record_key` | text | pk 之一 | 不設 FK（允許新增） |
| `field` | text | pk 之一, check | `credits`／`category`／`status`／`course_name` |
| `value` | text | nn | 讀取時依 field 轉型驗證 |
| `updated_at` | timestamptz | nn | — |

### B.13 `student_condition_overrides`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk 之一, fk | — |
| `bundle_id` | text | pk 之一, fk | **不綁 version** |
| `requirement_id` | text | pk 之一 | 穩定節點 ID |
| `state` | text | nn, check | `met`／`notMet`／`unknown` |
| `updated_at` | timestamptz | nn | — |

### B.14 `student_plans`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk 之一, fk | — |
| `term` | text | pk 之一 | `115-1` |
| `course_code` | text | pk 之一 | — |
| `section_id` | text | pk 之一, default '' | 未取得班別為空字串 |
| `sort` | integer | nn, default 0 | 同 term 排序 |
| `course_name` | text |  | 加入當下快照 |
| `credits` | numeric(4,1) |  | 快照 |
| `category` | text | nn, default 'unknown' | 快照 |
| `tags` | text[] | nn, default '{}' | 快照 |
| `source` | text | nn, default 'catalog' | `catalog`／`manual`／`seed` |
| `updated_at` | timestamptz | nn | — |

### B.15 `student_sync_state`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | pk, fk, cascade | — |
| `last_success_at` | timestamptz |  | 失敗不改此欄 |
| `last_attempt_at` | timestamptz |  | — |
| `last_result` | text |  | `ok`／`failed`／`never` |
| `last_error_code` | text |  | 安全錯誤碼 |

### B.16 `courses`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `course_code` | text | pk | AIS 課號 |
| `course_name_zh` | text | nn | — |
| `course_name_en` | text |  | — |
| `credits` | numeric(4,1) | nn, default 0 | — |
| `hours` | numeric(4,1) |  | — |
| `department` | text |  | 開課系所名稱 |
| `department_id` | text | fk → departments | — |
| `requirement_kind` | text |  | `required`／`elective`／`generalEducation`／`unknown` |
| `primary_area`／`secondary_area` | text |  | 領域 |
| `curriculum_attribute` | text |  | 課程屬性 |
| `english_medium` | boolean |  | 全英語 |
| `description`／`objective_zh`／`objective_en` | text |  | 說明與目標 |
| `prerequisites_text_zh`／`_en` | text |  | 先修原文 |
| `core_competencies` | text |  | 核心能力 |
| `sustainable_goals`／`feature_domains` | text[] | nn, '{}' | — |
| `source_pkno` | text |  | AIS PKNO |
| `last_seen_term` | text |  | 最後在目錄看到的學期 |
| `raw` | jsonb | nn, '{}' | 原始解析結果 |
| `updated_at` | timestamptz | nn | — |

### B.17 `course_offerings`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `offering_id` | text | pk | identity key 的穩定雜湊 |
| `course_code` | text | nn, fk, cascade | — |
| `term` | text | nn | `115-1` |
| `section` | text | nn, default '' | 班別 |
| `department` | text |  | 開課單位 |
| `instructors` | text[] | nn, '{}' | — |
| `requirement_kind` | text |  | 選別 |
| `credits`／`hours` | numeric(4,1) | nn／可空 | — |
| `enrollment_limit_min`／`_max`／`enrollment` | integer |  | 人數 |
| `meeting_slots` | jsonb | nn, '[]' | `[{weekday, periodCode, room}]` |
| `classroom` | text |  | — |
| `distance_learning` | boolean |  | — |
| `schedule_status` | text | nn, default 'unknown' | `complete`／`partial`／`not_scheduled`／`unknown` |
| `source_pkno` | text |  | — |
| `fetched_at` | timestamptz | nn | — |
| `raw` | jsonb | nn, '{}' | — |

### B.18 `course_prerequisites`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `course_code` | text | pk, fk | — |
| `prerequisite_text_zh`／`_en` | text |  | 原文 |
| `prerequisite_codes` | text[] | nn, '{}' | 解析出的課號 |
| `confidence` | text | nn, default 'text-only', check | `parsed`／`text-only` |
| `source` | text |  | — |
| `updated_at` | timestamptz | nn | — |

### B.19 `course_aliases`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `ais_course_code` | text | pk 之一 | AIS 課號 |
| `canonical_course_code` | text | pk 之一 | canonical 課號 |
| `course_name` | text |  | — |
| `reason` | text |  | 為什麼是別名 |
| `source` | text |  | — |
| `updated_at` | timestamptz | nn | — |

### B.20 `course_catalog_sync_state`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `scope` | text | pk | 例如 `115-1:cse` |
| `last_success_at` | timestamptz |  | — |
| `last_result` | text | nn, default 'unknown' | `ok`／`partial`／`failed`／`unknown` |
| `coverage` | jsonb | nn, '{}' | 頁數、筆數、缺 detail 數 |
| `warnings` | jsonb | nn, '[]' | 解析警告 |
| `updated_at` | timestamptz | nn | — |

### B.21 不可變性與保留

| 表 | 規則 | 例外 |
| --- | --- | --- |
| `review_records` | 拒絕 UPDATE／DELETE | 無 |
| `test_runs` | 拒絕 UPDATE／DELETE | 無 |
| `rule_versions` | `published`／`superseded` 後拒改內容與刪除 | 可改 `superseded_at`、`notes` |
| `rule_sources`／`rule_clauses` | 父版本已發布時拒絕改刪 | 隨未發布版本重建 |

保留：規則與稽核永久；學生紀錄保留現行＋一次 `previous_raw`；修正／覆蓋／計畫至帳號刪除；session 到期後 30 天清除。

---

## <span id="appC">附錄 C：UI/UX 規格</span>

**owner 文件**：repo 的 `docs/design/ui-ux-spec-v2.md`（2026/11/18，I2 基準）與 `ui-ux-spec.md`（歷史線稿與對比實測）。本附錄保留可貼進 HackMD 的完整 token 與驗收清單；高擬真線稿在 repo 內，HackMD 版以主文第 4.7 節的文字骨架呈現。

### C.1 設計原則

1. 先回答「我還缺什麼、下一步做什麼」：缺口優先，不是把 19 個條件等權重列出。
2. 不確定就說不確定：`met`／`notMet`／`unknown` 清楚分開；未知不得寫成「無」或「已符合」。
3. 每個結果都能回查：採計／排除、來源條文、規則版本、資料時間。
4. 狀態不只靠顏色：文字＋圖示／形狀＋顏色。
5. 手機是一等公民：390×844 主要流程不橫向捲動。
6. 管理端表單優先：JSON 只作進階 fallback。
7. 不需要的裝飾不做：用邊框、留白與字級建立層次；I2 不做深色模式。

### C.2 Design tokens（完整）

```css
:root {
  --color-bg: #ffffff;
  --color-surface: #ffffff;
  --color-surface-alt: #f7f8fa;
  --color-surface-hover: #f4f6f8;
  --color-text: #2b2f33;
  --color-text-strong: #23282d;
  --color-text-muted: #6b7480;
  --color-text-inverse: #ffffff;
  --color-border: #e2e6ea;
  --color-border-subtle: #eef0f3;
  --color-border-strong: #cfd6dd;
  --color-focus: #4a6fa5;
  --color-primary: #4a6fa5;
  --color-primary-hover: #3d5f90;
  --color-primary-active: #2f4f7a;
  --color-primary-tint: #e8eef7;
  --color-success: #4b6b4b;
  --color-success-tint: #e9f0e9;
  --color-warning: #8a6a2f;
  --color-warning-tint: #fbf3e6;
  --color-danger: #8a4b4b;
  --color-danger-tint: #f5eaea;
  --color-info: #5b6470;
  --color-info-tint: #eef1f5;

  --state-met-fg: var(--color-success);
  --state-met-bg: var(--color-success-tint);
  --state-unmet-fg: var(--color-danger);
  --state-unmet-bg: var(--color-danger-tint);
  --state-unknown-fg: var(--color-info);
  --state-unknown-bg: var(--color-info-tint);
  --state-inprogress-fg: var(--color-primary);
  --state-inprogress-bg: var(--color-primary-tint);

  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-5: 20px; --space-6: 24px;
  --space-7: 28px; --space-8: 32px; --space-9: 40px; --space-10: 48px;

  --radius-sm: 3px; --radius-md: 4px; --radius-lg: 6px;
  --border: 1px solid var(--color-border);
  --focus-ring: 2px solid var(--color-focus);
  --shadow-overlay: 0 8px 24px rgb(0 0 0 / 8%);

  --font-sans: "Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif;
  --fs-xs: 0.8125rem; --fs-sm: 0.875rem; --fs-body: 0.9375rem;
  --fs-lg: 1.0625rem; --fs-h3: 1rem; --fs-h2: 1.25rem;
  --fs-h1: 1.625rem; --fs-display: 2.125rem;
  --lh-tight: 1.3; --lh-body: 1.6;

  --motion-fast: 120ms ease-out;
  --motion-base: 180ms ease-out;
}
```

| 規則 | 值 |
| --- | --- |
| 數字對齊 | `font-variant-numeric: tabular-nums` |
| 字級 | 內文最小 13px；主要內文 15px；標題行高 1.3、內文 1.6 |
| 觸控 | ≥44×44；桌面行內按鈕可 36px 但需足夠間距 |
| 對比 | ≥4.5:1（`--color-text-muted` 需以實際色碼驗證） |
| 焦點 | 2px＋offset 2px；不得移除 outline 而不補替代 |
| 動態 | `prefers-reduced-motion: reduce` → 全部 transition／animation 關閉 |

### C.3 元件清單

**沿用／整理**：`AppShell`、`AdminShell`、`Alert`、`EmptyState`、`Skeleton`、`ErrorState`、`Icon`、`ProfileForm`、`SyncDialog`、`DemoIdentitySwitch`。

**新增**

| 元件 | 用途 |
| --- | --- |
| `StatusBar` | 資料時間、規則版本、待確認、衝突、免責 |
| `OverallSummary` | 整體狀態與總學分 |
| `GapPriority` | top 3 gap 與下一步 CTA |
| `RequirementGroup` | 群組／樹 |
| `RequirementCard` | 單一條件卡 |
| `RequirementDrawer` | 條件詳情與手動設定 |
| `RecordSummary`／`RecordToolbar`／`RecordDrawer` | 紀錄頁 |
| `ImportWizard` | CSV 匯入 |
| `TermSelector`／`CourseSearch`／`PlanList`／`PlanItem`／`WhatIfSummary`／`RiskBadge` | 規劃頁 |
| `FormSection`／`SelectorEditor`／`NodeEditor`／`AllocationEditor`／`SourceEditor` | 管理端表單 |
| `DiffView`／`ImpactSummary`／`ApprovalChecklist` | 管理端審核 |
| `Toast`／`LiveRegion` | 非同步結果宣告 |

### C.4 四種狀態與非同步

| 狀態 | 規格 |
| --- | --- |
| Loading | 骨架與實際版面同尺寸；不要用全頁 spinner 取代版面 |
| Empty | 圖示＋標題＋原因＋下一步（例：「尚未同步 → 同步 AIS」） |
| Error | 錯誤碼、可讀訊息、`requestId`、重試；不得顯示 stack |
| 無權限 | 說明角色與需要的權限、返回入口；不顯示資料 |

非同步儲存：儲存中 disabled＋「儲存中…」；成功 `aria-live="polite"` 宣告「已儲存」；失敗保留輸入、顯示錯誤與重試。

### C.5 無障礙與響應式驗收

| 檢查 | 通過條件 |
| --- | --- |
| 鍵盤 | 所有互動元素可用 Tab／Enter／Esc；順序符合視覺順序 |
| 對話框 | focus trap、Esc 關閉、關閉後焦點回原元素 |
| 表單 | `label` 對應；錯誤以 `aria-describedby` 連結；必填以文字說明 |
| 表格 | `caption`、`th scope`；手機改卡片仍保留欄位標籤 |
| 狀態 | 文字＋顏色（+形狀）；不得只靠紅／綠 |
| 進度條 | 視覺條 `aria-hidden`＋可讀文字替代 |
| 尺寸 | `1366×768`、`390×844` 核心流程不橫向溢位；寬表可局部捲動 |
| 對比 | 主要文字／背景 ≥4.5:1；狀態 pill 文字與底色需實測 |
| 動態 | 減少動態偏好下無 transition／animation |

### C.6 畫面與線稿（repo 內）

| 代號 | 畫面 | 線稿檔 | I2 狀態 |
| --- | --- | --- | --- |
| AP-UI-01 | 登入與資料同步 | `ui01-sync.png` | 已實作（Google 登入需真人驗） |
| AP-UI-02 | 畢業進度首頁 | `ui02-progress.png` | 已實作（v2 重設計） |
| AP-UI-03 | 條件詳情與手動設定 | `ui03-override.png` | 已實作（drawer） |
| AP-UI-04 | 修課紀錄 | `ui04-records.png` | 已實作（含待確認／CSV） |
| AP-UI-05 | 課程搜尋與學期規劃 | `ui05-plan.png` | 已實作（最小閉環） |
| AP-UI-06 | 規則管理／編輯 | `ui06-rules.png` | 已實作（form-first＋JSON） |
| AP-UI-07 | I1 Demo | `ui07-demo.png` | 歷史（I1） |
| AP-UI-08 | 規則驗證與測試 | `ui08-admin-validate.png` | 已實作 |
| AP-UI-09 | 審核與差異 | `ui09-admin-review.png` | 已實作 |
| AP-UI-10 | 稽核紀錄 | `ui10-admin-audit.png` | 部分（時間軸視覺化列 I3） |
| AP-UI-11 | 系所管理員指派 | `ui11-admin-admins.png` | I3（I2 以受控 SQL 設定） |

線稿位於 repo 的 `docs/requirements/wireframes/assets/`，可編輯 SVG 在 `docs/requirements/wireframes/index.html`。**HackMD 版不嵌入本機圖片**；若要在 HackMD 附圖，請上傳後以 `![圖說](https://hackmd.io/_uploads/…)` 插入。

### C.7 文案

| 情境 | 文案 |
| --- | --- |
| 全站狀態列 | 「參考用，非官方畢業審核」 |
| 未知 | 「尚未確認」 |
| 未驗證 | 「未驗證」 |
| 同步失敗 | 「保留前次資料，這次沒有更新」 |
| 規劃頁 | 「不保證開課、選課資格、衝堂或畢業審核結果」 |
| 發布 | 「發布後學生端會改用新版本；舊版保留為 superseded」 |

---

## <span id="appD">附錄 D：規則模型與範例</span>

**owner 文件**：repo 的 `docs/design/rule-model.md`（人類可讀）與 `docs/design/rule-bundle.schema.json`（機器版）。可執行樣本：`docs/design/examples/113-cse.json`、`115-mmd.json`；可行性驗證：`docs/design/spike/`。

### D.1 三層結構

```text
來源卡 Source ──1:N──> 條文卡 Clause ──1:N──> 條件節點 Requirement
（哪份文件）          （原文怎麼寫）          （機器怎麼算）
```

| 層 | 給誰看 | 必須有 | 不可以有 |
| --- | --- | --- | --- |
| 來源卡 | 所有人 | 名稱、URL、版本、頁碼定位、取得時間、雜湊 | 解釋、推論 |
| 條文卡 | 系所管理員、學生 | 原文逐字、定位、白話說明 | 原文沒有的門檻 |
| 條件節點 | 引擎、測試 | 型別、門檻、課程集合、來源條文 | 未標註來源的數字 |

**核心原則**：條件節點只能引用條文卡，不能憑空出現數字；找不到來源條文，結構驗證就失敗。

### D.2 識別碼

| 對象 | 格式 | 例 | 穩定性 |
| --- | --- | --- | --- |
| 規則包 | `{系所}-{入學年}-{學制}` | `cse-113-day` | 不變 |
| 版本 | `bundleId@versionNo` | `cse-113-day@3` | 發布後不可改寫 |
| 來源 | `S{年度}-{序號}` | `S113-02` | 不變 |
| 條文卡 | `C{序號}` | `C02` | 同規則包內不變 |
| 條件節點 | `R{序號}` | `R07` | **跨版本穩定**（個人覆蓋靠它延續） |

節點刪除時保留 ID 並標 `retired`，避免學生覆蓋錯位。

### D.3 條文卡欄位

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `clauseId` | 必 | 規則包內唯一 |
| `sourceId` | 必 | 指到來源卡 |
| `locator` | 必 | 頁碼／條號／表格欄名 |
| `text` | 必 | 原文逐字或最小改寫；不得加入解釋 |
| `reading` |  | 白話說明；不得放寬或加嚴 |
| `status` |  | `verified`／`pending`／`conflict`，預設 `verified` |
| `note` |  | 待確認原因、版本差異 |

### D.4 六型節點

| 型別 | 用途 | 主要欄位 | 113 資工例子 |
| --- | --- | --- | --- |
| `total` | 畢業總學分 | `min` | 至少 135 |
| `pool` | 學分池下限（**消耗**額度） | `poolId`、`min` | 共同教育 28、系訂必修 50 |
| `credits` | 子集合（**不消耗**額度） | `selectors`、`min`、`courses` | 系內 46、核心 12、博雅 14 |
| `courseSet` | 指定課程群組 | `mode`（all／any／minCount／minCredits） | 18 門指定必修 |
| `status` | 非學分條件 | `statusKey`、`source` | 英文門檻、操行、體育四學期、游泳 |
| `and`／`or` | 組合 | `children` | 替代路線、多選一 |

**最容易誤解的一點**：`pool` 消耗採計額度（一門課只被一個池認領），`credits` 不消耗（核心 12 是從系內 46 「再看一次」）。這個區分讓「核心 含於 系內 含於 選修」不需複製學分。

### D.5 採計配置

```jsonc
"allocation": {
  "totalMin": 135,
  "precedence": ["ce", "req", "inner", "outside"],   // 同課符合多池時的歸屬順序
  "pools": [
    { "poolId": "inner", "min": 46, "selectors": ["tag:inner"] }
  ],
  "caps": [
    { "capId": "CAP-COLLEGE", "selectors": ["tag:collegeNonProgram"], "max": 6, "clauseId": "C03" }
  ]
}
```

| 語意 | 表達方式 | 例子 |
| --- | --- | --- |
| 整池上限 | `pool.max` | 電資學院非指定學程「以 6 學分為上限」 |
| 單課上限 | `pool.perCourseCreditsMax` | 體育室選修每門只認 1 學分 |
| 跨池／跨類上限 | `caps[]` | 額外共同教育抵外系至多 8、博雅各子領域至多 4 |

上限是**認列**上限，不是修課上限；超過部分仍可修課，只是不計入該條件。

### D.6 三態與衝突

| 節點狀態 | 意義 | 來源 |
| --- | --- | --- |
| `met` | 已達標 | 學分足夠、課程完成、狀態已認定 |
| `notMet` | 確定未達標 | 學分不足、缺必修 |
| `unknown` | 尚未確認 | 缺資料、未認定、未建模 |

整體：任一必要條件 `notMet` → 尚有條件未完成；否則有 `unknown` 或未解衝突 → 尚有條件待確認；全部 `met` 且無衝突 → 依目前資料與規則已滿足。

**未解衝突必須擋住「已滿足」**：例如電子商務學程「四門排除 vs 八門白名單」，即使其他條件全達標，結果只能停在待確認。

### D.7 113 資工對照與多系所矩陣

| 型別 | 數量 | 對應 |
| --- | --- | --- |
| `total` | 1 | R01 總 135 |
| `pool` | 3 | 共同教育 28、系訂必修 50、系內／外系（無獨立下限，改用 `credits`） |
| `credits` | 8 | 系內 46、核心 12、國文 4、大一英文 4、進階英文 2、海洋 2、AI 2、博雅 14 |
| `courseSet` | 2 | 18 門指定必修（all）、跨域永續（minCredits 2） |
| `status` | 4 | 英文門檻、操行、體育四學期、游泳 |
| `caps` | 6 | 電資學院 6、額外共同教育 8、博雅四領域各 4 |
| `conflicts` | 1 | 電子商務學程 |
| 尚無節點（範圍提示） | 4 | 學程白名單細節、抵免認定、附屬實習、同等學力補修 |

| 差異點 | 資工 113 | 商船 115 | 機械與機電 | 表達方式 |
| --- | --- | --- | --- | --- |
| 總學分 | 135 | 136 | — | `total.min` |
| 三池結構 | 28／50／57 | 28／70／38 | — | `pools`＋`precedence` |
| 子集合 | 核心 12含於系內 46 | 管理級 18含於主領域 38 | — | `credits` 不消耗額度 |
| 領域選修 | 學程白名單 | 航行／船務建議必選 | — | `credits`＋`tag`；建議以 `required:false` |
| 跨類上限 | 電資 6、額外共同教育 8 | 外系相關 8 | 體育 1、通識選修 2 | `caps[]`／`perCourseCreditsMax` |
| 子領域上限＋下限 | 博雅各 ≤4、跨域永續 ≥2 | — | — | 四個 `caps` ＋ 一個 `credits` |
| 非學分 | 英文、操行、體育四學期、游泳 | 操行、海上實習（待確認） | — | `status` |
| 版本衝突 | 電子商務四門 vs 八門 | 主領域 36 vs 38 | — | `conflicts[]` |
| 雙主修加修 | 需 `scope.studentType` | — | — | 注意 本版未建模 |
| 學年課上下連動 | — | — | 電機類「全學年不算學分」 | 無法表達，列待確認 |

### D.8 規則包節錄（可驗證樣本）

```jsonc
{
  "schemaVersion": "1.0",
  "bundleId": "cse-113-day",
  "sources": [
    { "sourceId": "S113-03", "title": "113 學年度資工系修業規定",
      "locator": "頁 1–3", "retrievedAt": "2026-10-14", "sha256": "…" }
  ],
  "clauses": [
    { "clauseId": "C06", "sourceId": "S113-03", "locator": "頁 2 第 3 條",
      "text": "系內選修至少 46 學分…", "status": "verified" }
  ],
  "requirements": [
    { "id": "R05", "type": "pool", "poolId": "req", "min": 50, "clauseId": "C05", "required": true },
    { "id": "R06", "type": "credits", "selectors": ["tag:inner"], "min": 46, "clauseId": "C06", "required": true },
    { "id": "R18", "type": "and", "children": ["R15", "R41"], "clauseId": "C18", "required": true }
  ],
  "allocation": {
    "totalMin": 135,
    "precedence": ["ce", "req", "inner", "outside"],
    "pools": [{ "poolId": "inner", "min": 46, "selectors": ["tag:inner"] }],
    "caps": [{ "capId": "CAP-COLLEGE", "selectors": ["tag:collegeNonProgram"], "max": 6, "clauseId": "C03" }]
  },
  "conflicts": [
    { "id": "X01", "clauseIds": ["C29", "C29b"],
      "description": "電子商務學程採計：四門排除 vs 八門白名單", "resolution": null }
  ]
}
```

完整樣本（含 46 條條文卡與全部節點）見 `docs/design/examples/113-cse.json`；商船樣本見 `115-mmd.json`。兩份都是 `status: draft` 的可驗證樣本，**不是正式已發布規則**。

### D.9 撰寫規範（人與 AI 共用）

1. 建來源卡：下載官方檔、記 URL／版本／頁碼、算雜湊。
2. 切條文卡：一條一款一張卡，`text` 逐字，`reading` 只翻白話。
3. 判斷型別：有學分門檻 → `total`／`pool`／`credits`；列課程 → `courseSet`；「至多」「為限」→ `caps`；無學分 → `status`。
4. 確認包含關係：問「這是額外學分，還是子集合？」前者 `pool`，後者 `credits`。
5. 標上限：把「至多 N」寫進 `caps`，不要寫進 `min`。
6. 標衝突：兩份文件寫法不同就建 `conflicts`，不要自己選一個。
7. 寫測試案例：至少一個達標、一個不足、一個上限或重複案例。
8. 送審：結構驗證通過才能進審核佇列。

AI 產初稿時只能做 1～5 步；第 6 步以後必須人工，且 AI 不得自行決定衝突的採計方式。

### D.10 已知限制

1. 「原則上」「得視情況」等模糊語意無法自動化，只能建 `status` 由人認定。
2. 跨課程連動（學年課上下學期、正課與實習綁定）尚未支援。
3. 課程等價與替代需要另一份對應表，本模型只留 `allowEquivalent` 旗標。
4. 個人抵免結果依校方認定，模型只存「已認定／未認定」。
5. 同課號在大學部與研究所的抵用互斥需在資料層標記修課層級。

---

## <span id="appE">附錄 E：測試計畫與證據</span>

**owner 文件**：repo 的 `docs/design/test-plan.md`（測試落點）與 `docs/requirements/validation/`（執行證據）。TC 的內容與預期結果以 SRS §10 為準，本附錄只寫「落在哪一層、目前有沒有證據」。

### E.1 層級與工具

| 層 | 名稱 | 工具 | 跑什麼 | 進 CI |
| --- | --- | --- | --- | --- |
| L0 | 純函式 | Vitest | 引擎、驗證器、normalize／parser | 可 `web` |
| L1 | 元件 | Vitest＋Testing Library＋jsdom | 畫面互動、提示、空資料、去重呈現 | 可 `web` |
| L2 | 整合 | Vitest＋真實 PostgreSQL | API、權限、交易、遷移 | 可 `api` |
| L3 | E2E | Playwright（Chrome／Edge） | 登入→同步→進度→發布 | 否 本機 |
| M | 人工／資料 | 腳本＋人眼 | 覆蓋清單、來源追溯、版面 | 部分 可 `docs` |

**分工原則**：引擎只在 L0 測；權限與交易只在 L2 測；L3 只驗「流程走不走得完、畫面有沒有說實話」；任何一層都不得用截圖代替證據。

### E.2 CI 與 fixtures

| Job | 指令 | 涵蓋 |
| --- | --- | --- |
| `web` | `npm ci` → `npm run build` → `npm test` | L0、L1（42 檔 383 測試） |
| `docs` | spike → 覆蓋對照 → 文件連結 → OpenAPI lint | 27 項、46/46、0 壞連結 |
| `api` | migrate → seed → `npm run test:db`（Postgres service） | L2（7 檔 25 測試） |

| Fixture | 位置 | 性質 |
| --- | --- | --- |
| 系所規則包樣本 | `docs/design/examples/113-cse.json`、`115-mmd.json` | draft 的可驗證樣本，非正式規則 |
| 引擎案例 | `docs/design/spike/run-cases.mjs`（27 項） | 可執行事實來源，已移植到 `ruleEngine.test.ts` |
| AIS 回應 | `server/ais/fixtures/` | **人工撰寫的合成資料**，不是真實帳號抓取 |
| 學生紀錄 | `src/data/sampleRecords.ts`（I1） | 模擬資料，不含真實學號 |

**硬規則**：不得放真實個資；fixture 必須能說明來源；預期結果要獨立寫出（不用同一套演算法再算一次）；`verify-client-boundary.mjs` 會擋下前端 bundle 內的 AIS 憑證字串。

### E.3 覆蓋率目標

| 範圍 | 行覆蓋 | 分支 | 理由 |
| --- | --- | --- | --- |
| 規則引擎 | ≥95% | ≥90% | 算錯就毀掉信任 |
| 結構驗證器 | ≥95% | ≥90% | 錯誤規則不得形成可發布版本 |
| API 與權限 | ≥80% | ≥70% | 每個錯誤碼至少一個案例 |
| UI 元件 | 不設 | 不設 | 以 TC 對照表為準 |
| 全域 | 不設 | 不設 | 避免為數字寫無意義的測試 |

**現況**：**未量測**（`@vitest/coverage-v8` 未安裝）。I2 不啟用；要啟用是三個步驟：安裝、`--coverage`、在 `vite.config.ts` 設 thresholds。

### E.4 TC-01～TC-34 對照

「現況」只有四種：**自動**（有可執行測試且進 CI）、**部分**、**spike**、**未實作**。

| TC | 情境 | 層級 | 現況 | 落點／缺口 |
| --- | --- | --- | --- | --- |
| TC-01 | 不足 | L0 | 自動 | `ruleEngine.test.ts` 案例 3 |
| TC-02 | 等於門檻 | L0 | 自動 | `ruleEngine.edge.test.ts` |
| TC-03 | 超過門檻 | L0 | 自動 | `ruleEngine.edge.test.ts` |
| TC-04 | 空資料 | L0＋L1 | 自動 | `ruleEngine.edge.test.ts`＋`ProgressPage.test.tsx` |
| TC-05 | 不及格排除 | L0 | 自動 | `ruleEngine.edge.test.ts` |
| TC-06 | 重複紀錄 | L0＋L1 | 自動 | `ruleEngine.test.ts` 案例 5 |
| TC-07 | 簡單重修 | L0 | 自動 | `ruleEngine.edge.test.ts` |
| TC-08 | 部分範圍 | L1 | 自動 | `ProgressPage.test.tsx` |
| TC-09 | 三情境 | L0 | 自動 | `ruleEngine.test.ts` 案例 9 |
| TC-10 | 條件覆蓋 | L0＋L2 | 自動 | `progress.test.ts`、`student.test.ts` |
| TC-11 | 個人修正 | L0＋L2 | 自動 | `progress.test.ts`、`RecordsPage.test.tsx` |
| TC-12 | 同步失敗及變更 | L0＋L2 | 自動 | `sync.test.ts`（不改 `last_success_at`） |
| TC-13 | 身分與儲存 | L2＋L3 | 部分 | session／cookie／can 測試；**真人 Google 登入待驗** |
| TC-14 | 必修及未知 | L0 | 自動 | `ruleEngine.test.ts` 案例 2、7 |
| TC-15 | 免修與重複分類 | L0 | 自動（部分） | 免修不給學分；「兩類互斥」待補 |
| TC-16 | 查詢與缺額 | L2 | 自動（I2 子集） | `catalog.test.ts`；候選排序 I3 |
| TC-17 | 衝堂與未知 | L2 | 部分 | 風險標示；完整衝堂 I3 |
| TC-18 | 發布權限 | L2 | 自動 | `admin.test.ts` |
| TC-19 | 版本更新 | L2 | 自動 | `admin.test.ts`（`superseded` 未觸發） |
| TC-20 | 覆蓋遷移 | L0＋L2 | 未實作 | I3：節點 ID 穩定＋`retired` |
| TC-21 | PDF 草稿 | M | 未實作 | I3 |
| TC-22 | AI 與先修 | M | 未實作 | MVP 後 |
| TC-23 | 寫入失敗 | L2 | 部分 | 單一 statement；故障注入未做 |
| TC-24 | 覆蓋與上層重算 | L0 | 自動（部分） | 未知→衝突解除；OR 分支待補 |
| TC-25 | 指定必修缺漏 | L0 | 自動 | `ruleEngine.edge.test.ts` |
| TC-26 | 規則覆蓋範圍 | M | 自動 | `verify-rule-coverage.mjs` |
| TC-27 | 管理員生命週期 | L2 | 自動 | `admin.test.ts`、`can.test.ts`（24 格） |
| TC-28 | 修正輸入與還原 | L0＋L2 | 自動 | `student.test.ts`、`RecordsPage.test.tsx` |
| TC-29 | 採計上限 | L0 | 自動 | `ruleEngine.test.ts` 案例 4 |
| TC-30 | 重複採計 | L0 | 自動 | `ruleEngine.test.ts` 案例 5 |
| TC-31 | 抵免與免修 | L0 | 自動 | `ruleEngine.test.ts` 案例 6 |
| TC-32 | 例外衝突 | L0 | 自動 | `ruleEngine.test.ts` 案例 7 |
| TC-33 | 多系所格式 | L0 | 自動 | `ruleEngine.test.ts` 案例 8 |
| TC-34 | 稽核追溯 | L2 | 自動 | `admin.test.ts` |

**統計**：自動 27／34（79%）；部分 2（6%）；未實作 5（15%）。未實作集中在 I3 與 MVP 後（TC-20、21、22 及完整 TC-16、17）。

### E.5 缺陷處理與停止條件

| 嚴重度 | 定義 | 處理 |
| --- | --- | --- |
| S1 | 算錯學分、把未知顯示為達標、發布不該發布的版本 | 立刻修；S1 未修 CI 不得綠 |
| S2 | 權限或稽核不正確 | 當 Iteration 內修 |
| S3 | 文案、版面、非關鍵提示 | 下一 Iteration |

**停止條件**：`npm test` 紅燈、spike 未達 27、文件壞連結、OpenAPI lint 失敗 → 不得合併。

### E.6 執行證據（2026/11/18）

| 檢查 | 指令 | 結果 |
| --- | --- | --- |
| 單元／元件 | `npm test` | 42 檔 383 測試通過 |
| DB 整合 | `npm run test:db` | 7 檔 25 測試通過 |
| 建置 | `npm run build` | `tsc -b`＋Vite＋client boundary PASS |
| spike | `node docs/design/spike/run-cases.mjs` | 27 通過、0 失敗 |
| 規則覆蓋 | `node scripts/verify-rule-coverage.mjs` | 46/46 登錄 |
| 課程主檔 | `npm run catalog:ingest`／`catalog:details` | 115-1 資工＋商船：222 門課、295 筆開課；明細 295 筆、0 失敗 |
| what-if | `tmp/verify-catalog-plan.ts` | 計畫兩門課 → `planned` 141、`inProgress` 135；不寫回紀錄 |
| OpenAPI | `npx @redocly/cli lint` | 通過（14 條 path） |

**新增測試（v2，2026/11/18）**

| 範圍 | 落點 |
| --- | --- |
| 微積分上／下課號對應 | `server/ais/classify.test.ts` |
| R13 不重複計入、R07 核心 12 | `classify.test.ts`＋引擎樣本 |
| 課程主檔查詢、計畫驗證、CSV | `catalog.test.ts`、`plan.test.ts`、`src/utils/csv.test.ts` |
| 進度群組／缺口、紀錄 tabs、規劃閉環 | `ProgressPage.test.tsx`、`RecordsPage.test.tsx`、`PlanPage.test.tsx` |
| 結構化規則編輯器、審核檢查清單 | `StructuredRuleEditor.test.tsx`、`AdminReviewPage.test.tsx` |
| 計畫整份取代、DB 隔離 | `plan.db.test.ts`、`session.db.test.ts`、`auth.db.test.ts` |

**尚未自動化（誠實列出）**：真人 Google 登入、AIS 驗證碼、管理端儲存後的畫面重繪、故障注入、a11y 自動掃描。

---

*文件結束。SDD v1.0 對應 SRS v1.1／URD v1.5（2026/11/18）。本文件與其附錄只描述設計與驗證方式，不代表已取得校方認證或完成全校檢核；所有結果僅供修課規劃參考。*
