# 系統設計文件（歷史入口）

本檔原為 Iteration 2 的 SDD 草案（規則包、版本鏈與審批流程），已於 Iteration 3 被以下文件取代：

- 現行軟體設計文件（SDD，C4／介面／流程／資料／類別／實作／設計議題）：[sdd.md](sdd.md)
- 統一規則引擎決策：[unified-rule-engine.md](unified-rule-engine.md)
- 最終 API 規格：[api-spec.md](api-spec.md)＋[openapi.yaml](openapi.yaml)
- 最終資料庫設計：[database-design.md](database-design.md)
- 規則格式：[rule-model.md](rule-model.md)
- 測試文件：[test-plan.md](test-plan.md)

舊 `rule-model.md` 的三層條文卡與 `rule-bundle.schema.json` 規則包格式僅作歷史對照；目前引擎只讀 `RuleDefinition`（v2.0），不再使用 `rule_bundles／rule_versions／clauseId` 執行檢核。
