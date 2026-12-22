-- 0038-add-rule-bundle-school
-- 規則包新增學校欄位，讓不同學校的畢業規則可以標示來源學校（可為自訂名稱或空值）。

-- Up Migration
alter table rule_bundles add column if not exists school text;

-- Down Migration
alter table rule_bundles drop column if exists school;
