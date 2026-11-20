# UI/UX 規格

> 2026-11-18：I2 重設計的 IA、頁面規格、語意 tokens、元件與四態驗收以 [ui-ux-spec-v2.md](ui-ux-spec-v2.md) 為準；本文件的線稿、歷史決策與既有段落保留，逐步併入 v2。

Extends: system-design.md §11（介面設計）

NTOUER Academic Planner｜Iteration 2｜2026/11/17

本文件把「畫面長什麼樣」從 11 張線稿與 `src/styles.css` 抽成可實作的規則：sitemap、使用流程、design tokens、元件清單、四種狀態（Loading／Empty／Error／無權限）與無障礙要求。

**線稿沿用、不重畫。** 線稿是需求的視覺依據（放在 [docs/requirements/wireframes/](../requirements/wireframes/index.html)），本文件只補它們沒說的部分：顏色、間距、狀態、鍵盤與對比。

前置決策見 [ADR-0003](adr/0003-google-oidc-identity.md)（登入與工作階段）、[api-spec.md](api-spec.md)（錯誤碼決定畫面文案）、[database-design.md](database-design.md)（資料形狀）。

---

## 1. 設計原則

1. **沿用既有視覺語言。** 顏色、字體、卡片與表格樣式都取自 `src/styles.css`，不引入第二套設計系統。
2. **狀態不只靠顏色。** 每個狀態同時有文字標籤（通過／不通過／尚未確認），顏色只是輔助。
3. **不確定就顯示不確定。** 引擎三態（`met`／`notMet`／`unknown`）在畫面上必須看得出來哪一個是「還不知道」，不能與「沒通過」混用（NFR-06）。
4. **每次結果都能回查。** 規則版本、來源、同步時間必須顯示在結果附近，不是藏在設定頁。
5. **手機優先可操作。** 390×844 下主要流程不需橫向捲動；寬表格可局部捲動但要有提示（NFR-07）。

## 2. Sitemap

```mermaid
graph TD
    login["登入 /login"] --> oidc["Google OIDC"]
    oidc --> progress["畢業進度 /progress<br/>UI-02"]
    progress --> detail["條件詳情 /progress/:requirementId<br/>UI-03"]
    progress --> records["修課紀錄 /records<br/>UI-04"]
    progress --> courses["課程搜尋 /courses<br/>UI-05"]
    progress --> plan["修課計畫 /plans<br/>UI-05"]
    records --> sync["資料同步 /sync<br/>UI-01"]
    detail --> source["來源檢視（面板）"]
    admin["規則管理 /admin/rules<br/>UI-06"] --> edit["草稿編輯 /admin/rules/:versionId<br/>UI-06"]
    edit --> validate["驗證與測試 /admin/rules/:versionId/validate<br/>UI-08"]
    validate --> review["審核與差異 /admin/rules/:versionId/review<br/>UI-09"]
    review --> audit["稽核紀錄 /admin/audit<br/>UI-10"]
    audit --> admins["管理員指派 /admin/departments<br/>UI-11"]
    progress --> error["401 / 403 / 404 / 500"]
    admin --> error
```

| 線稿 | 頁面 | 角色 | 主要動作 |
| --- | --- | --- | --- |
| [UI-01](../requirements/wireframes/assets/ui01-sync.png) | 登入與資料同步 | 學生 | 登入、同步、看快照時間 |
| [UI-02](../requirements/wireframes/assets/ui02-progress.png) | 畢業進度首頁 | 學生 | 切換三情境、看缺額 |
| [UI-03](../requirements/wireframes/assets/ui03-override.png) | 條件詳情與手動設定 | 學生 | 看門檻與採計、設覆蓋 |
| [UI-04](../requirements/wireframes/assets/ui04-records.png) | 修課紀錄 | 學生 | 原始／修正對照、恢復 |
| [UI-05](../requirements/wireframes/assets/ui05-plan.png) | 課程搜尋與學期規劃 | 學生 | 搜尋、加入計畫 |
| [UI-06](../requirements/wireframes/assets/ui06-rules.png) | 規則管理與草稿 | 系所管理員 | 編輯草稿、預覽 |
| [UI-08](../requirements/wireframes/assets/ui08-admin-validate.png) | 規則驗證與測試 | 系所管理員 | 跑驗證與案例、送審 |
| [UI-09](../requirements/wireframes/assets/ui09-admin-review.png) | 審核與差異 | 系所管理員 | 核准／退回、看 diff |
| [UI-10](../requirements/wireframes/assets/ui10-admin-audit.png) | 稽核紀錄 | 系所管理員／系統管理員 | 看版本時間軸 |
| [UI-11](../requirements/wireframes/assets/ui11-admin-admins.png) | 系所管理員指派 | 系統管理員 | 指派／撤銷 |
| [UI-07](../requirements/wireframes/assets/ui07-demo.png) | I1 Demo（歷史） | 展示 | 保留為 I1 對照 |

