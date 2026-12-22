# 規則描述模型（RuleDefinition JSON）

- 版本：2.0（2026/12/22，對齊最終統一規則引擎）
- 機器可讀型別：`src/rules/types.ts`；驗證器：`src/rules/schema.ts`；引擎：`src/rules/engine.ts`
- 完整流程與 API 見 [SDD](sdd.md)、[API 規格](api-spec.md)

## 1. 設計原則

1. **單一 JSON**：一份規則同時給引擎、中文白話 renderer、規則編輯器、管理端測試與 AI 使用，不再分三層規則包。
2. **宣告式白名單**：規則是資料，不含程式碼；比對只允許 `code`、`codePrefix`、`name`、`namePrefix`、`nameContains`、`attr`，不允許 regex 或自訂函式。
3. **通用於任意系所**：分類 ID、名稱、子分類與 tags 全由規則自訂；引擎不認識特定系所（見 `genericRule.test.ts`）。
4. **可追溯**：規則的官方來源與覆蓋對照保留在 `data/rules/`；規則內容本身盡量精簡在 `db/seed/rules/*.json`。
5. **不確定就不猜**：比對不到分類線索的課程進 `unclassified`，不會自動歸入自由選修。

## 2. 頂層欄位

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `schemaVersion` | 否（固定 `"2.0"`） | 規則 schema 版本 |
| `name` | 是 | 規則名稱 |
| `school` | 否 | 學校名稱 |
| `totalCredits` | 是 | 畢業總學分（≥0，≤400） |
| `passingScore` | 是 | 唯一及格線 0–100（小數 1 位）；引擎、GPA、records 狀態共用 |
| `typeMap` | 是 | `Record<課程類型字串, categoryId>`（如 `{ "必修": "REQ", "通識": "CE" }`） |
| `categories[]` | 是 | 主分類：`id`、`name`、`minCredits`、可選 `maxCredits`、`courses[]`、`note`、`source` |
| `checklist[]` | 是 | 非學分門檻：`id`、`label`、可選 `note`、`source` |
| `advanced` | 否 | 進階規則，見 §3 |

## 3. `advanced` 欄位

| 欄位 | 說明 |
| --- | --- |
| `priority[]` | 分類 id 優先序；多條 `classify` 同時命中時決定歸屬 |
| `subCategories[]` | 子分類：`id`、`name`、`parent`（必須存在於 `categories`）、`minCredits`、可選 `maxCredits`、`courses[]`、`tags[]`、`note`。子分類不消耗額度，只統計父分類內符合課程／標籤的已計學分 |
| `caps[]` | 上限規則：`scope: "category" \| "tag"`、`id`、`maxCredits`、可選 `overflowTo`（分類 id）。超額有 `overflowTo` 轉入該分類，否則不計 |
| `classify[]` | 分類線索：`{ match, to, tags? }`；`to` 必須是分類 id |
| `exclude[]` | 排除課程比對條件（如軍訓、服務學習）；命中者不計學分、不列待分類 |
| `tagRules[]` | 標籤學分門檻：`{ tag, minCredits?, maxCredits? }`（以總計入學分計） |
| `requirements[]` | 指定課程門檻：`{ id, label, courses[], chooseAtLeast?, aliases? }`；`aliases` 為 `課名 → [替代課號／課名]`，僅作同一門課替代識別，不額外計入門數；課名比對會去除 AIS 數字序號前綴（`28-`） |
| `derive[]` | checklist 自動推導：`{ checklistId, rule }`；`rule.type` 為 `exists`、`semesterCount`、`count`、`tagCredits`、`credits` |
| `termCredits` | 規劃驗證器每學期學分：`{ min?, max? }` |

### 3.1 比對條件 `RuleMatch`

```json
{ "code": "B5711M97", "nameContains": "微積分" }
```

多個欄位同時列出時為 **AND**；欄位不存在視為不命中。

- `code` / `codePrefix`：正規化課號（NFKC、去空白、大寫）完全相等／前綴。
- `name` / `namePrefix` / `nameContains`：正規化課名（NFKC、去空白、小寫）完全相等／前綴／包含。
- `attr`：`key:value` 或 `key=value`，key 白名單：`outcome`、`type`、`status`、`term`、`grade`、`tag`、`code`；字串比對不分大小寫。

### 3.2 分類與計分演算法（摘要）

1. 排除 `exclude`。
2. 個人指定 `assignments`（可帶 categoryId 與 tags；tags 與規則 tags 合併）。
3. 否則 `classify` 命中者依 `priority` 排序取第一筆，加上其 tags。
4. 否則 `typeMap` 對應（只看課程 `type` 字串）。
5. 都沒有 → `unclassified`（待分類）。

計分：先以 `isPassed(record, passingScore)` 判定狀態、同科目取最佳（已通過>修課中>規劃中）並去重；再依分類上限與 tag caps 分配（超額依 `overflowTo` 轉入）；子分類／requirements／tagRules／checklist 依各自條件計算；`overall` 僅在所有分類、子分類、requirements、tagRules、checklist 與總學分皆達標時為 `complete`。

## 4. 範例（節錄）

```json
{
  "schemaVersion": "2.0",
  "name": "範例學系 115 入學",
  "school": "示例大學",
  "totalCredits": 128,
  "passingScore": 60,
  "typeMap": { "必修": "REQ", "選修": "ELE", "通識": "CE" },
  "categories": [
    { "id": "CE", "name": "共同教育", "minCredits": 28 },
    { "id": "REQ", "name": "專業必修", "minCredits": 50 },
    { "id": "ELE", "name": "選修", "minCredits": 50, "maxCredits": 70 }
  ],
  "checklist": [{ "id": "english", "label": "英文畢業門檻" }],
  "advanced": {
    "priority": ["CE", "REQ", "ELE"],
    "subCategories": [
      { "id": "domainSociety", "name": "社會脈動", "parent": "CE", "minCredits": 0, "maxCredits": 4, "tags": ["domainSociety"] }
    ],
    "caps": [{ "scope": "tag", "id": "domainSociety", "maxCredits": 4 }],
    "classify": [
      { "match": { "nameContains": "社會脈動" }, "to": "CE", "tags": ["general", "domainSociety"] },
      { "match": { "attr": "type:通識" }, "to": "CE", "tags": ["general"] }
    ],
    "exclude": [{ "nameContains": "軍訓" }],
    "tagRules": [],
    "requirements": [
      { "id": "required", "label": "指定必修", "courses": ["微積分(上)", "程式設計"], "chooseAtLeast": 2, "aliases": { "微積分(上)": ["B5711M97"] } }
    ],
    "derive": [{ "checklistId": "english", "rule": { "type": "exists", "match": { "nameContains": "英文" } } }],
    "termCredits": { "min": 9, "max": 27 }
  }
}
```

完整實際規則見 `db/seed/rules/113-cse.json`、`115-mmd.json`；schema 驗證會拒絕未知欄位、重複 id、不存在的參照與超範圍數字。

## 5. 撰寫規範

1. 先從官方文件整理分類、下限與課程表；不確定的數字不要硬寫進規則，放 checklist note。
2. 先定義 `categories`，再用 `typeMap`／`classify`／`subCategories`；檢查所有參照存在。
3. 上限用 `maxCredits`／`caps`，不要寫進 `minCredits`。
4. 每個新規則至少 1 個測試案例（達標／缺口）並通過 `validateRule`；使用 `src/rules/genericRule.test.ts` 的虛構系所模式檢查通用性。
5. 規則內容異動需同步更新 `docs/requirements/srd.md` 的規則來源、`docs/design/test-plan.md` 與 seed 測試。
