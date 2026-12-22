-- 0028-i3-models-and-imports
-- I3：簡化需求模型（每位學生一份 JSON）與匯入批次紀錄（可撤銷）。
-- 不修改既有 15 張表；AIS 仍寫 student_records，匯入以 manual: 紀錄與原批次追蹤。

-- Up Migration
create table if not exists requirement_models (
  user_id    uuid primary key references users(user_id) on delete cascade,
  model      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists import_batches (
  batch_id   uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(user_id) on delete cascade,
  source     text not null default 'paste',
  payload    jsonb not null,
  summary    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  undone_at  timestamptz
);

create index if not exists idx_import_batches_user_created
  on import_batches (user_id, created_at desc);

create table if not exists import_items (
  item_id    uuid primary key default gen_random_uuid(),
  batch_id   uuid not null references import_batches(batch_id) on delete cascade,
  user_id    uuid not null references users(user_id) on delete cascade,
  record_key text not null,
  action     text not null check (action in ('add', 'update')),
  before     jsonb,
  after      jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_import_items_batch on import_items (batch_id);

-- Down Migration
drop index if exists idx_import_items_batch;
drop table if exists import_items;
drop index if exists idx_import_batches_user_created;
drop table if exists import_batches;
drop table if exists requirement_models;
