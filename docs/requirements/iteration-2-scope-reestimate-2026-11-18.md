# Iteration 2 範圍重估與 UI/UX 重設計方向

- 日期：2026-11-18
- 期限：2026-11-25
- 狀態：**已確認（2026-11-18）**；must 已完成，逐項證據見 [iteration-2-must-checklist.md](iteration-2-must-checklist.md)。nice-to-have 與 I3 留在後續。
- 決策：採方案 B「先做學生／管理員核心，其餘移到 Iter3」。
- 產品定位：**參考規劃器**，提供畢業門檻視覺化、缺額與 what-if 規劃；**不做官方畢業審核，也不宣稱全校完整檢核**。

---

## 1. 重估結論

1. I2 交付一個可跑完的閉環：**匯入 → 分類（含待確認）→ 畢業進度 → 最小規劃 what-if**，以及管理員的 **編輯 → 驗證 → 送審 → 核准 → 發布**。
2. 課程主檔只建**目標系所**（113 資工、115 商船）的 bounded catalog；其他系所顯示「尚未支援」，不以部分規則冒充完整。
3. 結構化規則編輯器改為 **form-first、JSON fallback**；JSON 不再是一般管理員的主要介面。
4. UI/UX 依 heuristic review、IA 與 design tokens 重做四個核心頁面；不是只換顏色。
5. 全校完整規則、官方認證、完整課程主檔、AI PDF／自動發布、完整排課最佳化都留在 Iter3。

---

## 2. 與現行 SRS／URD 的差異

> 歷史註記：本檔為 2026/11/18 的 I2 重估紀錄；當時的使用者需求編號已於需求文件 v2.2 廢除，下表以現行 US 編號標示，FR 編號仍為當時版本。

現行文件把課程查詢、學期計畫、規劃中情境、結構化規則表單列在 I3；本次重估把它們的**最小子集**移入 I2。這是刻意的範圍變更，文件必須同步，不能只改程式。

| 項目 | 現行文件 | 重估後 I2 | 後續 |
| --- | --- | --- | --- |
| 課程查詢 US-08、US-11／FR-07 | I3 完整歷年查詢 | I2 目標系所目錄搜尋（課號／課名／系所／學分／領域） | I3 完整歷年、跨系所、開課頻率 |
| 學期計畫 US-08／FR-08 | I3 | I2 單一計畫、加入／移除／儲存、what-if | I3 多計畫、多學期比較、最佳化 |
| 規劃中情境 FR-04 | I3 | I2 以已儲存計畫重算 `planned` | I3 完整三情境與規劃建議 |
| 缺額候選 US-05、US-08／FR-09 | I3 | I2 從缺額預填課程搜尋條件（nice-to-have 可砍） | I3 候選排序與推薦 |
| 衝堂 FR-10 | I3 | I2 只在有班別時間時標示風險；缺資料顯示「未驗證」 | I3 完整衝堂與週次判斷 |
| 結構化規則編輯器 FR-11／UI-06 | I3 | I2 表單為主、JSON fallback | I3 進階 selector、規則設計器 |
| 課程主檔 | 外部既有資料庫 | I2 建 DB＋bounded ingestion／seed，分類與規劃共用 | I3 全校完整目錄與自動更新 |
| 第三個系所樣本 | I2 三個樣本 | I2 must 兩個（113 資工、115 商船），第三個 nice-to-have | I3 更多系所 |
| AI PDF 規則草稿 US-12、US-14 | I3 | 不變，I3 | I3 |
| 全校完整規則／官方認證 | 範圍外 | 不變，範圍外 | 不做或另案 |

**文件要改的地方**：SRS §2.4、§9.1、§9.2.1、FR-04／07／08／09／10／11 的階段標記、AP-I2 任務表、NFR-07／10 的 I2 驗收、TC-09／16／17；URD §3 的 Iteration 2 段落與 §7 範圍界線；system-design、api-spec、openapi、database-design、ui-ux-spec、test-plan、README、validation evidence。

---

## 3. Must／Nice／Iter3

估算為**人日**，以 5 人團隊、6 個工作日（11/19–11/24）計算；單人執行時必須啟動下面的 cut line。

