-- 0039-user-preferences
-- 使用者偏好設定（主題、計分規定與自訂範本、最近搜尋）儲存在伺服器，跨裝置同步。

-- Up Migration
create table if not exists user_preferences (
  user_id     uuid primary key references users(user_id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- Down Migration
drop table if exists user_preferences;
