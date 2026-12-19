# Iteration 2 驗證證據（2026/11/17）

> 本檔只記錄**這次真的跑過的指令與輸出**，以及「還沒驗證」的部分。
> I1 的檢查紀錄保留在 [doc-implementation-check.md](doc-implementation-check.md)，不改寫。

檢查時間：2026/11/17 04:00–05:00（Asia/Taipei）
環境：Windows、Node v24.11.1、npm 11.6.2、Docker Desktop、PostgreSQL 16（`docker compose` 的 `db`，127.0.0.1:5433）

## 1. 自動化證據

| 檢查 | 指令 | 實際輸出 | 判定 |
| --- | --- | --- | --- |
| 單元／元件 | `npm test` | 37 檔、356 測試通過 | ✅ |
| DB 整合 | `npm run test:db` | 6 檔、22 測試通過 | ✅ |
| 建置 | `npm run build` | `tsc -b` ＋ Vite 三入口成功；client boundary `PASS` | ✅ |
| spike | `node docs/design/spike/run-cases.mjs` | `結果：27 通過、0 失敗（共 27 項）` | ✅ |
| 規則覆蓋對照 | `node scripts/verify-rule-coverage.mjs` | `46/46 mapped（6 筆 clauseId:null 已附理由）` | ✅ |
| 文件連結 | `node scripts/check-doc-links.mjs` | 25 個 Markdown、222 個相對連結、0 壞連結 | ✅ |
| OpenAPI | `npx @redocly/cli lint docs/design/openapi.yaml` | `Your API description is valid` | ✅ |

## 2. 真實系統證據（本機同源 3000）

服務：`npm run start:api`（API 同時服務 `dist/`）＋ compose 的 `db`。

| 檢查 | 指令 | 實際結果 |
| --- | --- | --- |
| 健康檢查 | `curl /healthz` | 200 `{"data":{"db":"ok"},…}` |
| 前端同源 | `curl /` | 200 `text/html` |
| 未登入 | `curl /auth/session` | 401 `AUTH_REQUIRED` |
| 學生進度（dev 身分） | `curl '/api/me/progress?scenario=completed'` | 200；`cse-113-day@1`、總學分 135、`overall=unconfirmed`（X01 未解衝突） |
| 管理端未授權 | `POST /api/admin/rules/cse-113-day/draft` | 403 `AUTH_FORBIDDEN`（dev 學生沒有系所管理權） |
| 管理端讀取版本 | `GET /api/admin/rules/{versionId}`（dev-admin 身分） | 200；published 的 `allowedActions=[]`、payload 19 個 requirement；跨系所（mmd）回 403 `AUTH_DEPT_OUT_OF_SCOPE` |
| **發布流程（真實 DB，dev-admin）** | `create draft → validate → test → submit → approve → publish` | `cse-113-day@2` published、`superseded=cse-113-day@1`；`/api/me/progress` 立即改用 @2（135 學分、19 條件） |
| 稽核紀錄 | `GET /api/admin/audit` | 7 筆：`created, validated, tested, submitted, approved, superseded, published` |
| **AIS 登入頁可達** | `POST /api/me/sync/ais`（帶 `.env.local` 的真實帳密） | **202**、`captchaImage` 為真的 PNG data URL、851 ms；AIS 已回登入表單與驗證碼 |

## 3. 真人流程（已用真實帳號完成）

| 步驟 | 狀態 | 證據 |
| --- | --- | --- |
| Google OIDC 登入（`/auth/google/start` → callback → cookie） | ✅ 完成 | `users` 有真實帳號（非 `dev-*`）、`last_login_at` 有值、`sessions` 有一筆未撤銷且未到期的列 |
| 學籍補齊（系所／入學年度） | ✅ 完成 | 該帳號 `dept_id=cse`、`entry_year=113`（由使用者在進度頁填寫） |
| AIS 登入 → 驗證碼 → 讀成績 → 寫入 `student_records` | ✅ 完成（2026/11/17 05:22:29） | `student_sync_state.last_result=ok`、`student_records` 有 **59 筆** `ais:` 紀錄、`/api/me/progress` 回 `dataSyncedAt=2026-11-17T05:22:29+08:00` |
| 真實資料檢核 | ✅ 完成 | `cse-113-day@1`、`overall=incomplete`、`totalCredits=94`（含採計上限）、R08 國文 4/4、R09 大一英文 4/4、R11 海洋 2/2、R12 人工智慧 2/2 為 `met` |

