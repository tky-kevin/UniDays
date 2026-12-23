# UI/UX 規格（最終版）

- 日期：2026/12/22
- 對應：`src/pages/`、`src/components/`、`src/student/StudentShell.tsx`、`src/design-system/`
- 完整架構與畫面流程見 [SDD](sdd.md) §4

## 1. 導覽與版面

- 品牌：UniDays；學生端主分頁：畢業進度 `/`、成績分析 `/grades`、課表規劃 `/plan`、修課紀錄 `/records`。
- 管理端分頁：規則管理 `/admin`、規則編輯 `/admin/rules`、帳號管理 `/admin/users`；僅 admin/sysadmin 可進入（`AdminAccessGate`）。
- 殼層（`StudentShell`）固定在 `App.tsx` 外層不隨換頁重建：桌面頂部 sticky header（logo、分頁、全域搜尋、帳號選單）；手機底部浮動 tabs；跳至主要內容連結；`Ctrl/⌘K` 全域搜尋。
- 內容最大寬度與 padding 由 CSS 變數控制（`--app-main-max-width`、`--app-main-padding-*`、`--app-header-height`）；toast 由 `main.tsx` 的 Toaster 置於內容右上角。
- 動畫：頁面切換使用 `PanelTransition`；尊重 `prefers-reduced-motion`。

## 2. 頁面

### 2.1 畢業進度 `/`（`ProgressPage`）

三個分頁：**進度總覽**（預設）／**課程與分類**／**畢業規則**；頁面不再把全部課程列在總覽下方。

1. 規則名稱／來源（官方、個人副本、自建）、規則選擇卡（未選規則時）、三視角 ToggleGroup（已完成／包含修課中／包含規劃；無規劃時不顯示「規劃中」）與課表規劃入口集中在總覽卡標頭。
2. **進度總覽**：
   - 左欄：總學分摘要（一句話結論、`計入 / 目標`、百分比、四段進度條、已得／修課中／規劃中／尚缺 inline 數字、待分類提示與「前往分類」按鈕切到課程與分類分頁）。
   - 右欄：三分類（CE／REQ／ELE）以單一邊框容器分列——目標 inline 編輯、已得／目標、進度條、子分類以桌面兩欄格線排列（含 `已計 X／至少 Y（上限 Z）`、`已計 X／無最低（上限 Z）`、超額提示；無最低上限的子分類以中性色呈現）。
   - 下方兩欄：**其他門檻 checklist**（來源徽章、衝突提示、恢復自動）與 **缺口清單**（缺口項目＋加入規劃、指定課程門檻已符合數與 `缺少：…`、標籤學分門檻）。
3. **課程與分類**：`#course-classification` 分頁；搜尋與狀態篩選、顯示筆數；課程清單為固定高度獨立捲動區（桌機 `min(70vh, 44rem)`）＋ sticky 表頭；每列含課名、狀態、課號／學期／學分／已計／超額／原因、標籤徽章、分類下拉與「領域／標籤」Popover（圖示按鈕，`aria-label` 保留「`{課名} 領域標籤`」）。
4. **畢業規則**：規則選擇卡與中文規則敘述（原功能不變）。
5. 修改後重新載入同一視角時不切回整頁 loading，保留目前內容與捲軸位置（僅首次載入或切換視角／規劃才顯示載入中）。
6. 規劃頁連動：選擇規劃並以 `scenario=planned` 顯示規劃後缺口。

### 2.2 成績分析 `/grades`（`GradesPage`）

- 頂部卡片：`目前及格分數：N 分` 與來源（目前規則 name／系統預設 60），按鈕「在規則中修改」。
- 有資料時：四張摘要卡（整體平均、平均績點、已取得學分 passed、修課紀錄數）＋每學期趨勢表。
- 空資料時：引導前往 `/records`。
- 計分規定（等第／績點對照）卡：選擇內建／自訂方案、bands 表（等第、分數區間、績點）、說明；新增自訂／編輯／刪除自訂對話框（名稱、滿分固定 100、等第級距）；不提供及格線設定。
- 偏好透過 `/api/me/preferences` 同步，localStorage 快取並遷移舊資料（忽略舊 passScore）。

### 2.3 課表規劃 `/plan`（`PlanPage`）

