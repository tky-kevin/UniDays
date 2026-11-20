# UI/UX 規格 v2（I2 重設計）

- 日期：2026-11-18
- 狀態：I2 實作基準；取代 `ui-ux-spec.md` 的 IA／頁面結構，舊文件的線稿與歷史段落保留。
- 產品定位：**參考規劃器**。全站固定標示「參考用，非官方畢業審核」。
- 範圍：學生進度／紀錄／規劃三頁；管理端規則包總覽／編輯／審核。課程主檔管理後台列 nice-to-have。

---

## 1. 設計原則

1. **先回答「我還缺什麼、下一步做什麼」**：缺口優先，不是把 19 個條件等權重列出來。
2. **不確定就說不確定**：`met`／`notMet`／`unknown` 三態清楚分開；未知不得寫成「無」或「已符合」。
3. **每個結果都能回查**：條件詳情要能看到採計／排除、來源條文、規則版本與資料時間。
4. **狀態不只靠顏色**：文字＋圖示／形狀＋顏色；鍵盤與螢幕閱讀器可理解。
5. **手機是一等公民**：390×844 主要流程不橫向捲動；表格改成卡片或局部捲動。
6. **管理端表單優先**：JSON 只作進階 fallback，不是一般管理員的主要介面。
7. **不需要的裝飾不做**：用邊框、留白與字級建立層次；I2 不做深色模式。

---

## 2. 資訊架構

### 2.1 學生端

```text
/            畢業進度（Dashboard）
/records     修課紀錄（待確認、CSV／手動匯入、個人修正）
/plan        修課規劃（目錄搜尋 → 計畫 → what-if）
```

- 桌機：頂部品牌＋三個主入口＋右側資料狀態／登入者。
- 手機：底部三個主入口；標題列只留品牌、狀態與選單。
- 條件詳情用 drawer（桌機右側、手機全頁），不另開新頁。

**進度頁由上而下**

1. `StatusBar`：資料時間、規則版本、待確認筆數、未解衝突、「參考用」。
2. `OverallSummary`：整體狀態、總學分／門檻、尚缺學分、已達成條件數。
3. `GapPriority`：依影響排序的 top 3 缺口；每項有「找課補缺」→ `/plan?requirement=…`。
4. `RequirementGroup`：學分池／指定必修／共同教育／非學分；可收合，群組標題顯示 `x/y`。
5. `RequirementCard`：狀態 pill、學分進度、缺額、下一步 CTA；點擊開 `RequirementDrawer`。
6. `TracePanel`：全部採計／排除明細（收合）。

**紀錄頁**

- `RecordsSummary`：來源比例（AIS／手動／種子）、待確認數、最後同步。
- `Tabs`：全部／待確認／已修正／個人新增。
- `RecordToolbar`：搜尋、狀態篩選、CSV 匯入、新增個人紀錄。
- `RecordTable`（桌機）／`RecordCard`（手機）：課名、課號、學分、分類、狀態、來源、影響條件數。
- `RecordDrawer`：原始／有效對照、修正表單、恢復原始值、關聯條件。
- `ImportWizard`：上傳 CSV → 欄位預覽 → 逐列錯誤 → 確認匯入。

**規劃頁**

- `TermSelector`：目前／未來學期；可新增學期（文字輸入 `115-1`）。
- 桌機雙欄：左 `CourseSearch`（搜尋＋篩選：系所、選別、領域、學分、是否本學期開課），右 `PlanList`。
- 手機：先搜尋，加入後切到計畫清單；底部 sticky `WhatIfSummary`。
- `PlanItem`：課名、學分、班別、風險 badge（先修／開課／衝堂／已修）、移除。
- `WhatIfSummary`：總學分前後、缺口收斂清單（每個 requirement 的 before→after）、風險數、儲存按鈕。
- `RiskNotice`：沒有班別時間時寫「未驗證」，不寫「無衝堂」。

### 2.2 管理端

```text
/admin                 規則包總覽（待處理、版本、發布狀態）
/admin/validate        草稿編輯（form-first、JSON fallback）＋驗證／測試
/admin/review          審核 diff、核准／退回、發布、稽核
```

