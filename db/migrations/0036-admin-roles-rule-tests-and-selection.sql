-- 0036-admin-roles-rule-tests-and-selection
-- 平權管理員（admin，不分系所）、規則版本儲存 test cases、學生選擇套用的已發布規則。

-- Up Migration
alter table users drop constraint if exists users_role_check;
alter table users
  add constraint users_role_check
  check (role in ('student', 'admin', 'sysadmin'));
update users set role = 'admin' where google_sub = 'dev-admin' and role = 'student';

alter table rule_bundles alter column dept_id drop not null;

alter table rule_versions
  add column if not exists test_cases jsonb not null default '[]'::jsonb;

create table if not exists user_rule_selections (
  user_id    uuid primary key references users(user_id) on delete cascade,
  bundle_id  text not null references rule_bundles(bundle_id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- Down Migration
drop table if exists user_rule_selections;
alter table rule_versions drop column if exists test_cases;
alter table rule_bundles alter column dept_id set not null;
alter table users drop constraint if exists users_role_check;
update users set role = 'student' where role = 'admin';
alter table users
  add constraint users_role_check
  check (role in ('student', 'sysadmin'));
