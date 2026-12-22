# ADR-0007：統一規則引擎取代規則包版本鏈與系所審批

- 狀態：Accepted（2026/12/22，取代 ADR-0001 的版本鏈部分）
- 關聯：[SDD](../sdd.md) §8 議題 1、[RuleDefinition](../unified-rule-engine.md)

## 背景

Iteration 2 以 `rule_bundles／rule_versions／rule_sources／rule_clauses` 與系所管理員審批流程管理規則，造成：
- 每新增一所學校／系所都要維護版本、審批與投影表；
- AI 生成、前端編輯器與引擎需要不同格式；
- 個人修正與規則版本遷移複雜，與「任意學校通用」目標衝突。

## 決策

- 改為單一 `RuleDefinition` JSON（基本欄位＋`advanced`），儲存在 `rules.payload`，由 `src/rules/schema.ts` 白名單驗證。
- 單一引擎 `evaluate(rule, records, ctx)` 同時服務進度、規劃、測試案例；GPA 共用 `isPassed()` 與 `passingScore`。
- 已發布規則內容不可修改（編輯回 409 `RULE_VERSION_IMMUTABLE`）；修改方式為建立副本（新 id 草稿）→ 修改 → 發布 → 手動刪除舊規則。**沒有版本鏈。**
- 移除系所管理員、審批狀態機、稽核時間軸與 `department_admins`；角色簡化為 student／admin／sysadmin。
- 官方與公開規則選用時自動建立個人副本（`(owner_id, base_rule_id)` 唯一），可還原；學生可自建與公開分享規則。
- 管理員可刪除任何規則，但不可修改學生規則內容。

## 理由

單一格式降低認知與維護成本、可測試且可由 AI 產生／驗證；副本隔離讓官方規則保持穩定，同時保留學生自訂空間；無版本鏈符合本課程最終交付規模。

## 後果

- 失去內建版本 diff、歷史審批與逐版稽核（可由 Git 與文件版本紀錄補足）。
- 舊 `rule_bundles／rule_versions／review_records` 等資料表由 migration `0040` 移除；舊資料不保留相容性。
- 規則修改需建立新規則 id，學生若原使用舊個人副本需手動切換或重新套用（見 SDD 議題 1）。
