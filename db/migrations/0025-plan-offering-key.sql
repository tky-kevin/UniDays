-- 0025-plan-offering-key
-- S4 計畫模型 v2：課號可能重複（同課號多開課單位／班別／老師），
-- 計畫列的主鍵必須能指向唯一一堂課。
-- 採用 offering_id 為 canonical key（catalog identityKey 的穩定 digest，
-- 見 course-catalog-parser.ts identityKey = term|courseCode|department|section），
-- course_code + section_id 保留供人類可讀與舊資料相容。
-- source_pkno 為校務內部主鍵（detail 頁 TKE2240_03.aspx?PKNO= 取得），
-- 目前僅做快照備援：選課擴充比對時優先用 offering_id，PKNO 次之，
-- 老師／時間永遠顯示供人工確認。

-- Up Migration
alter table student_plans
  add column if not exists offering_id text not null default '',
  add column if not exists source_pkno text;

-- 舊主鍵 (user_id, term, course_code, section_id) 改為含 offering_id，
-- 同課號不同班／不同 offering 可並存；舊資料 offering_id='' 自動合併。
alter table student_plans drop constraint if exists student_plans_pkey;
alter table student_plans
  add constraint student_plans_pkey primary key (user_id, term, course_code, section_id, offering_id);

-- Down Migration
alter table student_plans drop constraint if exists student_plans_pkey;
alter table student_plans
  add constraint student_plans_pkey primary key (user_id, term, course_code, section_id);
alter table student_plans drop column if exists source_pkno;
alter table student_plans drop column if exists offering_id;
