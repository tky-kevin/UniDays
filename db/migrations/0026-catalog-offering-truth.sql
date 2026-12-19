-- 0026-catalog-offering-truth
-- S5 根本解：offering 才是真相，courses 只是課號索引。
-- 同課號多班（不同系／班／老師）時，courses 那一列不准互蓋：
-- 寫入一律 first-wins 只填 null（見 ingest.mjs／details.mjs），
-- 每班的系／老師／時間／PKNO 住在 course_offerings 各自那一列。
-- source_pkno 來自 detail 頁 TKE2240_03.aspx?PKNO=，按 offering_id 存，
-- 擴充比對優先 offering_id，PKNO 僅備援。

-- Up Migration
create index if not exists idx_course_offerings_source_pkno
  on course_offerings (source_pkno);

-- Down Migration
drop index if exists idx_course_offerings_source_pkno;
