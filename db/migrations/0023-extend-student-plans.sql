-- 0023-extend-student-plans
-- 0022 建立課程主檔後，計畫列需要保留可顯示的快照欄位：
-- 課程主檔可能尚未收錄（手動加入）或之後改名，計畫頁仍要能顯示當下加入的課名與學分。
-- 規則分類仍以 student_records／catalog 當下資料為準，這裡的 category/tags 只是快照。

-- Up Migration
alter table student_plans
  add column if not exists course_name text,
  add column if not exists credits numeric(4,1),
  add column if not exists category text not null default 'unknown',
  add column if not exists tags text[] not null default '{}',
  add column if not exists source text not null default 'catalog';

alter table student_plans
  add constraint student_plans_category_check
    check (category in ('CE', 'REQ', 'ELE', 'required', 'elective', 'unknown')),
  add constraint student_plans_source_check
    check (source in ('catalog', 'manual', 'seed')),
  add constraint student_plans_credits_check
    check (credits is null or credits >= 0);

create index if not exists idx_student_plans_user_term
  on student_plans (user_id, term, sort);

-- Down Migration
drop index if exists idx_student_plans_user_term;
alter table student_plans drop constraint if exists student_plans_credits_check;
alter table student_plans drop constraint if exists student_plans_source_check;
alter table student_plans drop constraint if exists student_plans_category_check;
alter table student_plans drop column if exists source;
alter table student_plans drop column if exists tags;
alter table student_plans drop column if exists category;
alter table student_plans drop column if exists credits;
alter table student_plans drop column if exists course_name;