- `AdminShell` 側欄：規則版本／驗證與測試／審核與發布；手機改為頂部下拉。
- 總覽第一區是「需要我處理」：待送審、待核准、驗證失敗、草稿閒置。
- 編輯器：左章節導覽、中央表單、右側即時摘要；上方 sticky 動作列。
- 審核：分區 diff、影響摘要、發布前檢查清單、確認對話框。
- 稽核：時間軸。

---

## 3. 頁面規格

### 3.1 畢業進度 `/`

| 區塊 | 內容 | 狀態 |
| --- | --- | --- |
| StatusBar | 資料時間、規則版本、待確認、衝突、免責 | loading 顯示 skeleton；error 顯示重試 |
| OverallSummary | overall、總學分、缺額、條件達成數 | 無資料顯示空狀態 |
| GapPriority | top 3 notMet／unknown，依 gap 與 required 排序 | 沒有缺口顯示「目前沒有已知缺口」 |
| RequirementGroup | 群組、子條件、展開／收合 | 群組內 empty 顯示「此群組沒有條件」 |
| RequirementDrawer | 門檻、採計、排除、來源、手動設定 | 讀取中、儲存中、失敗可重試 |
| TracePanel | 全部 trace | 沒有 trace 隱藏 |

排序：required notMet → required unknown → optional notMet → optional unknown → met。同狀態內依 gap 由大到小。

### 3.2 修課紀錄 `/records`

- Tabs 的「待確認」只顯示 `category=unknown` 或分類原因未定的紀錄。
- 修正分類後即時更新受影響條件數；不要求重新同步。
- CSV 固定欄位：`courseCode,courseName,credits,category,status,term`；缺欄位逐列錯誤，不部分匯入。
- 刪除只允許 `manual:`；AIS 紀錄用排除或恢復。

### 3.3 修課規劃 `/plan`

- 搜尋結果顯示「目錄已收錄」與「最近開課學期」；沒收錄不顯示假資料。
- 加入計畫前檢查：已修過 → 提示；同課重複 → 阻止；無該學期班別 → 允許但標 `offering=historical/unknown`。
- what-if 以 `scenario=planned&planTerm=…` 取得；同時取 `inProgress` 作 before 基準。
- 缺口收斂只列有變化的 requirement；沒有變化顯示「目前計畫沒有改變已知缺口」。
- 儲存失敗保留畫面上的計畫，顯示重試；不以 toast 假裝成功。

### 3.4 管理端 `/admin`

- 規則包卡：標題、bundleId、系所／年度、最新版本、狀態、待處理 badge、主要動作。
- 第一區「需要我處理」：`draft` 超過 3 天、`in-review` 待核准、驗證失敗、尚無發布版本。
- 建立草稿後直接進編輯器；不要只留在清單。

### 3.5 管理端編輯 `/admin/validate`

- 左章節：基本資料／條件樹／採計池與上限／來源與條文／測試案例。
- 中央表單：
  - 條件節點：id、名稱、kind、clauseId、required、min、poolId、selectors、courses、mode、statusKey。
  - `and`／`or`：子節點新增／刪除／排序。
  - allocation：totalMin、precedence、pools、caps。
  - sources／clauses：列表＋新增／編輯。
- 右側：即時摘要（條件數、池、上限、未對應 clause）、驗證錯誤、變更狀態。
- 上方：儲存草稿／驗證／測試／送審；只有驗證與測試通過才啟用送審。
- JSON tab：完整 payload 編輯；儲存前跑同一套結構驗證；錯誤定位到 JSON path。

### 3.6 管理端審核 `/admin/review`

- 分區 diff：基本資料、條件、池、上限、來源、條文；每區顯示新增／修改／刪除。
- 影響摘要：受影響 requirement 數、selector 變更、來源變更、可能改變的學生範圍（若有資料）。
- 發布前檢查清單：已驗證、已測試、來源可追溯、無未解衝突、diff 已看過。
- 發布確認：版本號、取代的舊版、是否 proxy；確認後才送出。

---

## 4. Design tokens

以語意命名；頁面不得直接使用顏色名稱。保留現有 CampusBook 風格（白底、藍色主色、細灰框、3–4px 圓角）。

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