**打通過程中修掉的兩個真實問題**（都已用 AIS 實際回應驗證）：

1. **選單改版**：AIS 的 `MenuTree.aspx` 從 `TreeView_PopulateNode` 改成 `__doPostBack('Menu_TreeView','t…')`，舊解析直接 `contractChanged`。已支援兩種格式（用真實回應驗證：根選單 30 節點、展開教務系統後 41 節點、`成績系統 = NTOU\STU\STU$0002`）。
2. **選單不可靠**：連續 postback 會讓 TreeView 收起子樹並回 403 系統錯誤頁。改成**先直接 GET 成績查詢頁**（同一份 session cookie），失敗才退回選單導覽；實際成功路徑是 `try_direct_grades_query_page` → `query_grades_history` → `open_grades_detail` → `query_grades_detail`（Crystal Reports，首次較慢，放寬到 45 秒）。

**分類對照（真實資料）**：`data/rules/113-cse-classification.json` 依實際課名與課號補了 `英文(大一英文)`（contains）、裸 `微積分`、`B57`＝資工系開課（ELE＋inner／program）、`B92`＝體育（CE＋pe）。已同步的 59 筆用 `npm run db:reclassify` 重新分類（29 筆變更），不需要重新登入 AIS。

**仍然對不上、且刻意不猜的**：

| 項目 | 原因 | 目前行為 |
| --- | --- | --- |
| R04 的 `微積分(上)`／`(下)` | AIS 課名只寫「微積分」，沒有上／下 | 計入系訂必修學分（R03），R04 仍列為缺少，等課程目錄的完整課名 |
| R07 核心選修 12 | 核心選修清單在課程地圖（PDF），未數位化 | `unknown` |
| 部分通識／外語選修（例如 `資料探勘` M57、`社會企業經營與行銷〈全球〉`） | 課名不在官方清單、課號非 B57 | `unknown`，同步結果的 `unmatched` 會列出 |
| R15～R19（英文門檻、操行、體育四學期、游泳、進階英文資格） | AIS 成績頁沒有這些欄位 | `unknown`，需人工修正或 I3 補資料來源 |

**2026-11-18 更新**：`微積分(上)`／`(下)` 已用 113-1／113-2 的 AIS 課號 `B5711M97`／`B5721M97` 對應（分類規則 REQ-20／REQ-21），R04 不再固定列缺少；其餘項目不變。


## 4. 文件與實作一致性

| 文件 | 對應實作 | 驗證方式 |
| --- | --- | --- |
| `api-spec.md` §7.3／§7.6／§7.7 | `server/routes/progress.ts`、`sync.ts` | `server/routes/*.test.ts` 打真實 HTTP；openapi lint |
| `openapi.yaml`（11 個 path） | 同上 | redocly valid |
| `system-design.md` §5.5（未分類 → unknown） | `src/engine/ruleEngine.ts` | `ruleEngine.unclassified.test.ts`（5 案例） |
| `system-design.md` §14.4（AIS 同步與帳密邊界） | `server/ais/sync.ts`、`server/ais/persist.ts` | `server/ais/sync.test.ts`（12 案例） |
| `system-design.md` §15.3（部署） | `Dockerfile`、`compose.yaml`、`scripts/docker-entrypoint.sh` | `docker compose up -d --build` → `/healthz` 200 |
| `database-design.md` §3.11／§3.15 | `student_records`、`student_sync_state`（無 schema 變更） | `test:db` |
| `test-plan.md` TC 對照 | 上表 28＋5 檔測試 | `npm test`／`test:db` |