### 3.1 Must（I2 交付必要）

| ID | 項目 | 現況 | 完成定義 | 估 |
| --- | --- | --- | --- | --- |
| M1 | 課程主檔 schema＋bounded ingestion | 無 DB；`ntou-ais-protocol` 已有 catalog／course detail 解析 | `courses`／`course_offerings`／`course_prerequisites`／`course_aliases` 可查；113 資工與 115 商船有資料；缺欄位標 unknown | 2.0 |
| M2 | 計畫 schema／API／what-if | `student_plans` 表已存在但無 API／UI | 可新增學期、加入／移除課程、儲存、重算 `planned`；缺額收斂可顯示 | 1.5 |
| M3 | 規則包與規則資料品質 | 113 資工 @1／@4；115 商船樣本；微積分與 inner pool 已修 | 兩份通過 `validateBundle`；R13 重複計入、R07 核心 12 至少有資料或明確 unknown；X01／R25 保持可見 | 1.0 |
| S1 | 進度頁 IA／需求樹／缺口優先 | 目前是扁平卡片清單 | 依學分池／必修／共同教育／非學分分組；子節點可展開；顯示 top gaps 與下一步 CTA | 1.5 |
| S2 | 修課紀錄：CSV／手動匯入、待確認隊列 | AIS＋手動 CRUD 已有；CSV 無 | CSV 預覽＋逐列錯誤；待確認篩選；修正後可看到影響的條件 | 1.5 |
| S3 | 規劃頁最小閉環 | 無 | 選學期→搜目錄→加入／移除→存檔→what-if→缺額收斂＋先修／開課風險標示 | 2.0 |
| S4 | 管理員 form-first 規則編輯器 | JSON 編輯器為主 | 表單可編輯 total／pool／credits／courseSet／status／and／or、pools／caps、sources／clauses；JSON fallback；錯誤定位到欄位 | 2.5 |
| S5 | 管理端首頁／審核可讀性 | 已有版本清單、validate、review、publish | 首頁顯示待處理草稿／待審／驗證失敗；review 以人類可讀 diff 分組並有發布前檢查清單 | 1.0 |
| U1 | UI/UX spec 與 design tokens | 已有部分 tokens 與元件 | IA、頁面規格、token、元件清單、四態、a11y、mobile 驗收寫入 ui-ux-spec | 1.0 |
| U2 | 四頁重設計 | 進度／紀錄／管理頁已存在；規劃頁無 | 進度、紀錄、規劃、管理三頁符合新 IA；390×844 與 1366×768 可操作 | 2.0 |
| D1 | 文件同步 | 部分文件已落後 | SRS／URD／system-design／api-spec／openapi／database-design／ui-ux-spec／test-plan／README／evidence 全部標示 I2/I3 與新範圍 | 1.5 |
| D2 | 測試與驗收證據 | 目前 360 項測試 | 新增 catalog／plan／CSV／editor／what-if 測試；`npm test`、`test:db`、build、openapi lint、doc links、E2E 腳本 | 1.5 |

**合計約 18 人日**。5 人 × 6 日＝30 人日，扣除整合與會議仍可容納；若只有 2–3 人，必須啟動 cut line。

### 3.2 Nice-to-have（有時間才做）

- 第三個結構不同系所規則包。
- 課程主檔管理後台（唯讀列表／覆蓋率）。
- CSV 欄位對應精靈（固定欄位之外的格式）。
- 多計畫／多學期比較。
- 先修關係圖與課程路徑視覺化。
- 進階 selector builder（AND 群組、regex、排除條件）。
- 課程目錄覆蓋率與資料新鮮度儀表板。
- 搜尋快取與 <3 秒效能調校（NFR-10 的 I2 子集）。
- 深色模式。

### 3.3 Iter3／範圍外

- 全校所有系所、所有入學年度的完整規則與課程主檔。
- 官方畢業資格認證、與學校系統正式整合、治理／法務／申訴流程。
- AI PDF 規則草稿、AI 個人化推薦、AI 自動發布（永不自動發布）。
- 完整排課最佳化、自動無衝堂課表、拖曳排課、多方案最佳化。
- 轉學分／學分抵免自動化、複雜免修與雙主修規則。
- 通知、行事曆匯出、原生行動 App。

