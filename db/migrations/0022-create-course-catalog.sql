-- 0022-create-course-catalog
-- 課程主檔與開課紀錄。來源：ntou-ais-protocol 的公開課程目錄／課程大綱，
-- 以及 AIS TKE2240_03 課程明細（必要時帶 session）。
-- 邊界：
--   1. 只存目標系所／目標學年學期的 bounded snapshot，不宣稱全校完整。
--   2. 先修文字原樣保留；只有解析出課號才寫 prerequisite_codes。
--   3. 大綱抓取失敗時保留列表資料，details 欄位留 null 並記在 sync_state.warnings。

-- Up Migration
create table course_catalog_sync_state (
  scope            text primary key,
  last_success_at  timestamptz,
  last_result      text not null default 'unknown',
  coverage         jsonb not null default '{}'::jsonb,
  warnings         jsonb not null default '[]'::jsonb,
  updated_at       timestamptz not null default now(),
  constraint course_catalog_sync_state_result_check
    check (last_result in ('ok', 'partial', 'failed', 'unknown'))
);

create table courses (
  course_code          text primary key,
  course_name_zh       text not null,
  course_name_en       text,
  credits              numeric(4,1) not null default 0,
  hours                numeric(4,1),
  department           text,
  department_id        text references departments(dept_id),
  requirement_kind     text,
  primary_area         text,
  secondary_area       text,
  curriculum_attribute text,
  english_medium       boolean,
  description          text,
  objective_zh         text,
  objective_en         text,
  prerequisites_text_zh text,
  prerequisites_text_en text,
  core_competencies    text,
  sustainable_goals    text[] not null default '{}',
  feature_domains      text[] not null default '{}',
  source_pkno          text,
  last_seen_term       text,
  raw                  jsonb not null default '{}'::jsonb,
  updated_at           timestamptz not null default now(),
  constraint courses_credits_check check (credits >= 0),
  constraint courses_requirement_kind_check
    check (requirement_kind is null or requirement_kind in ('required', 'elective', 'generalEducation', 'unknown'))
);

create table course_offerings (
  offering_id           text primary key,
  course_code           text not null references courses(course_code) on delete cascade,
  term                  text not null,
  section               text not null default '',
  department            text,
  instructors           text[] not null default '{}',
  requirement_kind      text,
  credits               numeric(4,1) not null default 0,
  hours                 numeric(4,1),
  enrollment_limit_min  integer,
  enrollment_limit_max  integer,
  enrollment            integer,
  meeting_slots         jsonb not null default '[]'::jsonb,
  classroom             text,
  distance_learning     boolean,
  schedule_status       text not null default 'unknown',
  source_pkno           text,
  fetched_at            timestamptz not null default now(),
  raw                   jsonb not null default '{}'::jsonb,
  constraint course_offerings_credits_check check (credits >= 0),
  constraint course_offerings_schedule_status_check
    check (schedule_status in ('complete', 'partial', 'not_scheduled', 'unknown')),
  constraint course_offerings_identity_unique unique (course_code, term, department, section)
);

create table course_prerequisites (
  course_code            text primary key references courses(course_code) on delete cascade,
  prerequisite_text_zh   text,
  prerequisite_text_en   text,
  prerequisite_codes     text[] not null default '{}',
  confidence             text not null default 'text-only',
  source                 text,
  updated_at             timestamptz not null default now(),
  constraint course_prerequisites_confidence_check
    check (confidence in ('parsed', 'text-only'))
);

create table course_aliases (
  ais_course_code        text not null,
  canonical_course_code  text not null,
  course_name            text,
  reason                 text,
  source                 text,
  updated_at             timestamptz not null default now(),
  primary key (ais_course_code, canonical_course_code)
);

create index idx_courses_name on courses (lower(course_name_zh));
create index idx_courses_department on courses (department, requirement_kind);
create index idx_courses_area on courses (primary_area, secondary_area);
create index idx_course_offerings_course_term on course_offerings (course_code, term);
create index idx_course_offerings_term_department on course_offerings (term, department);
create index idx_course_offerings_course_code on course_offerings (course_code);

-- Down Migration
drop index if exists idx_course_offerings_course_code;
drop index if exists idx_course_offerings_term_department;
drop index if exists idx_course_offerings_course_term;
drop index if exists idx_courses_area;
drop index if exists idx_courses_department;
drop index if exists idx_courses_name;
drop table if exists course_aliases;
drop table if exists course_prerequisites;
drop table if exists course_offerings;
drop table if exists courses;
drop table if exists course_catalog_sync_state;
