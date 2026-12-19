# Iteration 2 Must Checklist（2026-11-18 完成）

> 來源：[iteration-2-scope-reestimate-2026-11-18.md](iteration-2-scope-reestimate-2026-11-18.md) §3。  
> 狀態只依「程式、測試、可 demo」三件事認定；文件有寫不等於完成。

## Must 狀態

| ID | 項目 | 狀態 | 證據／備註 |
| --- | --- | --- | --- |
| M1 | 課程主檔 schema＋bounded ingestion | ✅ | migration 0022；`GET /api/courses`、`GET /api/courses/{code}`；115-1 資工／商船 222 門課、295 筆開課、295 筆明細；先修 text-only 時明確標示 |
| M2 | 計畫 schema／API／what-if | ✅ | migration 0023；`GET/PUT /api/me/plan`；`scenario=planned&planTerm=…`；真實 DB 驗證 141 vs 135；計畫 UI 完成 |
| M3 | 規則包與規則資料品質 | ✅ | 微積分上／下、inner pool、R13、R07 已修；X01／R25 保持可見；`cse-113-day@4` 已建草稿＋驗證，未發布 |
| S1 | 進度頁 IA／需求群組／缺口優先 | ✅ | 狀態列、整體摘要、top 3 缺口、學分池／必修／核心／共同教育／非學分群組、drawer |
| S2 | 紀錄頁 CSV／待確認隊列 | ✅ | 全部／待確認／已修正／個人新增 tabs；固定欄位 CSV parser＋預覽＋逐列錯誤；`term` 可寫入 |
| S3 | 規劃頁最小閉環 | ✅ | 選學期、搜尋課程主檔、加入／移除、儲存、what-if 缺口收斂、先修／開課／衝堂風險 badge |
| S4 | 管理員 form-first 編輯器 | ✅ | total／pool／credits／courseSet／status／and／or、pools／caps、sources／clauses；JSON fallback；錯誤由後端驗證回報 |
| S5 | 管理端首頁／審核可讀性 | ✅ | 「需要我處理」清單；review 影響摘要、發布前檢查清單、勾選已看過差異才能發布 |
| U1 | UI/UX spec 與 design tokens | ✅ | `docs/design/ui-ux-spec-v2.md` |
| U2 | 四頁重設計 | ✅ | 進度、紀錄、規劃、管理三頁均已套用 v2 結構與 tokens |
| D1 | 文件同步 | ✅ | SRS v1.1、URD v1.5、system-design §18、api-spec §7.12–7.13、openapi、database-design §3.16–3.20、ui-ux-spec-v2、test-plan §10、README、evidence §6 |
| D2 | 測試與驗收證據 | ✅ | `npm test` 42 檔 383 項、`npm run test:db` 7 檔 25 項、typecheck、build、OpenAPI lint、doc links 全過 |

## 已落地

- **DB**：`0022-create-course-catalog.sql`、`0023-extend-student-plans.sql`。
- **API**：`server/routes/catalog.ts`、`server/routes/plan.ts`；`server/routes/progress.ts` 支援 planned。
- **Ingestion**：`scripts/catalog/ingest.mjs`、`scripts/catalog/details.mjs`；重用 `ntou-ais-protocol`。
- **學生 UI**：`ProgressPage`（狀態列／缺口優先／群組／drawer）、`RecordsPage`（tabs／CSV）、`PlanPage`（搜尋／計畫／what-if）。
- **管理 UI**：`StructuredRuleEditor`、AdminValidatePage 表單／JSON tabs、AdminReviewPage 影響摘要與發布檢查、AdminHomePage 待處理。
- **測試**：catalog／plan／CSV／structured editor／plan DB／Progress／Plan／Admin review。

## 驗證指令（2026-11-18）

```bash
npm test
npm run test:db
npm run typecheck:ais
npm run build
npx @redocly/cli lint docs/design/openapi.yaml
node scripts/check-doc-links.mjs
```

實際輸出：383 單元／元件、25 DB、build 成功、OpenAPI valid、241 個文件連結 0 壞。

## 仍然不成立的宣稱

- 不是全校完整課程主檔；只含 115-1 資工／商船與目標學期。
- 先修不是全部結構化；只有 parsed 課號才顯示「已知先修」。
- 不是官方畢業認證；全站標示「參考用，非官方審核」。
- 多使用者仍共用一份 AIS 憑證。
- `cse-113-day@4` 尚未 publish，線上仍是 `@1`；依護欄需使用者確認才發布。

## Cut line 狀態

**未啟動。** Must 全部落地；nice-to-have（第三系、多計畫、課程主檔後台、進階 selector、深色模式）仍留 Iter3 或後續。