### 3.4 Cut line（進度落後時依序砍）

1. 砍 CSV 欄位對應（保留固定欄位 CSV）。
2. 砍第三個系所樣本。
3. 砍缺額→搜尋預填（保留手動搜尋）。
4. 砍課程主檔管理後台。
5. 砍進階 selector builder（保留 JSON fallback）。
6. 砍多計畫比較。
7. **不可砍**：AIS／手動匯入、待確認、進度缺口、單一計畫 what-if、管理員表單＋發布、四態與 a11y、文件範圍標示。

---

## 4. 課程主檔資料計畫

### 4.1 資料來源

- `C:\Users\tkyke\Desktop\ntou-ais-protocol`：已有公開課程目錄（`readCatalogPage`）、課程大綱（`readCourseDetail`）、課程明細 parser 與 fixture 驗證；欄位含中英文課名、學分、時數、系所、選別、教師、上課時間／地點、先修文字、主領域／子領域、核心能力、永續目標、課程特色領域。
- 使用者提供的 `TKE2240_03.aspx?TYPE=/etc&PKNO=…`（需 session）可作為課程大綱的備援來源；若公開訪客流程失效，使用既有 AIS session 取得。
- 既有 `server/ais/upstream/protocol/ais/course-catalog-*` 解析器與 `ntou-ais-protocol` 同源，優先重用，避免第二套 parser。

### 4.2 Schema 草案

```text
courses
  course_code pk, course_name_zh, course_name_en, credits, hours,
  department, requirement_kind, primary_area, secondary_area,
  curriculum_attribute, english_medium, description,
  objective_zh/en, prerequisites_text_zh/en, core_competencies,
  sustainable_goals, feature_domains, source_pkno, last_seen_term, updated_at

course_offerings
  offering_id pk, course_code fk, term, section, department,
  instructors, requirement_kind, credits, hours,
  enrollment_limit_min/max, enrollment, meeting_slots jsonb,
  classroom, distance_learning, schedule_status,
  source_pkno, fetched_at

course_prerequisites
  course_code, prerequisite_text_zh/en, prerequisite_codes text[],
  source, confidence ('parsed'|'text-only'), updated_at

course_aliases
  ais_course_code, canonical_course_code, course_name,
  reason, source, updated_at

course_catalog_sync_state
  scope (year/term/dept), last_success_at, last_result,
  coverage jsonb, warnings jsonb
```

### 4.3 Ingestion 原則

- 只抓**目標系所／目標學年學期**；以「學年＋學期＋系所」為 partition，記錄覆蓋率。
- 先抓目錄列表，再逐筆抓課程大綱；大綱失敗時保留列表資料並標 `detail_missing`，不補值。
- 先修欄位是自由文字：`prerequisite_text_*` 原樣保留；能解析出課號才寫 `prerequisite_codes`，否則 `text-only`。
- 歷史開課只代表「曾開過」，不宣稱未來會開；缺資料顯示「未驗證」。
- 以 `source_pkno`／identity key 做 idempotent upsert；同一筆衝突進 quarantine，不 last-write-wins。
- 提供 `npm run catalog:ingest -- --year 113 --term 1 --dept cse` 與 dry-run；seed 可從既有 59 筆真實紀錄與官方課程地圖補齊最小可 demo 集合。

### 4.4 分類與規劃的共用

- 分類器可用 catalog 的 `department`／`requirement_kind`／`primary_area`／`secondary_area` 補足 AIS 成績頁沒有的欄位；但**規則包仍是最終採計依據**。
- `course_aliases` 解決同名／課號正規化（例如微積分上／下），不再只用課名猜。
- 規劃頁只從 catalog 搜尋；未收錄課程可手動加入個人紀錄，但標「目錄未收錄，採計待確認」。

---

## 5. UI/UX 重設計方向

### 5.1 Heuristic review（現況問題）