## 3. 使用流程

### 3.1 學生：從登入到看見缺額

```mermaid
flowchart TD
    a["開啟網站"] --> b{"有工作階段？"}
    b -- 否 --> c["導向 Google 登入"]
    c --> d{"登入成功？"}
    d -- 否 --> e["登入失敗頁<br/>不顯示技術細節"]
    d -- 是 --> f["畢業進度頁"]
    b -- 是 --> f
    f --> g{"有已發布規則？"}
    g -- 否 --> h["顯示「此系所／年度尚無規則」<br/>不套用其他年度"]
    g -- 是 --> i["顯示三情境進度與缺額"]
    i --> j["點條件 → 條件詳情"]
    j --> k["來源面板：條文與官方定位"]
    i --> l["同步教務資料"]
    l --> m{"同步成功？"}
    m -- 是 --> n["更新快照時間並重新檢核"]
    m -- 否 --> o["保留前次快照＋重試入口<br/>時間不更新（TC-12）"]
```

關鍵規則：沒有適用規則時**不改套其他年度**；同步失敗**不清空**既有資料；未知狀態顯示「尚未確認」而不是「未通過」。

### 3.2 管理員：從草稿到發布

```mermaid
flowchart TD
    s["建立草稿"] --> v{"結構驗證"}
    v -- 失敗 --> v1["錯誤清單：指出條文／節點／selector"]
    v1 --> s
    v -- 通過 --> t{"測試案例"}
    t -- 未過 --> t1["逐項失敗結果，不能送審"]
    t1 --> s
    t -- 全過 --> sub["送審"]
    sub --> rev{"系所管理員審核"}
    rev -- 退回 --> rej["退回並留下原因"]
    rej --> s
    rev -- 核准 --> pub{"發布者有權限？"}
    pub -- 否 --> p1["後端拒絕並記錄"]
    pub -- 是 --> p2["發布新版本；舊版標 superseded"]
    p2 --> p3["學生端改用新版並重新檢核"]
```

關鍵規則：送審按鈕只在驗證與測試都通過後出現；發布後不可原地修改；系統管理員代理發布必須標示「未經系所審核」。

## 4. Design tokens

### 4.1 現況來源

`src/styles.css` 的顏色已全部走 token。2026/11/18 起對齊 CampusBook 參考稿：白底、藍色主色、細灰框、3–4px 圓角與較緊湊的字級。

| Token | 值 | 用途 |
| --- | --- | --- |
| `--ink` | `#23282d` | 標題、主要數字、深色底 |
| `--fg` | `#2b2f33` | 內文 |
| `--muted` | `#7a838d` | 次要文字、說明 |
| `--line` | `#e2e6ea` | 卡片與區塊邊框 |
| `--line-subtle` | `#eef0f3` | 區塊內分隔線 |
| `--line-strong` | `#cfd6dd` | 輸入框、次要按鈕邊框 |
| `--teal` | `#4a6fa5` | 主色：主要動作、選取態、達標 |
| `--teal-hover` | `#3d5f90` | 主色 hover |
| `--teal-active` | `#2f4f7a` | 主色 active |
| `--teal-tint` | `#e8eef7` | 主色淡底 |
| `--teal-soft-border` | `#b9c8dc` | 主色淡框 |
| `--warning` / `-tint` | `#8a6a2f` / `#fbf3e6` | 警示文字與底 |
| `--bg` / `--surface` | `#ffffff` | 頁面與卡片底 |
| `--surface-alt` | `#f7f8fa` | 管理端側欄、表頭、說明區 |
| `--surface-hover` | `#f4f6f8` | 清單項 hover |
| `--tag-bg` | `#eef1f5` | 標籤底 |
| `--focus` | `#4a6fa5` | 鍵盤焦點環（2px、offset 2px） |
| `--state-met-fg` / `-bg` | `#4b6b4b` / `#e9f0e9` | 狀態：及格／達標 |
| `--state-unmet-fg` / `-bg` | `#8a4b4b` / `#f5eaea` | 狀態：不及格／未達標 |
| `--state-unknown-fg` / `-bg` | `#5b6470` / `#eef1f5` | 狀態：尚未確認 |
| `--notice-fg` / `-bg` / `-border` | `#5b6470` / `#fafbfc` / `#eef0f3` | 檢核範圍提示條 |
| `--track` | `#e7ebef` | 進度條底 |