## 5. 仍然不成立的宣稱（不要寫進報告）

- **多使用者**：目前一個部署只有一份 AIS 憑證（`AIS_ACCOUNT`），不是每人各自的憑證。
- **系內／外系選修自動判定**：AIS 沒有開課系所欄位；未分類課程會進 `unmatched`，相關條件回 `unknown`。
- **管理端編輯器是 JSON 編輯器**：可編輯、格式化、儲存 payload 並看到驗證錯誤；結構化節點表單與版本時間軸視圖列 I3。
- **學期計畫、課程查詢、缺額篩選、衝堂、AI PDF 整合**：屬 I3，未實作。
- **可部署 ≠ 已部署**：只有本機 Docker 驗證，沒有對外主機與 HTTPS。

## 6. 2026/11/18 收尾新增（學生資料修正、Demo 身分、管理端首頁）

| 檢查 | 指令／操作 | 實際輸出 | 判定 |
| --- | --- | --- | --- |
| 單元／元件 | `npm test` | 37 檔、356 測試通過 | ✅ |
| DB 整合 | `npm run test:db` | 6 檔、22 測試通過 | ✅ |
| 建置 | `npm run build`（TEMP 指到工作區） | `tsc -b`＋Vite 單一 SPA＋client boundary `PASS` | ✅ |
| 修課紀錄 API | `GET /api/me/records`（dev-student） | 200、52 筆、`dataSyncedAt` 有值 | ✅ |
| 個人修正 | `PATCH /api/me/records/dev-07` → `DELETE …/override` | 3 → 恢復 2，`overridden` 清空 | ✅ |
| 新增個人紀錄 | `POST /api/me/records` → `DELETE /api/me/records/manual:…` | 201、`source=manual`；刪除 204 | ✅ |
| 條件覆蓋 | `PUT /api/me/condition-overrides/R15` → `DELETE` | `manual=true` → `unknown`；進度頁顯示「手動設定」 | ✅ |
| 管理端版本清單 | `GET /api/admin/rules`（dev-admin） | 200、只回 cse；`allowedActions` 依狀態 | ✅ |
| 草稿編輯 | `PUT /api/admin/rules/cse-113-day@3` | 200、`contentHash` 更新；畫面顯示「草稿已儲存」 | ✅ |
| 管理端建立草稿 | `POST /api/admin/rules/cse-113-day/draft` | 201、`cse-113-day@3`、status=draft | ✅ |
| 種子與 AIS 重複計分 | `dev-student` 同時有 52 筆 `dev-*`＋59 筆 `ais:*` | 262 原始學分→引擎 189；`npm run db:seed` 後回到 52 筆、135 學分 | ✅ 已修 |
| Demo 身分切換 | `GET /auth/demo`、`POST /auth/demo {sub:'dev-admin'}` | 200；切換後 `/api/admin/rules` 回 200，不需重啟 API | ✅ |
| 修課中狀態 | 1151 成績 `outcome=unpublished` | 12 筆改為 `inProgress`；`scenario=inProgress` 總學分 94→120 | ✅ |
| 課號顯示 | `GET /api/me/records` 的 `sourceCourseCode` | AIS 紀錄顯示原始課號（如 `B57030OI`）；種子資料顯示「未提供課號」 | ✅ |

**這批仍不成立：** 真人 Google／AIS 登入未在本輪重跑；管理端編輯器儲存後只以本機 API 與畫面確認，沒有新增自動化 E2E。

## 6. 2026-11-18 I2 重估後續證據

> 本節只記錄重估後新增或重跑的內容；第 1–5 節保留 2026/11/17 的原始證據，不改寫。

### 6.1 範圍與資料模型