1. **進度頁是扁平清單**：19 個條件等權重，沒有「學分池 → 必修 → 共同教育 → 非學分」層級；使用者看不到「下一步做什麼」。
2. **缺口被截斷**：R04 只顯示前 5 門缺少課程，第 6 門看不到；缺少「顯示全部／依影響排序」。
3. **手動設定藏在 `<details>`**：非學分條件是常見操作，卻要展開才看到；也沒有「為什麼是待確認」的說明。
4. **技術詞彙外洩**：`CE/REQ/ELE`、`CAP-HUM`、`pool`、`clauseId`、`requestId` 直接出現在 UI；一般學生無法理解。
5. **紀錄頁是表格式＋modal**：沒有「待確認」隊列、沒有批次匯入、沒有「這筆紀錄影響哪些條件」；分類下拉使用內部代碼。
6. **管理端 JSON 優先**：validate 頁以整份 JSON 為主，測試紀錄也是 raw JSON；錯誤定位粗，對非工程背景的系所管理員不友善。
7. **review 缺少影響摘要**：diff 偏檔案差異，沒有「哪些條件／學生會受影響」與發布前檢查清單。
8. **四態不一致**：Loading 骨架與實際版面不一定對齊；Empty／Error／無權限的文案與返回路徑不一致；async 儲存缺少 `aria-live` 宣告。
9. **手機版是縮小版**：表格、管理端側欄、長條件卡在 390×844 需要重新排列，而不是橫向捲動。
10. **免責與資料新鮮度不夠顯眼**：「參考用，非官方審核」、同步時間、未分類筆數、衝突應成為持續可見的狀態列，而非藏在頁尾。

### 5.2 資訊架構

**學生端（3 個主入口）**

```text
/            畢業進度（Dashboard）
/records     修課紀錄（含待確認、CSV／手動匯入）
/plan        修課規劃（目錄搜尋 → 計畫 → what-if）
```

- 桌機：頂部導覽＋右側資料狀態；手機：底部 3 個主入口。
- 進度頁結構：
  1. 全域狀態列：資料時間、規則版本、待確認筆數、「參考用」。
  2. Hero：整體狀態、總學分／門檻、尚缺學分、已達成條件數。
  3. **優先處理**：依影響排序的 top 3 缺口，附「找課補缺」。
  4. 條件群組：學分池／指定必修／共同教育／非學分；可收合。
  5. 條件詳情：右側 drawer（桌機）或全頁（手機），含採計／排除、來源條文、手動設定。
- 紀錄頁：摘要列（來源比例、待確認數、最後同步）→ tabs（全部／待確認／已修正／個人新增）→ 搜尋與篩選 → 批次動作（匯入、排除、恢復）→ 列／卡片。
- 規劃頁：學期選擇器 → 左側目錄搜尋＋篩選、右側計畫清單（桌機並列；手機分步）→ 底部 sticky what-if 摘要（總學分變化、缺口收斂、風險數）→ 儲存。

**管理端（3 個主入口）**

```text
/admin                 規則包總覽（待處理、版本、發布狀態）
/admin/validate        草稿編輯（form-first、JSON fallback）＋驗證／測試
/admin/review          審核 diff、核准／退回、發布、稽核
```

- 規則包總覽以「需要我處理」為第一區：待送審、待核准、驗證失敗、草稿閒置。
- 編輯器：左側章節導覽（基本資料／條件樹／採計池與上限／來源與條文／測試案例）；中央表單；右側即時摘要與驗證；上方 sticky 動作列（儲存／驗證／測試／送審）。
- 審核頁：分區人類可讀 diff（條件、池、上限、來源、條文）＋影響摘要＋發布前檢查清單＋確認對話框。
- 稽核頁：時間軸（actor、action、時間、content hash、diff 摘要）。

### 5.3 頁面方向

| 頁面 | 主要改動 |
| --- | --- |
| 畢業進度 | 缺口優先、群組／樹、top gaps CTA、drawer 詳情、狀態列、免責 |
| 修課紀錄 | 待確認隊列、CSV 匯入、批次、影響條件、原始／有效對照、drawer |
| 修課規劃 | 新頁；目錄搜尋、計畫清單、what-if、風險標示、儲存 |
| 管理總覽 | 待處理 dashboard、版本卡、快速建立草稿 |
| 管理編輯 | 表單為主、區塊導覽、inline validation、JSON fallback、即時摘要 |
| 管理審核 | 人類可讀 diff、影響摘要、檢查清單、發布確認、稽核 |

