# 資料庫設計（PostgreSQL 16）

- 版本：2.1（2026/12/23，對齊 migration `0040` 最終 schema；補註 20 張表與 sessions 主鍵）
- ER 圖與欄位級設計見 [SDD](sdd.md) §5；API 見 [api-spec.md](api-spec.md)

## 1. 命名與型別慣例

- 資料表／欄位使用 snake_case；主鍵：使用者與 UUID 表用 `user_id uuid`／`id uuid`；規則用 `id text`（官方如 `cse-113-day`，學生副本 `usr-<uuid>`）。
- 時間一律 `timestamptz`（UTC 儲存，API 輸出 ISO 8601 含時區）。
- 學分 `numeric(4,1)`（0–60）；分數 `numeric(5,2)`（0–100）。
- JSONB 用於規則 `payload`、紀錄 `raw`、匯入快照、偏好與課程明細；關聯資料（使用者、紀錄、指定、規劃、規則選擇）使用正規化資料表與 FK。
- 外鍵多數 `on delete cascade`（使用者資料、規劃項目、匯入項目）；`rules.base_rule_id` 為 `on delete set null`（刪除來源規則不影響既有副本）。

## 2. ER 圖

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
  users ||--o| user_preferences : has
  users ||--o| user_avatars : has
  users ||--o| student_sync_state : syncs
  users }o--|| departments : belongs
  rules ||--o{ rules : base_copy
  rules ||--o{ user_rule_selections : selected
  rules ||--o{ checklist_states : bound
  rules ||--o{ plans : bound
  plans ||--o{ plan_items : contains
  import_batches ||--o{ import_items : contains
  courses ||--o{ course_offerings : offered
  courses ||--o{ course_prerequisites : requires
```

## 3. 資料表

### 3.1 `users`

| 欄位 | 型別 | 約束 | 說明 |
| --- | --- | --- | --- |
| `user_id` | uuid | PK | 使用者 |
| `google_sub` | text | UNIQUE, NOT NULL | Google 身分 |
| `email` | text | NOT NULL | 登入信箱 |
| `role` | text | NOT NULL default `student` | `student`／`admin`／`sysadmin` |
| `dept_id` | text | FK `departments` | 學籍系所 |
| `entry_year` | smallint | | 入學年度 |
| `program` | text | NOT NULL default `day` | 學制（day/night/…） |
| `ais_account` | text | | AIS 學號（僅同步用） |
| `display_name` | text | | 顯示名稱 |
| `created_at` / `last_login_at` | timestamptz | | 時間 |

### 3.2 `departments`、`sessions`、`user_preferences`、`user_avatars`

- `departments(dept_id PK, name, college, active, created_at)`。
- `sessions`: 儲存 session hash、`user_id FK`、`expires_at`、`revoked_at`、`created_at`（實際欄位依 migration 0003/0034/0040 之後 schema；token 原文不存 DB，見 `server/auth/session.ts`）。
- `user_preferences(user_id PK/FK, preferences jsonb, updated_at)`：主題、計分規定（`grading.selectedId/custom`）。
- `user_avatars(user_id PK/FK, mime_type, bytes bytea, updated_at)`：裁切後 256×256 圖像（≤256 KB）。

### 3.3 `rules`

| 欄位 | 型別 | 約束／說明 |
| --- | --- | --- |
| `id` | text | PK；官方 `cse-113-day`、`mmd-115-day`；學生副本 `usr-<uuid>` |
| `owner_id` | uuid | FK users；NULL = 官方規則 |
| `name` / `school` | text | 規則名稱／學校 |
| `total_credits` | numeric | 畢業總學分 |
| `passing_score` | numeric(4,1) | 0–100；唯一及格線 |
| `payload` | jsonb | 完整 `RuleDefinition` |
| `status` | text | `draft`／`published` |
| `visibility` | text | `private`／`public`（官方必為 public） |
| `base_rule_id` | text | FK rules(id) `on delete set null`；來源官方／公開規則 |
| `base_rule_content_hash` | text | 建立副本時來源內容 SHA-256 |
| `test_cases` | jsonb | 規則測試案例陣列（最多 50） |
| timestamps | timestamptz | created/updated/published |

約束與索引：`rules_personal_copy_idx UNIQUE (owner_id, base_rule_id) WHERE owner_id IS NOT NULL AND base_rule_id IS NOT NULL`；`rules_owner_idx`；`rules_status_visibility_idx`；`rules_official_visibility_check`。

### 3.4 `user_rule_selections`

`user_id uuid PK/FK users ON DELETE CASCADE`、`rule_id text NOT NULL FK rules ON DELETE CASCADE`、`updated_at timestamptz`。

### 3.5 `records`

`(user_id, record_key) PRIMARY KEY`；`code text`、`name text NOT NULL`、`credits numeric(4,1) NOT NULL CHECK 0–60`、`status text NOT NULL CHECK in (passed, failed, inProgress, transfer, waived, excluded, unknown)`、`term text`、`score numeric(5,2) CHECK 0–100`、`grade text`、`type text`、`outcome text`、`raw jsonb NOT NULL default '{}'`、`source text NOT NULL default 'manual'`、`synced_at timestamptz NOT NULL default now()`、timestamps。

- `status` 保存原始來源狀態；API 與引擎以 `isPassed(record, passingScore)` 即時回傳 `passed/failed/inProgress/exempt/unknown`。
- 舊 `student_records`（migration 0040 前）轉入，舊分類／修正欄位不保留。

### 3.6 `assignments`

`(user_id, course_key) PRIMARY KEY`；`category_id text NULL`；`tags text[] NOT NULL default '{}'`；`updated_at`；`CHECK (course_key <> '')`。

- `course_key` 為正規化課號（無課號用正規化課名）；`category_id` 必須是目前規則分類（API 驗證）；`tags` 為個人子分類／領域標籤，與規則 classify 標籤合併。
- 無 `rule_id`：切換不同系所規則時舊指定仍存在（SDD 議題 5 已知限制）。

### 3.7 `checklist_states`

`(user_id, rule_id, item_id) PRIMARY KEY`；`rule_id FK rules ON DELETE CASCADE`；`state CHECK (done/pending)`；`updated_at`。手動覆蓋不跨版本（規則無版本）。

### 3.8 `plans`／`plan_items`

- `plans`: `id uuid PK default gen_random_uuid()`、`owner_id uuid NOT NULL FK users cascade`、`rule_id text NOT NULL FK rules cascade`、`name text NOT NULL CHECK (<> '')`、timestamps。
- `plan_items`: `id uuid PK`、`plan_id uuid FK plans ON DELETE CASCADE`、`term text NOT NULL`、`code text`、`name text NOT NULL`、`credits numeric(4,1) NOT NULL CHECK 0–60`、`category_hint text`、`offering_id text`、`section_id text`、`instructors text[] NOT NULL default '{}'`、`meeting_slots jsonb NOT NULL default '[]'`、`captured_at timestamptz`、`sort integer NOT NULL default 0`、`created_at`；索引 `plan_items_plan_idx (plan_id, sort, created_at)`。
- 項目一律複製名稱、學分、課號與主檔快照，不寫入 `records`。

### 3.9 匯入批次

- `import_batches`: `batch_id uuid PK`、`user_id uuid FK users cascade`、`source text`、`payload jsonb`、`summary jsonb`、`created_at`、`undone_at timestamptz`。
- `import_items`: `item_id uuid PK`、`batch_id uuid FK import_batches cascade`、`user_id uuid`、`record_key text`、`action text CHECK (add/update)`、`before jsonb`、`after jsonb NOT NULL`、`created_at`。
- 撤銷時依 `before` 還原或被新增刪除。

### 3.10 課程主檔（bounded）

- `courses`: `course_code text PK`, `course_name_zh`, `course_name_en`, `credits`, `hours`, `department`, `department_id`, `requirement_kind`, `primary_area`, `secondary_area`, `curriculum_attribute`, `english_medium`, `description`, `objective_zh/en`, `prerequisites_text_zh/en`, `core_competencies`, `sustainable_goals text[]`, `feature_domains text[]`, `source_pkno`, `last_seen_term`, `raw jsonb`, `updated_at`。
- `course_offerings`: `offering_id text PK`, `course_code`, `term`, `section`, `department`, `instructors text[]`, `requirement_kind`, `credits`, `hours`, `enrollment_limit_min/max`, `enrollment`, `meeting_slots jsonb`, `classroom`, `distance_learning`, `schedule_status`, `source_pkno`, `fetched_at`, `raw jsonb`。
- `course_prerequisites`: `course_code text PK`, `prerequisite_text_zh/en`, `prerequisite_codes text[]`, `confidence`, `source`, `updated_at`。
- `course_catalog_sync_state`: `scope text PK`, `last_success_at`, `last_result`, `coverage jsonb`, `warnings jsonb`, `updated_at`。

### 3.11 `student_sync_state`

`user_id uuid PK/FK`、`last_success_at`、`last_attempt_at`、`last_result`、`last_error_code`。

## 4. 索引與效能理由

- `records(user_id, ...)` 主鍵與 user 範圍查詢：個人紀錄列表與檢核輸入。
- `assignments/checklist_states/plans/plan_items` 主鍵/外鍵索引：個人資料隔離與 cascade。
- `rules` 個人副本唯一索引：避免同一使用者對同一來源重複建立副本（實現自動沿用）。
- `plans/plan_items` 以 `(plan_id, sort, created_at)` 保持項目順序。
- 課程主檔查詢以 `course_code` PK、`course_offerings(course_code, term)` 等支援搜尋／規劃驗證。

## 5. 遷移順序

- `0001`–`0039`：Iteration 1–3 演進（部門、使用者、session、規則包舊表、修課紀錄、課程主檔、使用者偏好等）。
- `0040-unified-rule-engine.sql`：建立最終 `rules/records/assignments/checklist_states/user_rule_selections/plans/plan_items`，轉換舊 `student_records` → `records`、`student_overrides` → 欄位／assignments，刪除舊規則包／審批／requirement-model 等資料表。
- `npm run test:migrations` 會在臨時資料庫套用全部 migrations，驗證新表存在、舊表移除與 0040 Down 清除新表。

## 6. Seed 與保留政策

- `npm run db:seed` 套用 `db/seed/*.sql` 並建立官方規則 `cse-113-day`、`mmd-115-day` 與 `dev-student` 示範資料（可重複執行）。
- 保留：`sessions` 過期／撤銷可清除；`import_batches` 保留最近批次供歷史查詢（目前 API 回傳最近 20 筆）；使用者刪除 cascade 個人資料；頭像覆寫儲存最新一張。
