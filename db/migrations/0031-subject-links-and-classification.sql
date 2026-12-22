-- 0031-subject-links-and-classification
-- 把「這筆修課紀錄是哪一門課／在目前規則集下算什麼」從 student_records 的衍生欄位
-- 拆成可重算的衍生表。原始快照（student_records）不再因分類調整而被改寫。
-- 邊界：
--   1. subject_id 是規則面向的標準鍵（分類器的 canonical 課名或課號），不是課程主檔外鍵。
--   2. course_classifications 以 (subject_id, ruleset_id) 為單位；同一門課在不同系所規則下可以不同。
--   3. subject_overrides 只存使用者／系辦的認定，不改原始紀錄。

-- Up Migration
create table record_course_links (
  user_id     uuid not null,
  record_key  text not null,
  subject_id  text not null,
  match_level smallint not null,
  confidence  numeric(3,2) not null,
  method      text not null,
  evidence    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (user_id, record_key),
  foreign key (user_id, record_key)
    references student_records(user_id, record_key) on delete cascade,
  constraint record_course_links_level_check check (match_level between 1 and 5),
  constraint record_course_links_confidence_check check (confidence >= 0 and confidence <= 1),
  constraint record_course_links_method_check
    check (method in ('code', 'alias', 'name', 'similarity', 'review'))
);

create index idx_record_course_links_subject on record_course_links (subject_id);

create table course_classifications (
  subject_id     text not null,
  ruleset_id     text not null references rule_bundles(bundle_id) on delete cascade,
  category       text not null,
  tags           text[] not null default '{}',
  general_domain text,
  confidence     numeric(3,2) not null default 1,
  source_id      text,
  locator        text,
  decided_by     text not null default 'rule',
  updated_at     timestamptz not null default now(),
  primary key (subject_id, ruleset_id),
  constraint course_classifications_confidence_check check (confidence >= 0 and confidence <= 1),
  constraint course_classifications_decided_by_check check (decided_by in ('rule', 'user', 'import'))
);

create index idx_course_classifications_ruleset on course_classifications (ruleset_id);

create table subject_overrides (
  user_id    uuid not null references users(user_id) on delete cascade,
  subject_id text not null,
  field      text not null,
  value      jsonb not null,
  note       text,
  updated_at timestamptz not null default now(),
  primary key (user_id, subject_id, field),
  constraint subject_overrides_field_check check (field in ('category', 'tags', 'general_domain'))
);

-- Down Migration
drop table if exists subject_overrides;
drop index if exists idx_course_classifications_ruleset;
drop table if exists course_classifications;
drop index if exists idx_record_course_links_subject;
drop table if exists record_course_links;