**刻意不用陰影**：層次靠 1px 邊框與白／淡灰底區分；不使用藍色漸層或大面積裝飾。

### 4.2 字體

| Token | 值 | 用途 |
| --- | --- | --- |
| `--font-sans` | `"Microsoft JhengHei", "Noto Sans TC", "PingFang TC", sans-serif` | 全部文字 |
| `--num` | `font-variant-numeric: tabular-nums` | 所有數字（學分、筆數、日期） |

**字級**

| 角色 | Token | 值 |
| --- | --- | --- |
| 學分大數字 | `--fs-display` | `2.125rem` / `700` |
| 頁面主標 | `--fs-h1` | `1.625rem` / `700` |
| 品牌標題 | `--fs-h2` | `1.25rem` / `700` |
| 區塊標題 | `--fs-h3` | `1rem` / `700` |
| 內文 | `--fs-body` | `.9375rem` / `400` |
| 說明與表格 | `--fs-sm` | `.875rem` / `400` |
| 標籤與輔助 | `--fs-xs` | `.8125rem` / `400` |

字重只用 `400`／`600`／`700`；標題與主要數字用 `700`，次要強調用 `600`。行高：標題 `1.3`、內文 `1.6`、長文 `1.8`。

### 4.3 間距與尺寸

| Token | 值 | 用途 |
| --- | --- | --- |
| `--space-1` … `--space-12` | `4, 8, 12, 16, 20, 24, 28, 32, 40, 48` px | 以 4px 為基數 |
| `--radius-surface` | `4px` | 面板、卡片 |
| `--radius-block` | `4px` | 摘要區、提示區 |
| `--radius-control` | `3px` | 按鈕、輸入框、清單項 |
| `--radius-tag` | `2px` | 標籤、狀態徽章 |
| `--border` | `1px solid var(--line)` | 所有邊框 |
| `--focus-ring` | `2px solid var(--focus)` ＋ `outline-offset: 2px` | 鍵盤焦點 |

### 4.4 版面與斷點

| 項目 | 值 |
| --- | --- |
| 內容寬度 | `min(1200px, 100% - 80px)`；≤1150px 為 `100% - 48px`；≤580px 為 `100% - 32px` |
| 學生端版面 | 單欄，條件卡 `repeat(auto-fill, minmax(300px, 1fr))` |
| 管理端版面 | `206px` 側欄 ＋ `1fr` 內容；上方 `54px` 工具列 |
| 斷點 | `1150px`、`900px`（管理端側欄改橫向）、`850px`、`580px` |
| 按鈕高度 | 主要 `42px`；次要 `38px`；行內按鈕 `36px`；小按鈕 `30px` |

驗收尺寸：`1366×768` 與 `390×844`（NFR-07）。

### 4.5 動態

| Token | 值 | 用途 |
| --- | --- | --- |
| `--motion-fast` | `140ms ease-out` | hover、選取、按鈕底色 |
| 減少動態 | `@media (prefers-reduced-motion: reduce)` → `transition: none` | 已實作 |

## 5. 元件清單

現有元件（I1，`src/components/`）與 I2 需要補的元件。**已存在的不重寫，只補缺的。**

