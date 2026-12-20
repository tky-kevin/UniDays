-- 0035-plan-category-custom
-- I3：計畫課程可指定需求模型的自訂領域（custom-*），與 student_records 的分類一致。

-- Up Migration
alter table student_plans drop constraint if exists student_plans_category_check;
alter table student_plans
  add constraint student_plans_category_check
  check (category in ('CE', 'REQ', 'ELE', 'required', 'elective', 'unknown')
         or category ~ '^custom-[a-z0-9-]{1,30}$');

-- Down Migration
alter table student_plans drop constraint if exists student_plans_category_check;
alter table student_plans
  add constraint student_plans_category_check
  check (category in ('CE', 'REQ', 'ELE', 'required', 'elective', 'unknown'));
