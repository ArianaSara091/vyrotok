-- VYRO social graph, clips, rooms, and moderation.

create table if not exists profiles (
  user_id text primary key,
  username text not null unique,
  display_name text not null,
  bio text not null default '',
  website text not null default '',
  avatar_url text not null default '',
  banner_url text not null default '',
  is_private boolean not null default false,
  is_verified boolean not null default false,
  role text not null default 'user',
  status text not null default 'active',
  status_note text not null default '',
  points integer not null default 900,
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists videos (
  id text primary key,
  user_id text not null,
  caption text not null default '',
  video_url text not null default '',
  poster_url text not null default '',
  sound_name text not null default 'Original audio',
  duration_ms integer not null default 0,
  trim_start_ms integer not null default 0,
  trim_end_ms integer not null default 0,
  status text not null default 'published',
  view_count integer not null default 0,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  save_count integer not null default 0,
  share_count integer not null default 0,
  repost_count integer not null default 0,
  repost_of text,
  repost_quote text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists videos_user_idx on videos (user_id, status, created_at desc);
create index if not exists videos_status_idx on videos (status, created_at desc);

create table if not exists video_tags (
  video_id text not null,
  tag text not null,
  primary key (video_id, tag)
);
create index if not exists video_tags_tag_idx on video_tags (tag);

create table if not exists likes (
  user_id text not null,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
create index if not exists likes_video_idx on likes (video_id);

create table if not exists saves (
  user_id text not null,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists follows (
  follower_id text not null,
  following_id text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id)
);
create index if not exists follows_following_idx on follows (following_id, status);

create table if not exists comments (
  id text primary key,
  video_id text not null,
  user_id text not null,
  parent_id text,
  body text not null,
  pinned boolean not null default false,
  like_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists comments_video_idx on comments (video_id, created_at);

create table if not exists comment_likes (
  user_id text not null,
  comment_id text not null,
  primary key (user_id, comment_id)
);

create table if not exists views (
  user_id text not null,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists dismissals (
  user_id text not null,
  video_id text not null,
  primary key (user_id, video_id)
);

create table if not exists blocks (
  blocker_id text not null,
  blocked_id text not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create table if not exists notifications (
  id text primary key,
  user_id text not null,
  actor_id text,
  type text not null,
  entity_id text not null default '',
  body text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, created_at desc);

create table if not exists conversations (
  id text primary key,
  created_at timestamptz not null default now()
);

create table if not exists conversation_members (
  conversation_id text not null,
  user_id text not null,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on conversation_members (user_id);

create table if not exists messages (
  id text primary key,
  conversation_id text not null,
  sender_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists messages_convo_idx on messages (conversation_id, created_at);

create table if not exists reports (
  id text primary key,
  reporter_id text not null,
  target_type text not null,
  target_id text not null,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id text primary key,
  actor_id text not null,
  action text not null,
  target text not null default '',
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists lives (
  id text primary key,
  host_id text not null,
  title text not null,
  video_url text not null default '',
  poster_url text not null default '',
  status text not null default 'live',
  viewer_peak integer not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists live_viewers (
  live_id text not null,
  user_id text not null,
  last_seen timestamptz not null default now(),
  primary key (live_id, user_id)
);

create table if not exists live_bans (
  live_id text not null,
  user_id text not null,
  primary key (live_id, user_id)
);

create table if not exists live_chats (
  id text primary key,
  live_id text not null,
  user_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists live_chats_idx on live_chats (live_id, created_at);

create table if not exists gifts (
  id text primary key,
  live_id text not null,
  from_id text not null,
  to_id text not null,
  gift text not null,
  points integer not null,
  created_at timestamptz not null default now()
);

insert into profiles (user_id, username, display_name, bio, is_verified, onboarded, points, created_at)
values
  ('seed:nova', 'novalane', 'Nova Lane', 'Night markets, rain, and the long way home.', true, true, 1200, now() - interval '40 days'),
  ('seed:kilo', 'kiloreef', 'Kilo Reef', 'Chasing glass before the wind changes.', false, true, 860, now() - interval '36 days'),
  ('seed:mara', 'maraclay', 'Mara Clay', 'Clay, kilns, and slow mornings.', false, true, 740, now() - interval '30 days'),
  ('seed:jun', 'junpark', 'Jun Park', 'Empty bowls, full speed.', false, true, 980, now() - interval '28 days'),
  ('seed:sol', 'solatelier', 'Sol Atelier', 'Clothes, concrete, and quiet color.', true, true, 1100, now() - interval '21 days'),
  ('seed:rio', 'riobeans', 'Rio Beans', 'Coffee as a daily film.', false, true, 640, now() - interval '18 days'),
  ('seed:ada', 'adavolt', 'Ada Volt', 'Movement, dust, and daylight.', true, true, 1500, now() - interval '14 days'),
  ('seed:nico', 'nicoridge', 'Nico Ridge', 'Above the clouds whenever I can.', false, true, 880, now() - interval '9 days')
on conflict (user_id) do nothing;

insert into videos (
  id, user_id, caption, video_url, poster_url, sound_name, duration_ms, view_count, share_count, created_at
) values
  ('seed-01', 'seed:nova', 'Steam, sodium, and a Tuesday that refused to end. #nightmarket #city', '/media/01.mp4', '/posters/01.jpg', 'Room tone', 6000, 18420, 240, now() - interval '2 hours'),
  ('seed-02', 'seed:kilo', 'Blue hour, one clean wall of water. #ocean #dawn', '/media/02.mp4', '/posters/02.jpg', 'Shore', 6000, 22110, 180, now() - interval '2 days'),
  ('seed-03', 'seed:mara', 'Centering the clay until it tells the truth. #ceramic #studio', '/media/03.mp4', '/posters/03.jpg', 'Wheel', 6000, 9640, 96, now() - interval '3 days'),
  ('seed-04', 'seed:jun', 'Nobody on it. That''s the point. #skate #concrete', '/media/04.mp4', '/posters/04.jpg', 'Bowl', 6000, 30550, 410, now() - interval '4 days'),
  ('seed-05', 'seed:sol', 'Look 04, corridor light, no soundtrack but the room. #fashion #look', '/media/05.mp4', '/posters/05.jpg', 'Corridor', 6000, 14220, 205, now() - interval '12 hours'),
  ('seed-06', 'seed:rio', 'Crema, then the day can start. #coffee #ritual', '/media/06.mp4', '/posters/06.jpg', 'Bar', 6000, 17880, 166, now() - interval '1 day'),
  ('seed-07', 'seed:ada', 'Dust does half the choreography. #dance #light', '/media/07.mp4', '/posters/07.jpg', 'Loft', 6000, 8900, 120, now() - interval '5 days'),
  ('seed-08', 'seed:nico', 'Left before sunrise. Worth the cold. #trail #sunrise', '/media/08.mp4', '/posters/08.jpg', 'Wind', 6000, 25640, 330, now() - interval '6 days')
on conflict (id) do nothing;

insert into video_tags (video_id, tag) values
  ('seed-01', 'nightmarket'), ('seed-01', 'city'),
  ('seed-02', 'ocean'), ('seed-02', 'dawn'),
  ('seed-03', 'ceramic'), ('seed-03', 'studio'),
  ('seed-04', 'skate'), ('seed-04', 'concrete'),
  ('seed-05', 'fashion'), ('seed-05', 'look'),
  ('seed-06', 'coffee'), ('seed-06', 'ritual'),
  ('seed-07', 'dance'), ('seed-07', 'light'),
  ('seed-08', 'trail'), ('seed-08', 'sunrise')
on conflict do nothing;

insert into likes (user_id, video_id) values
  ('seed:kilo', 'seed-01'), ('seed:rio', 'seed-01'), ('seed:ada', 'seed-01'),
  ('seed:nova', 'seed-02'), ('seed:nico', 'seed-02'), ('seed:mara', 'seed-02'),
  ('seed:sol', 'seed-03'), ('seed:ada', 'seed-03'),
  ('seed:nova', 'seed-04'), ('seed:kilo', 'seed-04'), ('seed:rio', 'seed-04'), ('seed:nico', 'seed-04'), ('seed:sol', 'seed-04'),
  ('seed:mara', 'seed-05'), ('seed:jun', 'seed-05'), ('seed:ada', 'seed-05'),
  ('seed:nova', 'seed-06'), ('seed:jun', 'seed-06'), ('seed:nico', 'seed-06'), ('seed:kilo', 'seed-06'),
  ('seed:rio', 'seed-07'), ('seed:sol', 'seed-07'),
  ('seed:mara', 'seed-08'), ('seed:jun', 'seed-08'), ('seed:rio', 'seed-08'), ('seed:ada', 'seed-08'), ('seed:nova', 'seed-08')
on conflict do nothing;

insert into follows (follower_id, following_id, status) values
  ('seed:nova', 'seed:kilo', 'active'),
  ('seed:nova', 'seed:mara', 'active'),
  ('seed:nova', 'seed:jun', 'active'),
  ('seed:kilo', 'seed:nova', 'active'),
  ('seed:kilo', 'seed:nico', 'active'),
  ('seed:mara', 'seed:rio', 'active'),
  ('seed:jun', 'seed:nova', 'active'),
  ('seed:jun', 'seed:sol', 'active'),
  ('seed:sol', 'seed:ada', 'active'),
  ('seed:sol', 'seed:nova', 'active'),
  ('seed:rio', 'seed:ada', 'active'),
  ('seed:rio', 'seed:jun', 'active'),
  ('seed:ada', 'seed:nico', 'active'),
  ('seed:ada', 'seed:sol', 'active'),
  ('seed:nico', 'seed:kilo', 'active'),
  ('seed:nico', 'seed:mara', 'active')
on conflict do nothing;

insert into comments (id, video_id, user_id, parent_id, body, pinned, created_at) values
  ('seed-c1', 'seed-01', 'seed:jun', null, 'The steam in this frame is doing too much. I love it.', true, now() - interval '90 minutes'),
  ('seed-c2', 'seed-01', 'seed:rio', 'seed-c1', 'Same. Saving the grade.', false, now() - interval '70 minutes'),
  ('seed-c3', 'seed-04', 'seed:nova', null, 'Empty concrete is a whole genre.', false, now() - interval '3 days'),
  ('seed-c4', 'seed-06', 'seed:kilo', null, 'I can hear this pour.', false, now() - interval '20 hours'),
  ('seed-c5', 'seed-08', 'seed:ada', null, 'The cold looks worth it.', false, now() - interval '5 days')
on conflict (id) do nothing;

update videos v set like_count = (select count(*)::int from likes l where l.video_id = v.id);
update videos v set comment_count = (select count(*)::int from comments c where c.video_id = v.id);

insert into lives (id, host_id, title, video_url, poster_url, status, viewer_peak, started_at)
values ('live-loft', 'seed:ada', 'Loft hour', '/media/07.mp4', '/posters/07.jpg', 'live', 4, now() - interval '25 minutes')
on conflict (id) do nothing;

insert into live_chats (id, live_id, user_id, body, created_at) values
  ('live-m1', 'live-loft', 'seed:rio', 'The light in here is ridiculous.', now() - interval '8 minutes'),
  ('live-m2', 'live-loft', 'seed:ada', 'Stay for the turn.', now() - interval '6 minutes')
on conflict (id) do nothing;

insert into audit_logs (id, actor_id, action, target, detail)
values ('audit-seed', 'seed:nova', 'catalog.seed', 'videos', 'Opened the catalog with eight films.')
on conflict (id) do nothing;