### 5.4 Design tokens

沿用現有 CampusBook 風格，但改成**語意 token**，讓頁面不再直接引用顏色名：

```css
--color-bg, --color-surface, --color-surface-alt
--color-text, --color-text-muted, --color-text-inverse
--color-border, --color-border-strong, --color-focus
--color-primary, --color-primary-hover, --color-primary-tint
--color-success, --color-warning, --color-danger, --color-info
--state-met-fg/bg, --state-unmet-fg/bg, --state-unknown-fg/bg, --state-inprogress-fg/bg
--space-1…12 (4px scale), --radius-sm/md/lg, --shadow-overlay
--fs-xs/sm/body/lg/h3/h2/h1/display
--motion-fast/base, --ease-standard
```

- 狀態一律「文字＋圖示／形狀＋顏色」，不得只靠顏色。
- 數字使用 `tabular-nums`；學分、缺額、日期對齊。
- 焦點環 2px＋offset；觸控目標至少 44×44。
- 對比度至少 4.5:1；`--color-text-muted` 需實測。
- 動態 120–180ms；`prefers-reduced-motion` 全部關閉。
- I2 只做 light theme；dark mode 列 nice-to-have。

### 5.5 元件與四態

- 新增／整理：`PageHeader`、`StatusBar`、`OverallSummary`、`RequirementGroup`、`RequirementCard`、`RequirementDrawer`、`GapList`、`RecordTable`／`RecordCard`、`ImportWizard`、`CourseSearch`、`PlanList`、`WhatIfPanel`、`RiskBadge`、`FormSection`、`SelectorEditor`、`DiffView`、`ApprovalChecklist`、`EmptyState`、`ErrorState`、`PermissionDenied`、`Skeleton`、`Toast`／`LiveRegion`。
- 每個資料頁明確定義 Loading（骨架對齊版面）、Empty（原因＋下一步）、Error（代碼、訊息、requestId、重試）、無權限（角色與返回）。
- 非同步儲存用 `aria-live="polite"` 宣告成功／失敗；對話框要有 focus trap、Esc 關閉、返回焦點。

### 5.6 文案與免責

- 全站狀態列固定顯示：「參考用，非官方畢業審核」。
- 資料時間、規則版本、目標系所／年度、未分類筆數、未解衝突要持續可見。
- 未知一律寫「尚未確認」或「未驗證」，不得寫「無」或「已符合」。
- 課程規劃頁明示：「不保證開課、選課資格、衝堂或畢業審核結果。」

---

## 6. 七天排程與 demo checkpoint

| 日期 | 工作 | Demo |
| --- | --- | --- |
| 11/18（三） | 範圍確認、IA／tokens、DB／API 契約、catalog ingestion spike | 範圍與 schema 投影片 |
| 11/19（四） | migrations、catalog ingestion／seed、plan API skeleton、editor form model | 目錄可查、plan 可存 |
| 11/20（五） | 進度群組／樹、待確認隊列、CSV 匯入、規劃搜尋 UI、管理 editor shell | 匯入→待確認→進度 |
| 11/21（六） | plan 加入／移除／what-if、風險標示、editor 條件樹與 allocation | 規劃缺額收斂 |
| 11/22（日） | 管理 sources／clauses、validation 對應、review diff、responsive／a11y | 管理員發布新版本 |
| 11/23（一） | 整合、E2E、修 bug、文件同步 | 完整學生＋管理員閉環 |
| 11/24（二） | 全測試、openapi lint、doc links、evidence、demo 排練 | 驗收清單 |
| 11/25（三） | buffer、提交 | 最終 demo |

每天結束都必須有一個可 demo 的狀態；不能等到最後一天才整合。

---

## 7. 風險與對策

