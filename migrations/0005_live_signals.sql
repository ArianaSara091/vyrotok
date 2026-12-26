-- WebRTC notes between a LIVE host and viewers. Not a fake stream.

create table if not exists live_signals (
  id text primary key,
  live_id text not null,
  sender_id text not null,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists live_signals_idx on live_signals (live_id, created_at);
