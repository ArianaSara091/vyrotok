alter table conversation_members add column if not exists muted boolean not null default false;
alter table conversation_members add column if not exists mute_calls boolean not null default false;
alter table conversation_members add column if not exists pinned boolean not null default false;
alter table conversation_members add column if not exists wallpaper text not null default '';

alter table profiles add column if not exists chat_bubble text not null default 'default';

alter table messages add column if not exists kind text not null default 'text';
alter table messages add column if not exists attachment text not null default '';
alter table messages add column if not exists bubble text not null default 'default';

create table if not exists chat_collections (
  id text primary key,
  conversation_id text not null,
  title text not null,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists calls (
  id text primary key,
  conversation_id text not null,
  caller_id text not null,
  callee_id text not null,
  status text not null default 'ringing',
  created_at timestamptz not null default now()
);
create index if not exists calls_user_idx on calls (callee_id, status, created_at desc);

create table if not exists call_signals (
  id text primary key,
  call_id text not null,
  sender_id text not null,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists call_signals_idx on call_signals (call_id, created_at);
