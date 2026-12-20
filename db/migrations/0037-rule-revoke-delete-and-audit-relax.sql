-- 0037-rule-revoke-delete-and-audit-relax
-- 支援規則撤銷（revoked）與刪除；依需求不再嚴格阻擋已發布／稽核紀錄刪除。

-- Up Migration
alter table rule_versions drop constraint if exists rule_versions_status_check;
alter table rule_versions
  add constraint rule_versions_status_check
  check (status in ('draft','validating','testing','in-review','approved','published','superseded','revoked'));

drop trigger if exists review_records_immutable on review_records;
drop trigger if exists test_runs_immutable on test_runs;

alter table review_records drop constraint if exists review_records_version_id_fkey;
alter table review_records
  add constraint review_records_version_id_fkey
  foreign key (version_id) references rule_versions(version_id) on delete cascade;

alter table test_runs drop constraint if exists test_runs_version_id_fkey;
alter table test_runs
  add constraint test_runs_version_id_fkey
  foreign key (version_id) references rule_versions(version_id) on delete cascade;

-- Down Migration
alter table test_runs drop constraint if exists test_runs_version_id_fkey;
alter table test_runs
  add constraint test_runs_version_id_fkey
  foreign key (version_id) references rule_versions(version_id);

alter table review_records drop constraint if exists review_records_version_id_fkey;
alter table review_records
  add constraint review_records_version_id_fkey
  foreign key (version_id) references rule_versions(version_id);

create trigger review_records_immutable
  before update or delete on review_records
  for each row execute function forbid_mutation();

create trigger test_runs_immutable
  before update or delete on test_runs
  for each row execute function forbid_mutation();

update rule_versions set status = 'draft' where status = 'revoked';
alter table rule_versions drop constraint if exists rule_versions_status_check;
alter table rule_versions
  add constraint rule_versions_status_check
  check (status in ('draft','validating','testing','in-review','approved','published','superseded'));
