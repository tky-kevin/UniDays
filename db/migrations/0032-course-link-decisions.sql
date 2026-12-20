-- 0032-course-link-decisions
-- 讓「使用者已確認過這筆連結」和「規則還沒對上」可以區分：
-- match_level=5 仍代表需要人工看，但 decided_by='user' 表示已有人做過決定，不必再排進佇列。
-- 邊界：只加決策來源與時間，不改原始 student_records，也不改分類結果。

-- Up Migration
alter table record_course_links add column decided_by text not null default 'rule';
alter table record_course_links add column decided_at timestamptz;
alter table record_course_links
  add constraint record_course_links_decided_by_check check (decided_by in ('rule', 'user', 'import'));

-- Down Migration
alter table record_course_links drop constraint if exists record_course_links_decided_by_check;
alter table record_course_links drop column if exists decided_at;
alter table record_course_links drop column if exists decided_by;