- 範圍重估：[iteration-2-scope-reestimate-2026-11-18.md](../iteration-2-scope-reestimate-2026-11-18.md)；must checklist：[iteration-2-must-checklist.md](../iteration-2-must-checklist.md)。
- 新增 migrations：`0022-create-course-catalog.sql`（courses／course_offerings／course_prerequisites／course_aliases／course_catalog_sync_state）、`0023-extend-student-plans.sql`（計畫快照欄位）；已套用到本機 dev DB。
- 新增 API：`GET /api/courses`、`GET /api/courses/{courseCode}`、`GET/PUT /api/me/plan`；`GET /api/me/progress?scenario=planned&planTerm=…` 會把計畫轉成 `status=planned` 暫存紀錄，不寫回 `student_records`。

### 6.2 課程主檔

| 檢查 | 指令 | 實際輸出 |
| --- | --- | --- |
| 115-1 資工／商船目錄 | `npm run catalog:ingest -- --term 115-1 --dept 資訊工程 --dept 商船` | 26 頁、2574 列；選取 222 門課、295 筆開課 |
| 115-1 課程明細 | `npm run catalog:details -- --term 115-1 --dept 資訊工程 --dept 商船` | 295 筆明細、0 失敗；先修原文、時段、領域已寫入 |
| 查詢 | `GET /api/courses?q=軟體工程` | `B5703K59:軟體工程` |
| 明細 | `GET /api/courses/B5703K59` | 1 筆開課紀錄；先修／時段欄位為 AIS 原文 |

**仍然不成立的宣稱**：

- 不是全校完整目錄；只含已匯入的目標系所／學期。
- 先修沒有結構化課號，`confidence=text-only`；規劃頁顯示「先修未驗證」。
- 歷史開課不代表未來會開。

### 6.3 計畫與 what-if

- 用真實 DB 跑 `tmp/verify-catalog-plan.ts`：搜尋 `軟體工程` → `B5703K59`；PUT 115-1 計畫（軟體工程、資料庫系統）→ GET 回兩門、`risk.offering=offered`；`scenario=planned` 總學分 141、`inProgress` 135。
- `plan.db.test.ts`：同學期重複 PUT 不撞主鍵、會移除不在新清單的課程、空 `items` 清空、422 `COURSE_NOT_FOUND` 不動原計畫。

### 6.4 規則資料

- 微積分上／下：`B5711M97`／`B5721M97` 對應 `微積分(上)`／`(下)`；R03 40、R04 缺 4 門。
- inner pool：改 `tag:inner` 後，總分 90、inner 32；韓文／越南文／資料探勘不再被當系內選修。
- R13：海洋／AI 不再帶 `general` tag，自由博雅 6/14（缺 8）。
- R07：14 門核心課名加入分類表；真實 59 筆重跑 inProgress 為 18/12 `met`，completed 為 9/12 `unknown`。
- `cse-113-day@4` 已建立並通過結構驗證，但**尚未發布**；線上仍是 `@1`。

### 6.5 測試與建置

| 檢查 | 指令 | 實際輸出 |
| --- | --- | --- |
| 單元／元件 | `npm test` | 42 檔、383 測試通過 |
| DB 整合 | `npm run test:db` | 7 檔、25 測試通過 |
| server typecheck | `npm run typecheck:ais` | 通過 |
| client build | `npx vite build`（TEMP 指到專案內） | 成功；client boundary PASS |
| OpenAPI | `npx @redocly/cli lint docs/design/openapi.yaml` | valid |
| 文件連結 | `node scripts/check-doc-links.mjs` | 29 份、241 連結、0 壞連結 |

### 6.6 UI/UX

- `docs/design/ui-ux-spec-v2.md`：IA、頁面規格、語意 tokens、元件、四態、a11y、390×844／1366×768。
- 進度頁：狀態列、缺口優先、條件群組、條件 drawer；既有 12 項測試仍通過。
- 紀錄頁：待確認 tabs、CSV 匯入、固定欄位 parser；CSV parser 5 項測試。
- 規劃頁：搜尋→加入→儲存→what-if；PlanPage 2 項測試。
- 管理端：form-first 編輯器＋JSON fallback、審核影響摘要與發布前檢查清單；StructuredRuleEditor 3 項測試。
