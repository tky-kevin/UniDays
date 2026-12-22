# API 規格（Iteration 3 最終版）

- 版本：2.1（2026/12/23，對齊 SDD／OpenAPI 與實作）
- 機器可讀版本：[openapi.yaml](openapi.yaml)（衝突時以 OpenAPI 為準）
- 完整設計：[SDD](sdd.md) §2

## 1. 通則

- Base URL：同源部署（本機 `http://localhost:3000`；展示環境 `https://unidays-4ves.onrender.com`）；API 路徑前綴 `/api/`，認證路徑 `/auth/`。
- 認證：HttpOnly `planner_session` cookie（DB 僅存 token SHA-256）；不使用 `Authorization` header。非 production 可用 `planner_demo_identity` demo cookie。
- 寫入請求（POST/PUT/PATCH/DELETE）需通過同源檢查（`Origin` 與 `Host`；無 Origin 的 curl 允許）。
- Request：`Content-Type: application/json`；body 上限：一般 16 KB、規則建立／更新 256 KB、管理端規則／匯入 512 KB、規劃／bulk assignments 256 KB、頭像請求 400 KB（解碼後 ≤256 KB）。
- Response envelope：
  - 成功：`{ "data": <payload>, "meta": { "requestId": "...", "generatedAt": "ISO8601" } }`
  - 失敗：`{ "error": { "code": "...", "message": "...", "details"?: [{ "field": "...", "reason": "..." }], "retryable": boolean }, "meta": {...} }`
  - 唯一無 envelope：`DELETE /auth/session` 成功 204 無 body。
- 個人 API 回應標頭 `Cache-Control: no-store`。
- 靜態 SPA 服務 `/` 與非 API 路徑；未知 `/api/*` 回 404。

## 2. 錯誤碼

| HTTP | 常見 code | 說明 |
| --- | --- | --- |
| 400 | `REQUEST_INVALID`, `RULE_NOT_SELECTED`, `RULE_VALIDATION_FAILED`, `RULE_NOT_DRAFT`, `RULE_RESTORE_UNAVAILABLE` | 欄位／schema 驗證失敗（details 指出欄位）、尚未選規則、規則 JSON 驗證失敗、非草稿狀態 |
| 401 | `AUTH_REQUIRED` | 無有效 session |
| 403 | `AUTH_FORBIDDEN`, `AUTH_ORIGIN_MISMATCH` | 角色不足、同源檢查失敗 |
| 404 | `RESOURCE_NOT_FOUND`, `COURSE_NOT_FOUND`, `PLAN_NOT_FOUND`, `RULE_NOT_FOUND`, `SYNC_NOT_FOUND`, `CHECKLIST_ITEM_NOT_FOUND` | 資源不存在或無權存取 |
| 409 | `RULE_VERSION_IMMUTABLE`, `SYNC_ALREADY_RUNNING`, `IMPORT_ALREADY_UNDONE` | 已發布規則不可改、同步中重複啟動、重複撤銷匯入批次 |
| 502/503 | `SYNC_FAILED`, `AIS_*`, `INTERNAL` | AIS 上游失敗、DB 不可用／健康檢查 |
| 其他同步 | `SYNC_EXPIRED`, `SYNC_CAPTCHA_INVALID`, `AIS_LOGIN_REJECTED`, `AIS_CREDENTIALS_NOT_CONFIGURED`, `CAPTCHA_RECOGNITION_EXHAUSTED` 等 | AIS 同步流程 |