| 風險 | 影響 | 對策 |
| --- | --- | --- |
| 課程目錄爬取不穩／欄位缺 | 規劃頁資料不足 | bounded crawl、fixture／seed fallback、缺欄位標 unknown、fail-closed |
| 先修是自由文字，非結構化 | 風險判斷不準 | 原文保留＋`text-only`；只有解析出課號才顯示「已知先修」 |
| 7 天要做 catalog＋plan＋editor＋UI | 延期 | 依 §3.4 cut line；form／JSON fallback；平行工作流 |
| 規則資料仍有錯（R13 重複、R07 核心） | Demo 數字不可信 | 列入 M3 must；未修完的條件顯示 unknown，不假裝 met |
| 管理員表單涵蓋不全 | 無法編輯所有規則 | 常見六型節點＋allocation＋sources/clauses；進階用 JSON fallback |
| UI 重設計吃掉功能時間 | 功能延期 | 先 IA／tokens，再逐頁替換；不重寫引擎與 API |
| 多使用者／AIS 憑證限制 | 不能宣稱正式上線 | 文件與畫面明示「單一部署、展示用」 |

---

## 8. I2 完成定義（DoD）

1. 學生：登入／學籍 → AIS 或 CSV／手動匯入 → 待確認分類 → 進度群組／缺口 → 規劃 → 搜尋目錄 → 加入／移除 → what-if → 儲存 → 重整後仍在。
2. 管理員：規則包總覽 → 建立草稿 → 表單編輯 → 驗證 → 測試 → 送審 → 核准 → 發布 → 稽核；學生端改用新版本。
3. 兩個目標系所（113 資工、115 商船）通過結構驗證；其他系所顯示尚未支援。
4. 每個資料頁有 Loading／Empty／Error／無權限；390×844 與 1366×768 可操作；狀態不只靠顏色。
5. 全站顯示「參考用，非官方畢業審核」；未知顯示「尚未確認」。
6. 測試：`npm test`、`npm run test:db`、`npm run build`、openapi lint、doc links、spike 全過；新增 catalog／plan／CSV／editor／what-if 測試。
7. 文件：SRS／URD／system-design／api-spec／openapi／database-design／ui-ux-spec／test-plan／README／validation evidence 已同步 I2/I3 範圍與日期；舊證據保留並加註。
8. 不以部分規則宣稱全校完整檢核，也不宣稱官方畢業認證。

---

## 9. 文件更新清單

| 文件 | 要改的內容 |
| --- | --- |
| `docs/requirements/srd.md`（原 URD／SRS 已合併） | §2.4、§4.3、§9.1、§9.2.1、FR-04／07／08／09／10／11、NFR-07／10、TC-09／16／17；新增 AP-I2-09～12 |
| `docs/design/system-design.md` | catalog／plan 元件、資料流、what-if、editor 架構 |
| `docs/design/api-spec.md`／`openapi.yaml` | `GET /api/courses`、`GET /api/courses/{code}`、plan endpoints、what-if |
| `docs/design/database-design.md` | courses／offerings／prerequisites／aliases／sync state、plan API 對應 |
| `docs/design/ui-ux-spec.md` | 以本文件 §5 重寫 IA、頁面、tokens、元件、四態、a11y |
| `docs/design/test-plan.md` | 新增 catalog／plan／CSV／editor／what-if／a11y 測試案例 |
| `README.md` | I2 範圍、指令（catalog ingest、plan）、已知邊界 |
| `docs/requirements/validation/iteration-2-evidence.md` | 保留 2026/11/17 證據；新增 2026/11/25 前的實作／測試／限制註記 |

---

## 10. 待確認決策

1. 第三個系所樣本是否要在 I2 做？建議 nice-to-have，除非官方來源與課程資料已備妥。
2. CSV 匯入是否要支援欄位對應？建議 I2 固定欄位，對應精靈列 nice-to-have。
3. 管理員表單是否要支援所有 selector 組合？建議常見六型＋pool/cap，進階用 JSON fallback。
4. 課程目錄要抓哪些學年／學期？建議至少 113 資工與 115 商船，外加目前學期；以涵蓋率與 demo 需求為準。
5. 是否要在 I2 修完 R13／R07？建議 yes；至少不能讓 demo 顯示錯誤的達標結果。