| 元件 | 現況 | I2 需要 | 對應 |
| --- | --- | --- | --- |
| `App`（殼層） | 標題列、測試提示條、頁尾、skip link | 加登入狀態與角色入口 | UI-01 |
| `Icon` | 5 個圖示（book／arrow／check／info／file），`aria-hidden` | 加 sync、clock、warning、search、lock | 全部 |
| `RulesPanel` | 規則版本、三條門檻、來源與範圍 | 顯示完整 46 條的摘要與「查看全部」 | UI-02、UI-06 |
| `SamplePicker` | 7 組樣本，`aria-pressed` 選取 | 改為「情境切換」與「學期選擇」 | UI-02、UI-05 |
| `RecordTable` | 表格、狀態徽章、排除原因、空資料列 | 原始／修正對照、可編輯 | UI-04 |
| `ResultCard` | 已取得／門檻、進度條、缺額、採計明細 | 條件詳情、覆蓋設定、來源連結 | UI-02、UI-03 |
| — | 無 | **`Alert`**：`info`／`warning`／`error` 三種語意的提示條（統一現在的 `.test-notice`／`.pending-feedback`／`.audit-summary`） | 全部 |
| — | 無 | **`EmptyState`**：圖示＋標題＋說明＋（可選）動作（從 `.empty-records` 抽出） | 全部 |
| — | 無 | **`Skeleton`**／**`LoadingBlock`**：載入中的佔位 | 全部 |
| — | 無 | **`ErrorState`**：錯誤碼、訊息、`requestId`、重試 | 全部 |
| — | 無 | **`PermissionDenied`**：無權限說明與返回 | UI-06～11 |
| — | 無 | **`SourcePanel`**：條文卡與官方定位（來源檢視） | UI-03、UI-09 |
| — | 無 | **`VersionBadge`**：版本、`proxy` 標示、發布時間 | UI-02、UI-09、UI-10 |
| — | 無 | **`DiffView`**：新增／變更／刪除／不變的結構比較 | UI-09 |
| — | 無 | **`StepIndicator`**：把 `.workflow` 抽成可重用（管理端也有一條狀態流程） | UI-08、UI-09 |

## 6. 四種狀態

每個需要資料的畫面都必須明確定義這四態。**現在的程式碼只有 Empty 與部分待檢核態，沒有 Loading 與 Error。**

### 6.1 Loading

| 項目 | 規格 |
| --- | --- |
| 觸發 | 首次載入、同步中、送審中 |
| 視覺 | 骨架佔位（不清空既有內容）；超過 300ms 才出現，避免閃爍 |
| 文案 | 「正在載入畢業規則…」「正在同步教務資料…」 |
| a11y | 容器 `aria-busy="true"`；狀態區 `role="status"` 播報；不用只有轉圈的動畫 |
| 禁止 | 不要把「載入中」畫成「0 學分」——空值與未載入必須不同 |

### 6.2 Empty

| 情境 | 文案 | 動作 |
| --- | --- | --- |
| 沒有修課紀錄 | 「此樣本沒有修課紀錄」＋「仍可執行檢核，查看零學分時的缺額」 | 執行檢核（已實作） |
| 尚無規則 | 「此系所／年度尚無已發布規則」 | 聯絡管理者（**不改套其他年度**） |
| 搜尋無結果 | 「找不到符合的課程」 | 清除條件 |
| 尚無計畫 | 「尚未建立修課計畫」 | 開始規劃 |
| 尚無稽核紀錄 | 「這個版本還沒有操作紀錄」 | — |

### 6.3 Error

| 項目 | 規格 |
| --- | --- |
| 來源 | `api-spec.md` 的 `error.code`（前端依 code 分支，不依 message） |
| 視覺 | `Alert` 的 error 語意（深紅字＋淺底），不取代整個頁面（除非 401 需導向登入） |
| 文案 | 說明「發生什麼」＋「接下來能做什麼」，附 `requestId` 供回報 |
| 重試 | 只有 `retryable: true`（如 `SYNC_FAILED`）才顯示重試按鈕 |
| 禁止 | 不得顯示 stack、SQL、內部路徑或帳密（NFR-04）；不得把未知資料說成失敗 |

### 6.4 無權限

| 情境 | 顯示 |
| --- | --- |
| 401（`AUTH_REQUIRED`） | 直接導向登入，不顯示錯誤細節 |
| 403（`AUTH_FORBIDDEN`／`AUTH_DEPT_OUT_OF_SCOPE`） | 「你沒有這個系所的發布權限」＋返回上一頁；**選單不顯示入口，但後端仍會拒絕** |
| 學生看到管理端網址 | 403 頁面，不洩漏該頁存在哪些功能 |