## 3. 認證與會話

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/auth/google/start` | 產生 state/nonce/PKCE，302 導向 Google |
| GET | `/auth/callback` | 驗證 id_token、建 session cookie、導回首頁 |
| GET | `/auth/session` | 目前登入者（userId/email/role/avatarUrl 等）；401 未登入 |
| DELETE | `/auth/session` | 撤銷 session 並清 cookie（204） |
| GET/POST/DELETE | `/auth/demo` | 非 production Demo 身分切換；production 404 |

## 4. 健康檢查

`GET /healthz`：DB 可用回 200 `{ data: { db: "ok" }, meta }`；DB 失敗回 503 `INTERNAL`。

## 5. 規則與選用

| Method | Path | 權限 | 說明 |
| --- | --- | --- | --- |
| GET | `/api/rules?view=official\|mine\|public\|search&q=&dept=&year=` | 登入 | 規則列表（官方／我的／公開／搜尋） |
| GET | `/api/rules/:ruleId` | 擁有者或已發布可讀 | 規則詳細（definition、testCases） |
| POST | `/api/rules` | 登入 | 建立個人規則（schema 驗證） |
| PUT | `/api/rules/:ruleId` | 擁有者 | 更新個人規則（已發布唯讀；非自己的官方／公開規則會自動建立個人副本並切換） |
| POST | `/api/rules/:ruleId/restore` | 擁有者且為副本 | 還原來源官方／公開規則內容 |
| DELETE | `/api/rules/:ruleId` | 擁有者或 admin | 刪除規則（管理員可刪任何規則） |
| GET | `/api/me/rule-selection?q=` | 登入 | 目前選用規則＋可用官方／公開規則 |
| PUT | `/api/me/rule-selection` | 登入 | `{ ruleId }`；官方／公開規則自動建立／沿用個人副本 |

規則更新／建立 body：`{ definition: RuleDefinition, visibility?: "private"|"public", name?, school?, testCases? }`。

## 6. 進度、紀錄、分類與 checklist

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/me/progress?scenario=completed\|inProgress\|planned&planId=` | 目前選定規則（或 plan 綁定規則）的完整 `CheckResult`、`selectedRule`、`narrative`、`recordCount`、`dataSyncedAt`、`planId/plan` |
| GET | `/api/me/records` | 回傳 `records[]`、`passingScore`、`passingScoreSource`、`selectedRuleId/Name`、`dataSyncedAt` |
| POST | `/api/me/records` | 新增紀錄（`name`、`credits` 必填；選填 code/status/term/score/grade/type/outcome） |
| PATCH | `/api/me/records/:recordKey` | 修改部分欄位 |
| DELETE | `/api/me/records/:recordKey` | 刪除紀錄 |
| GET | `/api/me/assignments` | 個人分類指定 `{ key, categoryId, tags }[]` |
| PUT | `/api/me/assignments` | `{ key, categoryId?, tags? }`；`categoryId` 須為目前規則分類或 null |
| DELETE | `/api/me/assignments/:key` | 刪除指定 |
| POST | `/api/me/assignments/bulk` | `{ items: [{ key, categoryId, tags }] }`（最多 500 筆；AI 分類套用） |
| PUT | `/api/me/checklist-states/:ruleId/:itemId` | `{ state: "done"\|"pending" }`；ruleId 必須是目前選定規則 |
| DELETE | `/api/me/checklist-states/:ruleId/:itemId` | 清除覆蓋，恢復自動推導 |

## 7. 規劃

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/me/plans` | 我的規劃清單 |
| POST | `/api/me/plans` | `{ name, ruleId?, items? }`；預設綁定目前個人規則副本 |
| GET | `/api/me/plans/:planId` | 規劃詳細含 items |
| PUT | `/api/me/plans/:planId` | 更新名稱／items（最多 100 項） |
| DELETE | `/api/me/plans/:planId` | 刪除規劃 |
| POST | `/api/me/plans/:planId/validate` | 以規劃 items（或已存 items）跑 `validatePlan`（termCredits／offering／prerequisite／conflict） |
| GET | `/api/me/plans/compare?left=&right=` | 兩規劃並排比較總缺口與分類缺口 |

## 8. 匯入與匯入器

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/me/imports` | 最近 20 筆匯入批次 |
| POST | `/api/me/imports/preview` | `{ payload: unidays.import/v1 | JSON string }` → 驗證＋預覽（add/update/duplicate/invalid） |
| POST | `/api/me/imports` | `{ payload, indexes: number[], source? }`；只接受 records；選取項目缺學分回 400；寫入批次與 records |
| DELETE | `/api/me/imports/:batchId` | 撤銷批次（還原 update before、刪除 add） |
| GET | `/api/importers` | 目前可用／不可用匯入器（AIS 是否配置） |