- gate：需先選規則與至少一筆紀錄；否則引導至 `/` 或 `/records`。
- 規劃選擇與命名、刪除；手動新增課程（學期／課號／課名／學分）；課程主檔搜尋（`GET /api/courses`）與從主檔加入（帶入 offering 快照：section、教師、時段、capturedAt）。
- 規劃驗證結果（每學期學分、開課、先修、衝堂）；無主檔時顯示「已檢查每學期學分」與未驗證說明。
- 項目列表（可編輯欄位、移除）；試算摘要（總計入、規劃中、尚缺、缺口清單）；每筆規劃項目貢獻（計入／超額／重複／待分類／排除／未通過與說明）。
- 兩方案並排比較（A/B Select、總缺口與分類缺口列）。

### 2.4 修課紀錄 `/records`（`RecordsPage`）

- 摘要（總筆數、顯示筆數、目前及格分數與規則來源）；搜尋（課名／課號／學期／類型／等第）、狀態篩選、排序表；操作按鈕：同步 AIS 成績、匯入檔案、AI 分類課程、新增紀錄。
- 新增／編輯對話框：課名、課號、學分（必填）、學期（`115-1` 格式）、分數（0–100）、等第、類型、原始狀態、outcome；前端驗證與後端雙重驗證；刪除按鈕（含確認流程）。
- 匯入對話框（`ImportDialog`）：來源選項、貼上／上傳 `.csv/.json/.txt`、欄位對應、預覽（add/update/duplicate/invalid）、缺學分補填、提交、歷史批次與撤銷。
- AI 分類對話框（`ClassifyDialog`）：複製含目前規則上下文的分類提示詞、貼回 `unidays.classify/v1` JSON、驗證錯誤列表、預覽（可調 categoryId）、套用。
- AIS 同步對話框（`SyncDialog`）：學號／密碼（遮罩、不落庫）、驗證碼圖與送出、狀態／錯誤訊息、取消。

### 2.5 規則編輯 `/rules/new`、`/rules/:ruleId`（`RuleEditorPage`／`RuleEditorForm`）

- 基本欄位（名稱、學校、總學分、passingScore）、分類列表、typeMap、checklist。
- 進階設定摺疊（預設收起，標題「進階設定 N 項」；展開為 JSON 編輯區，固定高度可捲動）。
- 中文規則預覽（與引擎共用 schema 的 `renderRuleZh`）。
- AI 產生規則（貼入外部 AI JSON，驗證後載入表單並標示未驗證）、儲存（private/public）、套用、還原（副本）、刪除。
- 管理端 `AdminRuleEditorPage` 復用同一表單，加發布／副本／測試案例編輯與執行。

### 2.6 管理端 `/admin`（`AdminHomePage`）、`/admin/users`（`AdminUsersPage`）

- `/admin`：規則列表（官方／學生公開等）、建立官方草稿、編輯、副本、發布、刪除、進入測試；非管理員由 `AdminAccessGate` 導回。
- `/admin/users`：僅 sysadmin；搜尋帳號、角色 badge、設為 admin／取消 admin。

## 3. Design tokens 與字體

- 語意 tokens 定義於 `src/design-system/tokens.css` 與 `src/index.css`；支援 light/dark（`next-themes` 與 `ThemeSwitch`/`AccountMenu`）。
- 字體：Geist Variable、Space Grotesk Variable（`@fontsource-variable`）；標題／內文層級見 [typography.md](typography.md)。
- 色彩對比、focus ring（`focus-visible:ring`）、disabled／loading 狀態一致；`prefers-reduced-motion` 停用非必要動畫。

## 4. 共用狀態與無障礙

- 每個資料頁四態：loading（骨架或 status）、empty（原因＋下一步）、error（訊息＋重試）、無權限／未登入（引導）。
- 對話框：Radix Dialog + `useDialogFocus`（focus trap、Esc、還原焦點）；表單 label 對應、錯誤 `role="alert"`；按鈕有可讀名稱（含 aria-label：例如 `編輯 課程`、`領域標籤`）。
- 行動裝置：390×844 主要頁面無橫向溢位；底部 tabs 固定並保留 padding；觸控目標符合實務尺寸。
- Toast：`sonner` 右上定位，避免遮擋 header／主要操作。

## 5. 與舊線稿的關係

`docs/requirements/wireframes/` 保留 Iteration 1／2 線稿與故事地圖作為需求演進參考；最終畫面以上述頁面與 SDD §4 為準。Iteration 3 已移除 `/targets` 與舊 `/admin/review`、`/admin/validate` 獨立頁面（改為 `/admin/rules` 與共用表單）。