UI 隱藏只是體驗，不是授權（system-design.md §8）。無權限頁面必須存在，否則後端的拒絕在前端看起來會像當機。

## 7. 無障礙（WCAG 2.2 AA）

### 7.1 已具備

| 項目 | 現況 |
| --- | --- |
| 跳至主要內容 | `.skip-link`，聚焦時才顯示 |
| 焦點可見 | 全域 `:focus-visible` `3px` 外框、offset `4px` |
| 螢幕閱讀器文字 | `.sr-only` 用於表格 `caption` |
| 選取狀態 | 樣本按鈕有 `aria-pressed`，不只靠顏色 |
| 動態播報 | 結果區 `role="status"` ＋ `aria-live="polite"` ＋ `aria-atomic` |
| 表格語意 | `th` 帶 `scope="col"`／`scope="row"`；可捲動區有 `role="region"`、`aria-label`、`tabIndex` |
| 圖示 | 全部 `aria-hidden="true"`，文字標籤另存 |
| 減少動態 | `prefers-reduced-motion` 已關閉轉場 |
| 文字間距 | `p` 行高 `1.7`，符合可讀性建議 |

### 7.2 對比（實測值，非估計）

以 WCAG 相對亮度公式計算，文字需 ≥ 4.5:1、非文字元件需 ≥ 3:1：

| 前景／背景 | 比值 | 判定 |
| --- | --- | --- |
| `--ink` on white | 13.26 | ✅ |
| `--fs-body` on `--bg` | 10.85 | ✅ |
| `--teal` on white | 6.20 | ✅ |
| `--teal` on `--teal-tint` | 5.52 | ✅ |
| 白字 on `--teal`（主要按鈕） | 6.20 | ✅ |
| `--muted` on white | 5.20 | ✅ |
| `--muted` on `--bg` | 4.79 | ✅（**餘裕僅 0.29**） |
| `--warning` on `--warning-tint` | 5.59 | ✅ |
| 狀態徽章：及格／不及格／未知 | 6.38／5.90／5.75 | ✅ |
| 測試提示條文字 | 6.31 | ✅ |
| 待檢核提示 | 5.60 | ✅ |
| `--focus` on white | 4.70 | ✅ |
| `--focus` on `--bg` | 4.32 | ✅（非文字，門檻 3:1） |
| 空狀態圖示 | 3.65 | ✅（非文字，門檻 3:1） |

### 7.3 三個已量到的缺口（前兩個已修）

| 缺口 | 實測 | 影響 | 建議 |
| --- | --- | --- | --- |
| 待檢核的學分數字 `#95a7af` on white | **2.49** | 大號文字（`2.3rem`／`700`）也需 3:1，這裡不合格 | **已修**：改為 `--state-pending-dim` `#74898f`（3.67） |
| 步驟圓圈邊框 `#bac9cd` on white | **1.70** | 非文字元件需 3:1；圓圈本身只是裝飾（旁邊有文字標籤），但若拿掉文字就會只剩 1.7 | **已修**：改為 `--step-border` `#78898f`（3.64），連接線仍用 `--line-strong` |
| 卡片邊框 `#d9e2e5` on white | **1.32** | 卡片不是互動元件、內容有文字，屬可接受的裝飾邊框 | 不改；但**不可**用邊框單獨表達選取或狀態 |

`--muted` on `--bg` 只有 4.79，**不得再調亮**。任何新增的灰階文字都要先算過比值。

### 7.4 待補

| 項目 | 現況 | I2 要做 |
| --- | --- | --- |
| 觸控目標 ≥ 24×24（WCAG 2.2 SC 2.5.8） | 主要按鈕 46–66px ✅；`summary` 展開 24px（手機 32px）✅ | 新增的圖示按鈕需維持 ≥ 24px |
| 表單錯誤與說明 | I2 才有表單 | 每個欄位要有 `aria-describedby` 與錯誤訊息關聯 |
| 焦點順序 | 目前無管理端 | 管理端多步驟流程需測 Tab 順序與焦點還原 |
| 錯誤訊息播報 | 無 Error 態 | `role="alert"` 或 `aria-live="assertive"` |
| 語言標記 | `index.html` 已是 `<html lang="zh-Hant">` | 維持；未來若拆出獨立頁面也要設 |

