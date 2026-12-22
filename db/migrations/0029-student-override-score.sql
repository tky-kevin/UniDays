-- 0029-student-override-score
-- I3：匯入 update 需要覆寫成績分數；student_overrides 允許 field = 'score'。
-- 個人修正仍存 student_overrides，不改寫 AIS 原始快照 raw。

-- Up Migration
alter table student_overrides drop constraint if exists student_overrides_field_check;
alter table student_overrides
  add constraint student_overrides_field_check
  check (field in ('credits', 'category', 'status', 'course_name', 'score'));

-- Down Migration
alter table student_overrides drop constraint if exists student_overrides_field_check;
alter table student_overrides
  add constraint student_overrides_field_check
  check (field in ('credits', 'category', 'status', 'course_name'));
