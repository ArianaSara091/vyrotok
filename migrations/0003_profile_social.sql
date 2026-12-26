-- Who opened a profile, and whether the owner nudged them back.

create table if not exists profile_views (
  viewer_id text not null,
  profile_id text not null,
  seen_at timestamptz not null default now(),
  nudged_at timestamptz,
  primary key (viewer_id, profile_id)
);
create index if not exists profile_views_profile_idx on profile_views (profile_id, seen_at desc);