## 8. 文案規則

| 規則 | 例子 |
| --- | --- |
| 用「尚未確認」而不是「未通過」 | 未知狀態不得等於失敗 |
| 說明「還沒做的事」而不是「失敗」 | 「尚未執行檢核」而非「檢核失敗」 |
| 數字一律附單位 | 「缺 3 學分」而非「缺 3」 |
| 日期附時間 | 「2026/11/16 03:20」而非「今天」 |
| 代理發布必須寫出來 | 「未經系所管理者審核」 |
| 測試資料必須標示 | 「開發測試規則，僅檢核部分條件」（已實作） |

## 9. 與其他文件的界線

| 事實 | Owner |
| --- | --- |
| 顏色、字級、間距、斷點、元件與狀態 | **本文件** |
| 畫面配置與資訊層級 | 11 張線稿（[wireframes](../requirements/wireframes/index.html)） |
| 錯誤碼與其觸發條件 | [api-spec.md](api-spec.md) |
| 三態的判定規則 | [system-design.md](system-design.md) §5.2 |
| 權限矩陣 | [system-design.md](system-design.md) §8 |
| 資料欄位 | [database-design.md](database-design.md) |

## 10. 視覺方向（未決）

目前的介面**乾淨、可讀、對比合格，但沒有辨識度**。這不是缺陷：I1／I2 的目標是可驗證，不是好看。但若要「有特色」，就得選一個方向並承擔它的代價。

以下每個方向都以「對這個產品的適配度」評估，而不是以流行度。

| 方向 | 適配度 | 做得好長什麼樣 | 代價／風險 |
| --- | --- | --- | --- |
| **微互動 ＋ 智慧型 UX** | ★★★★★ | 條件索引可跳轉、情境切換有 morph、版本時間軸可預覽 diff | 工時在「想清楚動線」，不在視覺 |
| 半透明／玻璃擬態 | ★★★☆☆ | sticky 導覽列在捲動時才玻璃化、浮層用 `backdrop-filter` | **大面積使用會掉對比**；本文件 §7 的 AA 會失守，只能局部 |
| 粗曠主義 | ★★☆☆☆ | 大字級、硬邊框、單色塊、錯位 | 與「官方學術資料、可信任」的調性衝突；評審容易覺得輕浮 |
| 黏土擬態 | ★☆☆☆☆ | 大量內陰影／高光做出的軟質感 | 時間成本最高（每個元件都要微調）；與「嚴肅數字」衝突 |
| 復古 | ★☆☆☆☆ | 紙張紋理、襯線字、暖色 | 與已核定的 11 張線稿視覺語言直接衝突 |

### 10.1 建議方向：工具型的微互動

不換皮，改用「**資料密度高的工具**」這個定位——像 IDE 或專業軟體那樣，靠**動線效率**而不是裝飾來產生記憶點。三個具體做法都直接對應現有規格：

| 做法 | 內容 | 對應 |
| --- | --- | --- |
| **條件索引（mini-map）** | 條件清單右側一條可點的 timeline，缺額項目標紅點，點了直接跳到該條件 | UI-02、46 條條件清單 |
| **情境 morph** | `completed`／`inProgress`／`planned` 切換時，學分數字滾動、進度條形變，不整塊重繪 | system-design.md §5.2 的三情境 |
| **版本時間軸預覽** | 滑過審核節點浮出該次 diff 摘要，不必開新頁 | UI-09、UI-10 |

再加上**一個**視覺記憶點就夠（不要整站做）：

- 條件卡左側一條 2px 的「採計進度」accent bar，顏色隨 `met`／`notMet`／`unknown` 變化；或
- sticky 導覽在捲動超過 80px 後才玻璃化（單處使用，不影響 §7 的對比結論）。

### 10.2 約束

1. **任何玻璃或半透明都必須重算對比**：`backdrop-filter` 之下的實際底色會變，§7.2 的實測值不再成立。
2. **動畫必須尊重 `prefers-reduced-motion`**（已在 `styles.css` 實作，新動畫要沿用同一條媒體查詢）。
3. **不得為了風格犧牲三態可辨識性**：顏色可以變，但「尚未確認」與「未通過」必須一眼可分。
4. **線稿不動**：11 張線稿是需求依據，風格化是在實作層，不改線稿。

