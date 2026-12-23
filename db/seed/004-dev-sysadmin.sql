-- 004-dev-sysadmin
-- 第三個 Demo 身分：系統管理員（sysadmin），可指派管理員與管理全部規則。
insert into users (google_sub, email, role)
values ('dev-sysadmin', 'dev-sysadmin@example.edu', 'sysadmin')
on conflict (google_sub) do update set email = excluded.email, role = 'sysadmin';