## 9. 成績、偏好、帳戶、同步、課程主檔

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/me/gpa` | 目前選定規則 `passingScore` 計算的 GPA（overall/major/terms）；不接受 `passScore` 查詢參數（400） |
| GET/PATCH | `/api/me/preferences` | 主題、計分規定（grading selectedId/custom） |
| GET/PATCH | `/api/me/profile` | 個資／學籍（deptId、entryYear、program、displayName） |
| GET/PUT/DELETE | `/api/me/avatar` | 頭像（PNG/JPEG/WebP ≤256 KB magic bytes 驗證） |
| GET | `/api/departments` | 系所清單 |
| POST | `/api/me/sync/ais` | 開始 AIS 同步（account/password）；回驗證碼圖與 syncId |
| POST | `/api/me/sync/ais/:syncId` | 送驗證碼完成同步 |
| DELETE | `/api/me/sync/ais/:syncId` | 取消同步 |
| GET | `/api/courses?q=&dept=&term=&requirement=&area=&cursor=&limit=` | 課程主檔搜尋（limit 1–50；缺資料回空） |
| GET | `/api/courses/:courseCode` | 課程詳細（開課、先修） |

## 10. 管理端（admin／sysadmin）

| Method | Path | 權限 | 說明 |
| --- | --- | --- | --- |
| GET | `/api/admin/manage/me` | 登入 | 是否為 staff/sysadmin、角色 |
| GET | `/api/admin/manage/users?q=` | sysadmin | 搜尋帳號 |
| PATCH | `/api/admin/manage/users/:userId/role` | sysadmin | `{ role: "student"\|"admin" }` |
| GET | `/api/admin/manage/rules?view=` | admin | 官方與學生規則清單 |
| POST | `/api/admin/manage/rules` | admin | 建立官方規則草稿（`definition` 或預設空白草稿） |
| GET/PUT | `/api/admin/manage/rules/:ruleId` | admin | 讀取／編輯（僅草稿；已發布回 409） |
| POST | `/api/admin/manage/rules/:ruleId/copy` | admin | 建立副本草稿（新 id，不改舊規則） |
| POST | `/api/admin/manage/rules/:ruleId/publish` | admin | 發布草稿（validateRule 必須通過） |
| DELETE | `/api/admin/manage/rules/:ruleId` | admin | 刪除任何規則 |
| POST | `/api/admin/manage/rules/:ruleId/test` | admin | 以 testCases 執行 `runRuleTestCases`（可同時帶 definitions/testCases? 依 existing route 讀取規則 testCases） |

## 11. 請求／回應範例

### 11.1 建立個人紀錄

```http
POST /api/me/records
Content-Type: application/json
Origin: http://localhost:3000
Cookie: planner_session=...

{
  "name": "程式設計",
  "code": "B5701M33",
  "credits": 3,
  "term": "114-1",
  "score": 95,
  "type": "必修",
  "outcome": "numeric",
  "status": "passed"
}
```

200：

```json
{
  "data": {
    "record": {
      "key": "manual:...",
      "code": "B5701M33",
      "name": "程式設計",
      "credits": 3,
      "status": "passed",
      "storedStatus": "passed",
      "term": "114-1",
      "score": 95,
      "grade": null,
      "type": "必修",
      "outcome": "numeric",
      "source": "manual",
      "syncedAt": "..."
    }
  },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

400 範例：

```json
{
  "error": {
    "code": "REQUEST_INVALID",
    "message": "紀錄資料不合法。",
    "details": [{ "field": "credits", "reason": "必須是大於等於 0 的數字" }],
    "retryable": false
  },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

### 11.2 規劃比較

```http
GET /api/me/plans/compare?left=<planA>&right=<planB>
Cookie: planner_session=...
```

200：

```json
{
  "data": {
    "left": { "plan": { "id": "...", "name": "方案 A", "ruleId": "..." }, "result": { "total": { "gap": 4 } } },
    "right": { "plan": { "id": "...", "name": "方案 B", "ruleId": "..." }, "result": { "total": { "gap": 10 } } },
    "compare": {
      "totalGapLeft": 4,
      "totalGapRight": 10,
      "categories": [{ "id": "REQ", "name": "系訂必修", "gapLeft": 4, "gapRight": 4 }]
    }
  },
  "meta": { "requestId": "...", "generatedAt": "..." }
}
```

### 11.3 管理端測試規則

```http
POST /api/admin/manage/rules/:ruleId/test
Cookie: planner_session=... // admin
Content-Type: application/json
Origin: http://localhost:3000

{ "testCases": [ { "name": "達標", "input": { "records": [...] }, "expect": { "overall": "complete" } } ] }
```

成功 200 回傳逐案例 `{ name, passed, problems[], result }` 與彙總；失敗案例不拋例外者回 200 結果、格式非法回 400。

## 12. 與其他文件界線

- 請求／回應欄位完整 schemas 見 [openapi.yaml](openapi.yaml)；規則 JSON 見 [rule-model.md](rule-model.md)；資料表見 [database-design.md](database-design.md)。
- 錯誤明細的欄位路徑使用 `items[0].credits` 形式；前端 API client 會轉成 `ProgressApiError` 保留 code/message/requestId/status/retryable。
