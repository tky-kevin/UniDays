-- 0033-add-user-ais-account
-- 規格：docs/design/database-design.md §3.2、api-spec §7.6–7.7
-- 學生以 Google 身分（users.google_sub）登入後，把自己的 AIS 學號綁在 users.ais_account；
-- 之後同步只需要每次輸入密碼與驗證碼。密碼永不落庫。

-- Up Migration
alter table users add column ais_account text;

alter table users
  add constraint users_ais_account_not_blank check (ais_account is null or btrim(ais_account) <> '');

-- Down Migration
alter table users drop constraint if exists users_ais_account_not_blank;
alter table users drop column if exists ais_account;
