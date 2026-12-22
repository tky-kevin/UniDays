-- 0030-category-status-flex
-- I3：自訂領域使用 custom-* 分類；student_records 允許 planned／excluded 狀態。
-- 既有 CE／REQ／ELE／required／elective／unknown 不變。

-- Up Migration
alter table student_records drop constraint if exists student_records_category_check;
alter table student_records
  add constraint student_records_category_check
  check (category in ('CE', 'REQ', 'ELE', 'required', 'elective', 'unknown')
         or category ~ '^custom-[a-z0-9-]{1,30}$');

alter table student_records drop constraint if exists student_records_status_check;
alter table student_records
  add constraint student_records_status_check
  check (status in ('passed', 'failed', 'inProgress', 'transfer', 'waived', 'unknown', 'planned', 'excluded'));

-- Down Migration
alter table student_records drop constraint if exists student_records_status_check;
alter table student_records
  add constraint student_records_status_check
  check (status in ('passed', 'failed', 'inProgress', 'transfer', 'waived', 'unknown'));

alter table student_records drop constraint if exists student_records_category_check;
alter table student_records
  add constraint student_records_category_check
  check (category in ('CE', 'REQ', 'ELE', 'required', 'elective', 'unknown'));
