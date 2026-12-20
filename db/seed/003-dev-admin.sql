-- 管理端 demo 身分（本機用）：`DEV_USER_SUB=dev-admin` 時，resolveIdentity() 會找到這筆使用者。
-- 平台管理員不分系所（role=admin）；系所管理員機制已於 0040 移除。
-- 可重複執行：使用者以 google_sub upsert。
insert into users (google_sub, email, role)
values ('dev-admin', 'dev-admin@example.edu', 'admin')
on conflict (google_sub) do update set email = excluded.email, role = 'admin';
