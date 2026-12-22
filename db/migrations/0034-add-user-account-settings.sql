-- 0034-add-user-account-settings
-- 規格：docs/design/database-design.md §3.2、api-spec §7.7–7.8
-- 帳戶設定：顯示名稱（nullable）與頭像二進位資料。
-- 頭像只接受 PNG／JPEG／WebP，單張上限 256 KB；每位使用者最多一張（user_id PK）。

-- Up Migration
alter table users add column display_name text;

alter table users
  add constraint users_display_name_check check (
    display_name is null
    or (btrim(display_name) <> '' and char_length(display_name) <= 50)
  );

create table user_avatars (
  user_id     uuid primary key references users(user_id) on delete cascade,
  mime_type   text not null,
  bytes       bytea not null,
  updated_at  timestamptz not null default now(),
  constraint user_avatars_mime_type_check check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  constraint user_avatars_bytes_size_check check (octet_length(bytes) between 1 and 262144)
);

-- Down Migration
drop table if exists user_avatars;
alter table users drop constraint if exists users_display_name_check;
alter table users drop column if exists display_name;
