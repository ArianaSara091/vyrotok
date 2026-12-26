alter table profiles add column if not exists follower_boost integer not null default 0;
alter table videos add column if not exists like_boost integer not null default 0;
alter table videos add column if not exists comment_boost integer not null default 0;
alter table videos add column if not exists view_boost integer not null default 0;