### 10.3 何時做

I2 截止 2026/11/25，Step 7～10 仍需時間，**本輪不做視覺風格化**。建議排在 I2 交付後或 I3，並以「完成任務的步驟數」或「可重播的互動錄影」作為驗收，而不是「看起來比較酷」。
## 11. 待確認

1. **字級與間距已收斂**（§4.2）。若某個畫面覺得比例不對，改成逐頁微調單一 token 的對應值即可，不需要再全域替換。
2. **深色模式**：現有 token 可以支援，但沒有需求來源（SRS 未列）。不做，除非你要求。
3. **元件庫或手寫 CSS**：目前是手寫 CSS ＋ 區域 class。I2 若要加 10 個元件，是否導入元件庫（如 Radix／shadcn）需要決定；本文件先假設**維持手寫**，避免引入新的建置負擔。
4. **管理端與學生端是否共用同一套版面**：線稿顯示共用視覺語言；本文件假設共用 token 但各自有版面，不強制同一 shell。

## 12. I2 收尾實作（2026/11/17）

### 12.1 學生端

| 畫面 | 狀態 | 重點 |
| --- | --- | --- |
| `/` 畢業進度（UI-02） | 已實作 | 已完成／含修課中；篩選；條件卡可展開採計、缺少、上限、條文；`status` 條件可手動設定；全部採計 trace |
| `/records` 修課紀錄（UI-04） | 已實作 | 搜尋、狀態篩選、編輯、排除、恢復、新增個人紀錄、刪除；原始值與有效值比較 |
| 條件詳情（UI-03） | 已實作（內嵌） | 顯示條文與來源；手動設定只在非學分條件出現 |
| `/courses`、`/plans`（UI-05） | 未實作 | I3；需要課程目錄與學期計畫資料 |

### 12.2 管理端

| 畫面 | 狀態 | 重點 |
| --- | --- | --- |
| `/admin` 規則版本（UI-06） | 已實作 | 規則包清單、最新版本、狀態、建立草稿、驗證／審核入口 |
| `/admin/validate` 驗證與測試（UI-08） | 已實作 | JSON 編輯器、未儲存提示、格式化、儲存草稿、結構驗證、測試、送審 |
| `/admin/review` 審核與差異（UI-09） | 已實作 | diff、核准／退回、發布、稽核 |
| `/admin/audit`、`/admin/departments`（UI-10、11） | 部分 | 稽核在審核頁內；管理員指派仍用受控 SQL |

### 12.3 互動規則

- 手動設定成功後重新載入進度；失敗顯示 API 訊息，不假稱成功。
- 修課紀錄儲存後回到列表並重新載入；刪除只在 `manual:` 紀錄出現。
- 管理端有未儲存變更時，關閉頁面會跳出瀏覽器提示；儲存成功後才清除提示。
- 360–844 CSS px 主要流程可操作；表格型紀錄在窄螢幕改成單欄卡片。

### 12.4 2026/11/18 視覺調整（參考 CampusBook）

- 白底、藍色主色 `#4a6fa5`、細灰框 `#e2e6ea`；圓角改為 4px／3px／2px。
- 品牌圖示改用 `public/icon-zh.png`（由 `ntouer/assets/brand/icon-zh-source.png` 縮圖）。
- 行內按鈕（例如「回畢業進度」）字級 13px、高度 36px，不再沿用主要按鈕的 15px／42px。
- 管理端改為 206px 側欄＋54px 工具列，對齊參考稿的後台版型。
- 非 production 提供「Demo 身分」下拉（`dev-student`／`dev-admin`），切換後自動換頁，不需重啟 API。
- 進度頁只保留一個「部分檢核」提示條；未解衝突改成摘要下方的一行說明，不再重複 alert。
- 條件卡取消左側垂直色條，狀態只靠文字徽章與顏色。
- 修課紀錄移除「回畢業進度」按鈕；四欄位改成等寬 grid；AIS 原始課號用 `sourceCourseCode`，沒有課號顯示「未提供課號」。
- 本學期未公布成績以「修課中」呈現，不再顯示狀態未知。