規則：
- 數字一律 `font-variant-numeric: tabular-nums`。
- 內文最小 13px；主要內文 15px；行高標題 1.3、內文 1.6。
- 觸控目標至少 44×44；桌面行內按鈕可 36px，但需有足夠間距。
- 對比至少 4.5:1；`--color-text-muted` 需用實際色碼驗證。
- 焦點環 2px＋offset 2px；不得移除 outline 而不補替代。
- `prefers-reduced-motion: reduce` → 全部 transition/animation 關閉。

---

## 5. 元件清單

**沿用／整理**

- `AppShell`、`AdminShell`、`Alert`、`EmptyState`、`Skeleton`、`ErrorState`、`Icon`、`ProfileForm`、`SyncDialog`、`DemoIdentitySwitch`。

**新增**

| 元件 | 用途 |
| --- | --- |
| `StatusBar` | 資料時間、規則版本、待確認、衝突、免責 |
| `OverallSummary` | 整體狀態與總學分 |
| `GapPriority` | top gaps 與下一步 CTA |
| `RequirementGroup` | 群組／樹 |
| `RequirementCard` | 單一條件卡 |
| `RequirementDrawer` | 條件詳情與手動設定 |
| `RecordSummary`／`RecordToolbar`／`RecordDrawer` | 紀錄頁 |
| `ImportWizard` | CSV 匯入 |
| `TermSelector`／`CourseSearch`／`PlanList`／`PlanItem`／`WhatIfSummary`／`RiskBadge` | 規劃頁 |
| `FormSection`／`SelectorEditor`／`NodeEditor`／`AllocationEditor`／`SourceEditor` | 管理端表單 |
| `DiffView`／`ImpactSummary`／`ApprovalChecklist` | 管理端審核 |
| `Toast`／`LiveRegion` | 非同步結果宣告 |

---

## 6. 四種狀態

每個資料頁都要明確定義；不能只做 Empty。

| 狀態 | 規格 |
| --- | --- |
| Loading | 骨架與實際版面同尺寸；不要用全頁 spinner 取代版面 |
| Empty | 圖示＋標題＋原因＋下一步；例如「尚未同步 → 同步 AIS」 |
| Error | 錯誤碼、使用者可讀訊息、requestId、重試；不得顯示 stack |
| 無權限 | 說明角色與需要的權限、返回入口；不顯示資料 |

非同步儲存：
- 儲存中：按鈕 disabled＋「儲存中…」。
- 成功：`aria-live="polite"` 宣告「已儲存」；不只用顏色。
- 失敗：保留輸入內容、顯示錯誤與重試。

---

## 7. 無障礙與響應式

- 目標：WCAG 2.1 AA 的實務子集。
- 所有互動元素可用鍵盤操作；Tab 順序符合視覺順序。
- 對話框／drawer：focus trap、Esc 關閉、關閉後焦點回原元素。
- 表單：`label` 對應、錯誤以 `aria-describedby` 連結、必填以文字說明。
- 表格：`caption`、`th scope`；手機改成卡片時保留欄位標籤。
- 狀態 pill：文字＋顏色；不得只靠紅／綠。
- 圖表／進度條：提供文字替代（`aria-hidden` 的視覺條＋可讀文字）。
- 斷點：`1150px`、`900px`（管理側欄改橫向）、`580px`。
- 驗收尺寸：`1366×768`、`390×844`；核心流程不得橫向溢位。

---

## 8. 文案

- 全站狀態列：「參考用，非官方畢業審核」。
- 未知：「尚未確認」；未驗證：「未驗證」；不要寫「無」。
- 同步失敗：「保留前次資料，這次沒有更新」。
- 規劃頁：「不保證開課、選課資格、衝堂或畢業審核結果」。
- 管理端發布：「發布後學生端會改用新版本；舊版保留為 superseded」。

---

## 9. 實作順序

1. tokens 與共用元件（StatusBar、四態、drawer、form section）。
2. 進度頁：StatusBar → OverallSummary → GapPriority → RequirementGroup/Drawer。
3. 紀錄頁：summary、tabs、待確認、CSV、drawer。
4. 規劃頁：TermSelector、CourseSearch、PlanList、WhatIfSummary、風險 badge。
5. 管理端：總覽待處理 → 表單編輯器 → 審核 diff。
6. 全頁 a11y／390×844 檢查與截圖。

每完成一頁就保留可 demo 狀態；不要等全部頁面完成才整合。
