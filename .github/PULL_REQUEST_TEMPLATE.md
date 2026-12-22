<!--
  一個 PR 一件事。main 分支保護要求 web / docs / api 三個 CI job 全綠才可合併。
  流程：組員在 feature branch 提交（依領域 author）→ 組長開 PR → 審閱與 CI 通過 → 組長合併回 main。
  純文件 PR 也請照這份填，驗證方式寫「實際跑過的指令」。
-->

## 對應 Issue

<!-- 必填。子 Issue 用 Closes #n（merge 後自動關閉）；parent epic 用 Refs #n。 -->

Closes #

## 變更摘要

<!-- 改了什麼、為什麼。範圍外的修正請另開 PR。 -->

-

## 影響範圍

<!-- 勾選實際動到的層，方便決定誰要 review。 -->

- [ ] 學生端畫面（`src/pages/`、`src/components/`、`src/App.tsx`）
- [ ] 管理端畫面（`src/pages/Admin*`）
- [ ] API／權限（`server/`）
- [ ] 資料庫 schema／遷移（`db/`）
- [ ] 規則引擎／規則（`src/rules/`、`db/seed/rules/`、`data/rules/`）
- [ ] 匯入／AI 提示詞（`src/import/`、`src/components/ClassifyDialog.tsx`）
- [ ] CI／工具／部署（`.github/`、`scripts/`、`Dockerfile`、`compose.yaml`）
- [ ] 只動文件（`docs/`、`README.md`）

## 驗證方式

<!-- 必填。貼上實際跑過的指令與結果，不接受「應該可以」。 -->

- [ ] `npm run build`（含 tsc -b、client boundary）
- [ ] `npm test`（單元／元件／後端單元）
- [ ] `npm run test:db`（真實 PostgreSQL 整合）
- [ ] `npm run test:migrations`
- [ ] `npm run verify:perf`（純引擎 NFR-02）
- [ ] `npm run check:docs`
- [ ] 手動／畫面驗證：<!-- 操作步驟與觀察結果 -->

## 對應需求／TC

<!-- 沿用 SRD / SDD / STD 編號，例如 US-04、FR-04、TC-02、NFR-02。純文件變更請說明原因。 -->

- FR-
- TC-

## UI 變更

<!-- 有動到畫面就貼截圖或錄影連結；沒有請寫「無」。截圖請勿包含真實個資。 -->

無

## 是否更新文件

<!-- 行為、資料格式、API 或介面規則有變動就必須同步更新，並寫出檔案與章節。 -->

- [ ] 已更新：`docs/requirements/srd.md`／`docs/design/sdd.md`／`docs/design/test-plan.md`／`README.md`
- [ ] 不需要更新，理由：
