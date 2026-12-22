-- 0040-unified-rule-engine
-- 單一規則引擎資料模型：rules／records／assignments／checklist_states／plans／plan_items。
-- 舊規則、舊分類、系所管理員與舊 persisted category/tags 直接移除；舊修課紀錄轉入新 records。

-- Up Migration

-- 1. 新規則表（官方 owner_id IS NULL；學生規則 owner_id = 使用者）。
create table rules (
  id                     text primary key,
  owner_id               uuid references users(user_id) on delete cascade,
  name                   text not null,
  school                 text,
  total_credits          numeric(5,1) not null check (total_credits >= 0),
  passing_score          numeric(4,1) not null check (passing_score >= 0 and passing_score <= 100),
  payload                jsonb not null,
  status                 text not null default 'draft' check (status in ('draft', 'published')),
  visibility             text not null default 'private' check (visibility in ('private', 'public')),
  base_rule_id           text references rules(id) on delete set null,
  base_rule_content_hash text,
  test_cases             jsonb not null default '[]'::jsonb,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  published_at           timestamptz,
  constraint rules_official_visibility_check check (owner_id is not null or visibility = 'public')
);

create unique index rules_personal_copy_idx
  on rules (owner_id, base_rule_id)
  where owner_id is not null and base_rule_id is not null;
create index rules_owner_idx on rules (owner_id);
create index rules_status_visibility_idx on rules (status, visibility);

-- 2. 新修課紀錄表。
create table records (
  user_id    uuid not null references users(user_id) on delete cascade,
  record_key text not null,
  code       text,
  name       text not null,
  credits    numeric(4,1) not null check (credits >= 0 and credits <= 60),
  status     text not null default 'unknown'
             check (status in ('passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown')),
  term       text,
  score      numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  grade      text,
  type       text,
  outcome    text,
  raw        jsonb not null default '{}'::jsonb,
  source     text not null default 'manual',
  synced_at  timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, record_key)
);

insert into records (user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source, synced_at)
select
  r.user_id,
  r.record_key,
  coalesce(nullif(r.raw->>'courseCode', ''), nullif(r.course_code, '')),
  coalesce(nullif(r.course_name, ''), nullif(r.raw->>'courseTitle', ''), r.course_code, r.record_key),
  r.credits,
  case when r.status in ('passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown') then r.status else 'unknown' end,
  r.term,
  case
    when jsonb_typeof(r.raw->'numericScore') = 'number' then (r.raw->>'numericScore')::numeric
    when (r.raw->>'numericScore') ~ '^[0-9]+(\.[0-9]+)?$' then (r.raw->>'numericScore')::numeric
    when jsonb_typeof(r.raw->'score') = 'number' and (r.raw->>'score')::numeric between 0 and 100 then (r.raw->>'score')::numeric
    else null
  end,
  nullif(r.raw->>'grade', ''),
  coalesce(nullif(r.raw->>'type', ''), nullif(r.raw->>'selection', '')),
  nullif(r.raw->>'outcome', ''),
  case when jsonb_typeof(r.raw) = 'object' then r.raw else '{}'::jsonb end,
  case when r.record_key like 'manual:%' then 'manual' when r.record_key like 'dev-%' then 'seed' else 'ais' end,
  r.synced_at
from student_records r;

-- 把舊 student_overrides 的個人修正套入新紀錄（只支援新模型中的欄位）。
update records r
   set credits = o.value::numeric
  from student_overrides o
 where o.user_id = r.user_id and o.record_key = r.record_key
   and o.field = 'credits' and o.value ~ '^[0-9]+(\.[0-9]+)?$'
   and o.value::numeric <= 60;
update records r
   set status = o.value
  from student_overrides o
 where o.user_id = r.user_id and o.record_key = r.record_key
   and o.field = 'status'
   and o.value in ('passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown');
update records r
   set name = o.value
  from student_overrides o
 where o.user_id = r.user_id and o.record_key = r.record_key
   and o.field = 'course_name' and o.value <> '';
update records r
   set score = o.value::numeric
  from student_overrides o
 where o.user_id = r.user_id and o.record_key = r.record_key
   and o.field = 'score' and o.value ~ '^[0-9]+(\.[0-9]+)?$'
   and o.value::numeric between 0 and 100;

-- 3. 學生指定分類（key 為正規化課號，無課號用正規化課名）。
create table assignments (
  user_id     uuid not null references users(user_id) on delete cascade,
  course_key  text not null,
  category_id text,
  tags        text[] not null default '{}'::text[],
  updated_at  timestamptz not null default now(),
  primary key (user_id, course_key),
  constraint assignments_course_key_not_blank check (course_key <> '')
);

-- 4. Checklist 狀態：key = (user_id, rule_id, item_id)，不含版本。
create table checklist_states (
  user_id    uuid not null references users(user_id) on delete cascade,
  rule_id    text not null references rules(id) on delete cascade,
  item_id    text not null,
  state      text not null check (state in ('done', 'pending')),
  updated_at timestamptz not null default now(),
  primary key (user_id, rule_id, item_id)
);

-- 5. 規則選用（指向學生自己的副本）。
create table user_rule_selections_new (
  user_id    uuid primary key references users(user_id) on delete cascade,
  rule_id    text not null references rules(id) on delete cascade,
  updated_at timestamptz not null default now()
);
-- 舊選擇指向舊 bundle 格式，直接丟棄；新選擇指向個人副本。
-- 6. 規劃：plans／plan_items；名稱、學分、課號一律複製進項目。
create table plans (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references users(user_id) on delete cascade,
  rule_id    text not null references rules(id) on delete cascade,
  name       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plans_name_not_blank check (name <> '')
);

create table plan_items (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references plans(id) on delete cascade,
  term          text not null,
  code          text,
  name          text not null,
  credits       numeric(4,1) not null check (credits >= 0 and credits <= 60),
  category_hint text,
  offering_id   text,
  section_id    text,
  instructors   text[] not null default '{}'::text[],
  meeting_slots jsonb not null default '[]'::jsonb,
  captured_at   timestamptz,
  sort          integer not null default 0,
  created_at    timestamptz not null default now()
);
create index plan_items_plan_idx on plan_items (plan_id, sort, created_at);

-- 7. 移除舊資料表與機制（先刪依賴舊規則表的表，再刪 rule_bundles）。
drop table if exists department_admins;
drop table if exists review_records;
drop table if exists test_runs;
drop table if exists rule_clauses;
drop table if exists rule_sources;
drop table if exists rule_versions;
drop table if exists course_classifications;
drop table if exists record_course_links;
drop table if exists course_aliases;
drop table if exists subject_overrides;
drop table if exists requirement_models;
drop table if exists student_condition_overrides;
drop table if exists student_plans;
drop table if exists student_overrides;
drop table if exists student_records;
drop table if exists user_rule_selections;
drop table if exists rule_bundles;
alter table user_rule_selections_new rename to user_rule_selections;

-- Down Migration
-- 破壞性重整：Down 只移除新模型（舊資料已於 Up 刪除，無法還原）。
drop table if exists plan_items;
drop table if exists plans;
drop table if exists user_rule_selections;
drop table if exists checklist_states;
drop table if exists assignments;
drop table if exists records;
drop table if exists rules;
