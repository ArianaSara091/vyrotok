import { createServerFn } from "@tanstack/react-start";
import type { Sql } from "@/lib/db";
import { authMiddleware } from "@/lib/auth/middleware";
import { optionalAuth } from "@/lib/vyro/optional-auth";
import type {
  CommentDTO,
  FeedPage,
  FollowStatus,
  GiftKind,
  LiveCard,
  LiveMessage,
  MessageDTO,
  NoteDTO,
  ProfileDTO,
  PublicUser,
  SuggestedPerson,
  ThreadPreview,
  VideoCard,
  ViewerDTO,
} from "@/lib/vyro/types";

type Row = Record<string, unknown>;

const PAGE = 4;

async function db(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function flag(v: unknown): boolean {
  return v === true || v === "t" || v === "true" || v === 1;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  const d = new Date(String(v ?? ""));
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function timeLabel(v: unknown): string {
  const t = new Date(iso(v)).getTime();
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (86400 * 7))}w`;
}

function uidOf(context: unknown): string {
  const id = (context as { userId?: string | null }).userId;
  return id ? String(id) : "";
}

function mustUid(context: unknown): string {
  const id = uidOf(context);
  if (!id) throw new Error("Unauthorized");
  return id;
}

function tagsOf(caption: string): string[] {
  const set = new Set<string>();
  for (const m of caption.matchAll(/#([a-z0-9_]{1,24})/gi)) set.add(m[1].toLowerCase());
  return [...set].slice(0, 8);
}

function cleanUsername(input: string): string {
  const u = input.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(u)) {
    throw new Error("Usernames are 3–20 letters, numbers, or underscores.");
  }
  return u;
}

function normalizeSite(input: string): string {
  const t = input.trim();
  if (!t) return "";
  const withProto = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString().slice(0, 180);
  } catch {
    return "";
  }
}

function clipText(input: string, max: number): string {
  return input.replace(/\s+/g, " ").trim().slice(0, max);
}

function okProfileImage(value: string, max: number, allowPoster = false) {
  if (!value) return true;
  if (value.startsWith("data:image/") && value.length < max) return true;
  if (allowPoster && /^\/posters\/[\w.-]+$/.test(value)) return true;
  return false;
}

async function notify(
  sql: Sql,
  userId: string,
  actorId: string | null,
  type: string,
  entityId: string,
  body: string,
) {
  if (!userId || (actorId && actorId === userId)) return;
  await sql`insert into notifications (id, user_id, actor_id, type, entity_id, body)
    values (${crypto.randomUUID()}, ${userId}, ${actorId}, ${type}, ${entityId}, ${body})`;
}

async function notifyMentions(sql: Sql, actorId: string, text: string, entityId: string) {
  const names = [
    ...new Set([...text.matchAll(/@([a-z0-9_]{3,20})/gi)].map((m) => m[1].toLowerCase())),
  ];
  for (const name of names) {
    const rows = await sql<Row>`select user_id from profiles where username = ${name}`;
    const id = rows[0]?.user_id ? String(rows[0].user_id) : "";
    if (id) await notify(sql, id, actorId, "mention", entityId, "mentioned you");
  }
}

async function loadRow(sql: Sql, userId: string): Promise<Row | null> {
  const rows = await sql<Row>`select * from profiles where user_id = ${userId}`;
  return rows[0] ?? null;
}

function assertCanPost(row: Row | null) {
  if (!row) throw new Error("Finish setting up your profile first.");
  const status = String(row.status);
  if (status === "banned") throw new Error("This account is banned.");
  if (status === "suspended") throw new Error("This account is suspended.");
}

async function audit(sql: Sql, actorId: string, action: string, target: string, detail: string) {
  await sql`insert into audit_logs (id, actor_id, action, target, detail)
    values (${crypto.randomUUID()}, ${actorId}, ${action}, ${target}, ${detail})`;
}

async function followState(sql: Sql, viewer: string, target: string): Promise<FollowStatus> {
  if (!viewer) return "none";
  if (viewer === target) return "self";
  const rows = await sql<Row>`select status from follows where follower_id = ${viewer} and following_id = ${target}`;
  const s = String(rows[0]?.status ?? "");
  if (s === "active" || s === "pending") return s;
  return "none";
}

async function blockedEither(sql: Sql, a: string, b: string): Promise<boolean> {
  if (!a || !b || a === b) return false;
  const rows = await sql`select 1 as x from blocks
    where (blocker_id = ${a} and blocked_id = ${b})
       or (blocker_id = ${b} and blocked_id = ${a})
    limit 1`;
  return rows.length > 0;
}

const VIDEO_SELECT = `
  select
    v.id, v.user_id, v.caption, v.video_url, v.poster_url, v.sound_name,
    v.duration_ms, v.trim_start_ms, v.trim_end_ms,
    v.view_count + v.view_boost as view_count,
    v.like_count + v.like_boost as like_count,
    v.comment_count + v.comment_boost as comment_count,
    v.save_count, v.share_count, v.repost_count, v.repost_of,
    v.repost_quote, v.created_at, v.status,
    p.username, p.display_name, p.avatar_url, p.is_verified,
    op.username as original_username,
    exists(select 1 from likes l where l.video_id = v.id and l.user_id = $1) as liked,
    exists(select 1 from saves s where s.video_id = v.id and s.user_id = $1) as saved,
    exists(
      select 1 from videos r
      where r.user_id = $1 and r.status = 'published'
        and r.repost_of = coalesce(v.repost_of, v.id)
    ) as reposted
  from videos v
  join profiles p on p.user_id = v.user_id
  left join videos ov on ov.id = v.repost_of
  left join profiles op on op.user_id = ov.user_id
`;

const VISIBLE = `
  v.status = 'published'
  and v.user_id not like 'seed:%'
  and p.status in ('active', 'warned')
  and (
    p.is_private = false
    or v.user_id = $1
    or exists (
      select 1 from follows f
      where f.follower_id = $1 and f.following_id = v.user_id and f.status = 'active'
    )
  )
  and not exists (
    select 1 from blocks b
    where (b.blocker_id = $1 and b.blocked_id = v.user_id)
       or (b.blocked_id = $1 and b.blocker_id = v.user_id)
  )
`;

const SCORE = `(
  ln(1 + v.like_count) * 2.2
  + ln(1 + v.comment_count) * 1.4
  + ln(1 + v.save_count)
  + case when exists (
      select 1 from follows f
      where f.follower_id = $1 and f.following_id = v.user_id and f.status = 'active'
    ) then 3.4 else 0 end
  + case when exists (
      select 1 from video_tags vt
      join video_tags mine on mine.tag = vt.tag
      join likes lk on lk.video_id = mine.video_id and lk.user_id = $1
      where vt.video_id = v.id and mine.video_id <> v.id
    ) then 2.2 else 0 end
  - case when exists (
      select 1 from views vw where vw.user_id = $1 and vw.video_id = v.id
    ) then 1.8 else 0 end
  - extract(epoch from (now() - v.created_at)) / 86400.0 * 0.18
) desc, v.created_at desc`;

function toVideo(r: Row, tags: string[]): VideoCard {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    username: String(r.username),
    displayName: String(r.display_name),
    avatarUrl: String(r.avatar_url ?? ""),
    isVerified: flag(r.is_verified),
    caption: String(r.caption ?? ""),
    videoUrl: String(r.video_url ?? ""),
    posterUrl: String(r.poster_url ?? ""),
    soundName: String(r.sound_name ?? "Original audio"),
    durationMs: num(r.duration_ms),
    trimStartMs: num(r.trim_start_ms),
    trimEndMs: num(r.trim_end_ms),
    viewCount: num(r.view_count),
    likeCount: num(r.like_count),
    commentCount: num(r.comment_count),
    saveCount: num(r.save_count),
    shareCount: num(r.share_count),
    repostCount: num(r.repost_count),
    repostOf: r.repost_of ? String(r.repost_of) : null,
    repostQuote: String(r.repost_quote ?? ""),
    originalUsername: r.original_username ? String(r.original_username) : null,
    createdAt: iso(r.created_at),
    timeLabel: timeLabel(r.created_at),
    liked: flag(r.liked),
    saved: flag(r.saved),
    reposted: flag(r.reposted),
    tags,
  };
}

async function fetchVideos(
  sql: Sql,
  uid: string,
  where: string,
  params: unknown[],
  order: string,
  limit: number,
  offset = 0,
): Promise<VideoCard[]> {
  const all = [uid, ...params, limit, offset];
  const limitPh = all.length - 1;
  const offsetPh = all.length;
  const rows = await sql.query<Row>(
    `${VIDEO_SELECT} where ${where} order by ${order} limit $${limitPh} offset $${offsetPh}`,
    all,
  );
  if (!rows.length) return [];
  const ids = rows.map((r) => String(r.id));
  const ph = ids.map((_, i) => `$${i + 1}`).join(",");
  const tags = await sql.query<Row>(
    `select video_id, tag from video_tags where video_id in (${ph})`,
    ids,
  );
  const map = new Map<string, string[]>();
  for (const t of tags) {
    const id = String(t.video_id);
    const list = map.get(id) ?? [];
    list.push(String(t.tag));
    map.set(id, list);
  }
  return rows.map((r) => toVideo(r, map.get(String(r.id)) ?? []));
}

async function profileDto(sql: Sql, viewer: string, row: Row): Promise<ProfileDTO> {
  const userId = String(row.user_id);
  const isMe = viewer === userId;
  const followers = await sql<Row>`select (count(*)::int + coalesce((select follower_boost from profiles where user_id = ${userId}), 0)) as n from follows where following_id = ${userId} and status = 'active'`;
  const following = await sql<Row>`select count(*)::int as n from follows where follower_id = ${userId} and status = 'active'`;
  const likes = await sql<Row>`select coalesce(sum(like_count + like_boost), 0)::int as n from videos where user_id = ${userId} and status = 'published'`;
  const videoCount = await sql<Row>`select count(*)::int as n from videos where user_id = ${userId} and status = 'published'`;
  const follow = await followState(sql, viewer, userId);
  const blocked = await blockedEither(sql, viewer, userId);
  const locked = blocked || (flag(row.is_private) && !isMe && follow !== "active");
  return {
    userId,
    username: String(row.username),
    displayName: String(row.display_name),
    bio: locked && !isMe ? "" : String(row.bio ?? ""),
    website: locked && !isMe ? "" : String(row.website ?? ""),
    avatarUrl: String(row.avatar_url ?? ""),
    bannerUrl: locked && !isMe ? "" : String(row.banner_url ?? ""),
    isPrivate: flag(row.is_private),
    isVerified: flag(row.is_verified),
    role: isMe ? String(row.role ?? "user") : "user",
    status: isMe ? String(row.status ?? "active") : "active",
    statusNote: isMe ? String(row.status_note ?? "") : "",
    points: isMe ? num(row.points) : 0,
    onboarded: isMe ? flag(row.onboarded) : true,
    followers: num(followers[0]?.n),
    following: num(following[0]?.n),
    likes: num(likes[0]?.n),
    videoCount: num(videoCount[0]?.n),
    isMe,
    followStatus: follow,
    blocked,
    locked,
  };
}

function toPublic(row: Row, followers: number, follow: FollowStatus): PublicUser {
  return {
    userId: String(row.user_id),
    username: String(row.username),
    displayName: String(row.display_name),
    bio: String(row.bio ?? ""),
    avatarUrl: String(row.avatar_url ?? ""),
    isVerified: flag(row.is_verified),
    isPrivate: flag(row.is_private),
    followers,
    followStatus: follow,
  };
}

function toComment(r: Row): CommentDTO {
  return {
    id: String(r.id),
    videoId: String(r.video_id),
    userId: String(r.user_id),
    parentId: r.parent_id ? String(r.parent_id) : null,
    body: String(r.body ?? ""),
    pinned: flag(r.pinned),
    likeCount: num(r.like_count),
    createdAt: iso(r.created_at),
    timeLabel: timeLabel(r.created_at),
    username: String(r.username),
    displayName: String(r.display_name),
    avatarUrl: String(r.avatar_url ?? ""),
    isVerified: flag(r.is_verified),
    liked: flag(r.liked),
  };
}

function toLive(r: Row): LiveCard {
  return {
    id: String(r.id),
    hostId: String(r.host_id),
    title: String(r.title ?? ""),
    videoUrl: String(r.video_url ?? ""),
    posterUrl: String(r.poster_url ?? ""),
    status: String(r.status ?? "ended"),
    viewers: num(r.viewers),
    viewerPeak: num(r.viewer_peak),
    username: String(r.username ?? ""),
    displayName: String(r.display_name ?? ""),
    avatarUrl: String(r.avatar_url ?? ""),
    isVerified: flag(r.is_verified),
    startedLabel: timeLabel(r.started_at),
  };
}

const NOT_DISMISSED = `not exists (select 1 from dismissals d where d.user_id = $1 and d.video_id = v.id)`;

export const getFeed = createServerFn({ method: "POST" })
  .validator((input: unknown): { tab: "foryou" | "following"; cursor: number } => {
    const o = (input ?? {}) as { tab?: unknown; cursor?: unknown };
    const cursor = Math.max(0, Math.min(10_000, Math.floor(Number(o.cursor) || 0)));
    return { tab: o.tab === "following" ? "following" : "foryou", cursor };
  })
  .middleware([optionalAuth])
  .handler(async ({ context, data }): Promise<FeedPage> => {
    const sql = await db();
    const uid = uidOf(context);
    const following =
      data.tab === "following"
        ? `and (v.user_id = $1 or exists (
            select 1 from follows f2
            where f2.follower_id = $1 and f2.following_id = v.user_id and f2.status = 'active'
          ))`
        : "";
    const where = `${VISIBLE} and ${NOT_DISMISSED} ${following}`;
    const order = data.tab === "following" ? "v.created_at desc" : SCORE;
    const items = await fetchVideos(sql, uid, where, [], order, PAGE, data.cursor);
    return { items, nextCursor: items.length === PAGE ? data.cursor + items.length : null };
  });

export const getVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const id = String((input as { id?: unknown })?.id ?? "");
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(id)) throw new Error("Missing clip.");
    return { id };
  })
  .middleware([optionalAuth])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const items = await fetchVideos(
      sql,
      uidOf(context),
      `v.id = $2 and ((${VISIBLE}) or v.user_id = $1)`,
      [data.id],
      "v.created_at desc",
      1,
      0,
    );
    return items[0] ?? null;
  });

export const getComments = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([optionalAuth])
  .handler(async ({ context, data }): Promise<CommentDTO[]> => {
    const sql = await db();
    const rows = await sql.query<Row>(
      `select c.id, c.video_id, c.user_id, c.parent_id, c.body, c.pinned, c.like_count, c.created_at,
              p.username, p.display_name, p.avatar_url, p.is_verified,
              exists(select 1 from comment_likes cl where cl.comment_id = c.id and cl.user_id = $2) as liked
       from comments c
       join profiles p on p.user_id = c.user_id
       where c.video_id = $1
       order by c.pinned desc, c.created_at asc`,
      [data.id, uidOf(context)],
    );
    return rows.map(toComment);
  });

export const ensureMe = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { name?: unknown; email?: unknown };
    return { name: String(o.name ?? "").slice(0, 80), email: String(o.email ?? "").slice(0, 160) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<ProfileDTO> => {
    const sql = await db();
    const userId = mustUid(context);
    let existing = await loadRow(sql, userId);
    if (!existing) {
      const raw = (data.email.split("@")[0] || data.name || "member").toLowerCase();
      let base = raw.replace(/[^a-z0-9_]/g, "").slice(0, 16);
      if (base.length < 3) base = `member${base}`.slice(0, 16);
      const admins = await sql<Row>`select count(*)::int as n from profiles where role in ('admin', 'owner', 'moderator')`;
      const role = num(admins[0]?.n) === 0 ? "owner" : "user";
      const display = clipText(data.name, 40) || base;
      for (let attempt = 0; attempt < 6; attempt++) {
        const username = attempt === 0 ? base : `${base.slice(0, 12)}${1000 + attempt * 97 + Math.floor(Math.random() * 80)}`.slice(0, 20);
        try {
          await sql`insert into profiles (user_id, username, display_name, role, points)
            values (${userId}, ${username}, ${display}, ${role}, 900)
            on conflict (user_id) do nothing`;
          break;
        } catch (error) {
          if (attempt === 5) throw error;
        }
      }
      existing = await loadRow(sql, userId);
      if (existing) {
        await notify(sql, userId, null, "system", "", "Welcome to VYRO. The line is vertical, and your first clip can go up tonight.");
      }
    }
    if (!existing) throw new Error("Could not create your profile.");
    return profileDto(sql, userId, existing);
  });

export const updateProfile = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    return {
      username: String(o.username ?? ""),
      displayName: String(o.displayName ?? ""),
      bio: String(o.bio ?? ""),
      website: String(o.website ?? ""),
      avatarUrl: String(o.avatarUrl ?? ""),
      bannerUrl: String(o.bannerUrl ?? ""),
      isPrivate: Boolean(o.isPrivate),
    };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<ProfileDTO> => {
    const sql = await db();
    const userId = mustUid(context);
    const row = await loadRow(sql, userId);
    assertCanPost(row);
    const username = cleanUsername(data.username);
    const displayName = clipText(data.displayName, 40);
    if (!displayName) throw new Error("Add a display name.");
    const taken = await sql<Row>`select user_id from profiles where username = ${username} and user_id <> ${userId}`;
    if (taken.length) throw new Error("That username is taken.");
    const avatar = data.avatarUrl;
    const banner = data.bannerUrl;
    if (avatar && !okProfileImage(avatar, 400_000)) {
      throw new Error("Profile photo is too large.");
    }
    if (banner && !okProfileImage(banner, 700_000, true)) {
      throw new Error("Banner is too large.");
    }
    await sql`update profiles set
      username = ${username},
      display_name = ${displayName},
      bio = ${data.bio.trim().slice(0, 180)},
      website = ${normalizeSite(data.website)},
      avatar_url = ${avatar},
      banner_url = ${banner},
      is_private = ${data.isPrivate},
      onboarded = true
      where user_id = ${userId}`;
    const next = await loadRow(sql, userId);
    if (!next) throw new Error("Profile missing.");
    return profileDto(sql, userId, next);
  });

export const getProfile = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({
    username: String((input as { username?: unknown })?.username ?? "").toLowerCase().slice(0, 24),
  }))
  .middleware([optionalAuth])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const viewer = uidOf(context);
    const rows = await sql<Row>`select * from profiles where username = ${data.username} and status <> 'banned'`;
    if (!rows[0]) {
      return {
        profile: null,
        videos: [] as VideoCard[],
        liked: [] as VideoCard[],
        saved: [] as VideoCard[],
        reposts: [] as VideoCard[],
        drafts: [] as VideoCard[],
        requests: [] as PublicUser[],
        profileViews: 0,
      };
    }
    const profile = await profileDto(sql, viewer, rows[0]);
    if (viewer && viewer !== profile.userId) {
      await sql`insert into profile_views (viewer_id, profile_id, seen_at)
        values (${viewer}, ${profile.userId}, now())
        on conflict (viewer_id, profile_id) do update set seen_at = now()`;
    }
    const videos = profile.locked
      ? []
      : await fetchVideos(sql, viewer, `${VISIBLE} and v.user_id = $2 and v.repost_of is null`, [profile.userId], "v.created_at desc", 36, 0);
    const reposts = profile.locked
      ? []
      : await fetchVideos(
          sql,
          viewer,
          `${VISIBLE} and v.user_id = $2 and v.repost_of is not null`,
          [profile.userId],
          "v.created_at desc",
          36,
          0,
        );
    const liked = profile.isMe
      ? await fetchVideos(
          sql,
          viewer,
          `${VISIBLE} and exists (select 1 from likes l where l.video_id = v.id and l.user_id = $1)`,
          [],
          "v.created_at desc",
          36,
          0,
        )
      : [];
    const saved = profile.isMe
      ? await fetchVideos(
          sql,
          viewer,
          `${VISIBLE} and exists (select 1 from saves s where s.video_id = v.id and s.user_id = $1)`,
          [],
          "v.created_at desc",
          36,
          0,
        )
      : [];
    const drafts = profile.isMe
      ? await fetchVideos(sql, viewer, `v.user_id = $1 and v.status = 'draft'`, [], "v.created_at desc", 12, 0)
      : [];
    let requests: PublicUser[] = [];
    if (profile.isMe) {
      const req = await sql<Row>`select p.*,
          (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers
        from follows f join profiles p on p.user_id = f.follower_id
        where f.following_id = ${viewer} and f.status = 'pending'
        order by f.created_at desc`;
      requests = req.map((r) => toPublic(r, num(r.followers), "pending"));
    }
    const viewRows = profile.isMe
      ? await sql<Row>`select count(*)::int as n from profile_views where profile_id = ${viewer} and seen_at > now() - interval '7 days'`
      : [];
    const friendRows = await sql<Row>`select count(*)::int as n from follows a
      join follows b on b.follower_id = a.following_id and b.following_id = a.follower_id and b.status = 'active'
      where a.follower_id = ${profile.userId} and a.status = 'active'`;
    return { profile, videos, liked, saved, reposts, drafts, requests, profileViews: num(viewRows[0]?.n), friends: num(friendRows[0]?.n) };
  });

export const getConnections = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { username?: unknown; kind?: unknown };
    const kind = o.kind === "followers" || o.kind === "friends" || o.kind === "suggested" ? o.kind : "following";
    return { username: String(o.username ?? "").toLowerCase(), kind };
  })
  .middleware([optionalAuth])
  .handler(async ({ context, data }): Promise<Array<PublicUser & { followsYou: boolean; newPosts: number }>> => {
    const sql = await db();
    const viewer = uidOf(context);
    const rows = await sql<Row>`select * from profiles where username = ${data.username}`;
    if (!rows[0]) return [];
    const profile = await profileDto(sql, viewer, rows[0]);
    if (profile.locked) return [];
    const owner = profile.userId;
    const extra = `,
      exists (
        select 1 from follows back
        where back.follower_id = p.user_id and back.following_id = $2 and back.status = 'active'
      ) as follows_you,
      (select count(*)::int from videos v where v.user_id = p.user_id and v.status = 'published' and v.created_at > now() - interval '7 days') as new_posts`;
    const sqlText =
      data.kind === "followers"
        ? `select p.*,
             (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers,
             (select status from follows mine where mine.follower_id = $2 and mine.following_id = p.user_id) as follow_status
             ${extra}
           from follows f join profiles p on p.user_id = f.follower_id
           where f.following_id = $1 and f.status = 'active'
           order by f.created_at desc limit 80`
        : data.kind === "friends"
          ? `select p.*,
             (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers,
             (select status from follows mine where mine.follower_id = $2 and mine.following_id = p.user_id) as follow_status
             ${extra}
           from follows a
           join follows b on b.follower_id = a.following_id and b.following_id = a.follower_id and b.status = 'active'
           join profiles p on p.user_id = a.following_id
           where a.follower_id = $1 and a.status = 'active'
           order by a.created_at desc limit 80`
          : data.kind === "suggested"
            ? `select p.*,
             (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers,
             (select status from follows mine where mine.follower_id = $2 and mine.following_id = p.user_id) as follow_status
             ${extra}
           from profiles p
           where p.status = 'active' and p.user_id <> $1 and p.user_id not like 'seed:%'
             and not exists (
               select 1 from follows f where f.follower_id = $1 and f.following_id = p.user_id and f.status = 'active'
             )
           order by followers desc, p.created_at desc limit 40`
            : `select p.*,
             (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers,
             (select status from follows mine where mine.follower_id = $2 and mine.following_id = p.user_id) as follow_status
             ${extra}
           from follows f join profiles p on p.user_id = f.following_id
           where f.follower_id = $1 and f.status = 'active'
           order by f.created_at desc limit 80`;
    const list = await sql.query<Row>(sqlText, [owner, viewer]);
    return list.map((r) => {
      const s = String(r.follow_status ?? "");
      const follow: FollowStatus = viewer === String(r.user_id) ? "self" : s === "active" || s === "pending" ? s : "none";
      return { ...toPublic(r, num(r.followers), follow), followsYou: flag(r.follows_you), newPosts: num(r.new_posts) };
    });
  });

export const recordProfileView = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ userId: String((input as { userId?: unknown })?.userId ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    if (!data.userId || data.userId === uid) return { ok: true };
    await sql`insert into profile_views (viewer_id, profile_id, seen_at)
      values (${uid}, ${data.userId}, now())
      on conflict (viewer_id, profile_id) do update set seen_at = now()`;
    return { ok: true };
  });

export const listProfileViews = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ViewerDTO[]> => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql.query<Row>(
      `select p.*, v.seen_at, v.nudged_at,
         (select count(*)::int from follows f2 where f2.following_id = p.user_id and f2.status = 'active') + p.follower_boost as followers,
         (select status from follows mine where mine.follower_id = $1 and mine.following_id = p.user_id) as follow_status,
         exists (
           select 1 from follows back
           where back.follower_id = p.user_id and back.following_id = $1 and back.status = 'active'
         ) as follows_you
       from profile_views v
       join profiles p on p.user_id = v.viewer_id
       where v.profile_id = $1 and p.status <> 'banned'
       order by v.seen_at desc
       limit 60`,
      [uid],
    );
    return rows.map((row) => {
      const status = String(row.follow_status ?? "");
      const follow: FollowStatus = status === "active" || status === "pending" ? status : "none";
      const followsYou = flag(row.follows_you);
      return {
        ...toPublic(row, num(row.followers), follow),
        followsYou,
        nudged: Boolean(row.nudged_at),
        note: followsYou ? "Follows you" : "Viewed your profile",
        timeLabel: timeLabel(row.seen_at),
      };
    });
  });

export const nudgeViewer = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ userId: String((input as { userId?: unknown })?.userId ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    if (!me) throw new Error("Finish setting up your profile first.");
    const updated = await sql`update profile_views set nudged_at = now()
      where profile_id = ${uid} and viewer_id = ${data.userId}
      returning viewer_id`;
    if (!updated.length) throw new Error("That person has not opened your profile.");
    await notify(sql, data.userId, uid, "nudge", String(me.username), "nudged you");
    return { ok: true };
  });

export const suggestPeople = createServerFn({ method: "POST" })
  .middleware([optionalAuth])
  .handler(async ({ context }): Promise<SuggestedPerson[]> => {
    const sql = await db();
    const viewer = uidOf(context);
    const rows = await sql.query<Row>(
      `select p.*,
         (select count(*)::int from follows f where f.following_id = p.user_id and f.status = 'active') + p.follower_boost as followers,
         (select status from follows mine where mine.follower_id = $1 and mine.following_id = p.user_id) as follow_status,
         exists (
           select 1 from follows back
           where back.follower_id = p.user_id and back.following_id = $1 and back.status = 'active'
         ) as follows_you
       from profiles p
       where p.status = 'active' and p.user_id <> $1 and p.user_id not like 'seed:%'
         and not exists (
           select 1 from blocks b
           where (b.blocker_id = $1 and b.blocked_id = p.user_id)
              or (b.blocked_id = $1 and b.blocker_id = p.user_id)
         )
       order by followers desc, p.created_at asc
       limit 8`,
      [viewer],
    );
    if (!rows.length) return [];
    const ids = rows.map((row) => String(row.user_id));
    const ph = ids.map((_, i) => `$${i + 1}`).join(",");
    const clips = await sql.query<Row>(
      `select id, user_id, poster_url from videos
       where status = 'published' and user_id in (${ph})
       order by like_count desc`,
      ids,
    );
    return rows.map((row) => {
      const id = String(row.user_id);
      const status = String(row.follow_status ?? "");
      const follow: FollowStatus =
        !viewer ? "none" : status === "active" || status === "pending" ? status : "none";
      const followsYou = flag(row.follows_you);
      return {
        user: toPublic(row, num(row.followers), follow),
        posters: clips
          .filter((clip) => String(clip.user_id) === id && clip.poster_url)
          .slice(0, 4)
          .map((clip) => ({ id: String(clip.id), posterUrl: String(clip.poster_url) })),
        note: followsYou ? "Follows you" : "On VYRO",
      };
    });
  });

export const toggleFollow = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ userId: String((input as { userId?: unknown })?.userId ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    assertCanPost(me);
    if (data.userId === uid) throw new Error("You cannot follow yourself.");
    const target = await loadRow(sql, data.userId);
    if (!target || String(target.status) === "banned") throw new Error("That person is not on VYRO.");
    if (await blockedEither(sql, uid, data.userId)) throw new Error("That profile is blocked.");
    const existing = await sql<Row>`select status from follows where follower_id = ${uid} and following_id = ${data.userId}`;
    if (existing.length) {
      await sql`delete from follows where follower_id = ${uid} and following_id = ${data.userId}`;
      return { status: "none" as FollowStatus };
    }
    const status: FollowStatus = flag(target.is_private) ? "pending" : "active";
    await sql`insert into follows (follower_id, following_id, status) values (${uid}, ${data.userId}, ${status})`;
    await notify(
      sql,
      data.userId,
      uid,
      status === "pending" ? "follow_request" : "follow",
      uid,
      status === "pending" ? "requested to follow you" : "followed you",
    );
    return { status };
  });

export const resolveFollow = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { userId?: unknown; accept?: unknown };
    return { userId: String(o.userId ?? ""), accept: Boolean(o.accept) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    if (data.accept) {
      const updated = await sql`update follows set status = 'active'
        where follower_id = ${data.userId} and following_id = ${uid} and status = 'pending'
        returning follower_id`;
      if (updated.length) await notify(sql, data.userId, uid, "follow", uid, "accepted your follow request");
    } else {
      await sql`delete from follows where follower_id = ${data.userId} and following_id = ${uid} and status = 'pending'`;
    }
    return { ok: true };
  });

async function videoOwner(sql: Sql, id: string): Promise<Row | null> {
  const rows = await sql<Row>`select * from videos where id = ${id}`;
  return rows[0] ?? null;
}

export const toggleLike = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const video = await videoOwner(sql, data.id);
    if (!video || String(video.status) === "removed") throw new Error("Clip not found.");
    const existing = await sql`select 1 as x from likes where user_id = ${uid} and video_id = ${data.id}`;
    let liked = false;
    if (existing.length) {
      await sql`delete from likes where user_id = ${uid} and video_id = ${data.id}`;
    } else {
      await sql`insert into likes (user_id, video_id) values (${uid}, ${data.id})`;
      liked = true;
      await notify(sql, String(video.user_id), uid, "like", data.id, "liked your clip");
    }
    const counts = await sql<Row>`update videos set like_count = (select count(*)::int from likes where video_id = ${data.id}) where id = ${data.id} returning like_count + like_boost as like_count`;
    return { liked, likeCount: num(counts[0]?.like_count) };
  });

export const toggleSave = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const existing = await sql`select 1 as x from saves where user_id = ${uid} and video_id = ${data.id}`;
    let saved = false;
    if (existing.length) await sql`delete from saves where user_id = ${uid} and video_id = ${data.id}`;
    else {
      await sql`insert into saves (user_id, video_id) values (${uid}, ${data.id})`;
      saved = true;
    }
    const counts = await sql<Row>`update videos set save_count = (select count(*)::int from saves where video_id = ${data.id}) where id = ${data.id} returning save_count`;
    return { saved, saveCount: num(counts[0]?.save_count) };
  });

export const bumpShare = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .handler(async ({ data }) => {
    const sql = await db();
    await sql`update videos set share_count = share_count + 1 where id = ${data.id} and status = 'published'`;
    return { ok: true };
  });

export const recordView = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const inserted = await sql`insert into views (user_id, video_id) values (${uid}, ${data.id})
      on conflict do nothing returning video_id`;
    if (inserted.length) {
      await sql`update videos set view_count = view_count + 1 where id = ${data.id}`;
    }
    return { ok: true };
  });

export const dismissVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`insert into dismissals (user_id, video_id) values (${uid}, ${data.id}) on conflict do nothing`;
    return { ok: true };
  });

export const toggleRepost = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; quote?: unknown };
    return { id: String(o.id ?? ""), quote: String(o.quote ?? "").slice(0, 180) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const video = await videoOwner(sql, data.id);
    if (!video || String(video.status) !== "published") throw new Error("Clip not found.");
    const original = video.repost_of ? String(video.repost_of) : String(video.id);
    const existing = await sql<Row>`select id from videos where user_id = ${uid} and repost_of = ${original} and status = 'published'`;
    if (existing.length) {
      await sql`delete from videos where id = ${String(existing[0].id)} and user_id = ${uid}`;
    } else {
      const source = (await videoOwner(sql, original)) ?? video;
      await sql`insert into videos (
        id, user_id, caption, video_url, poster_url, sound_name, duration_ms, trim_start_ms, trim_end_ms,
        status, repost_of, repost_quote
      ) values (
        ${crypto.randomUUID()}, ${uid}, ${String(source.caption ?? "")}, ${String(source.video_url ?? "")},
        ${String(source.poster_url ?? "")}, ${String(source.sound_name ?? "Original audio")},
        ${num(source.duration_ms)}, ${num(source.trim_start_ms)}, ${num(source.trim_end_ms)},
        'published', ${original}, ${data.quote.trim()}
      )`;
      await notify(sql, String(source.user_id), uid, "repost", original, "reposted your clip");
    }
    const counts = await sql<Row>`update videos set repost_count = (
        select count(*)::int from videos r where r.repost_of = ${original} and r.status = 'published'
      ) where id = ${original} returning repost_count`;
    return { reposted: existing.length === 0, repostCount: num(counts[0]?.repost_count) };
  });

export const addComment = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { videoId?: unknown; parentId?: unknown; body?: unknown };
    return {
      videoId: String(o.videoId ?? ""),
      parentId: o.parentId ? String(o.parentId) : "",
      body: String(o.body ?? ""),
    };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }): Promise<CommentDTO> => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    assertCanPost(me);
    const body = data.body.trim().slice(0, 300);
    if (!body) throw new Error("Write a comment first.");
    const video = await videoOwner(sql, data.videoId);
    if (!video || String(video.status) !== "published") throw new Error("Clip not found.");
    let parentId: string | null = null;
    if (data.parentId) {
      const parent = await sql<Row>`select id, user_id from comments where id = ${data.parentId} and video_id = ${data.videoId}`;
      if (!parent.length) throw new Error("That reply target is gone.");
      parentId = data.parentId;
      await notify(sql, String(parent[0].user_id), uid, "comment", data.videoId, "replied to your comment");
    }
    const id = crypto.randomUUID();
    await sql`insert into comments (id, video_id, user_id, parent_id, body) values (${id}, ${data.videoId}, ${uid}, ${parentId}, ${body})`;
    await sql`update videos set comment_count = (select count(*)::int from comments where video_id = ${data.videoId}) where id = ${data.videoId}`;
    await notify(sql, String(video.user_id), uid, "comment", data.videoId, "commented on your clip");
    await notifyMentions(sql, uid, body, data.videoId);
    const rows = await sql.query<Row>(
      `select c.id, c.video_id, c.user_id, c.parent_id, c.body, c.pinned, c.like_count, c.created_at,
              p.username, p.display_name, p.avatar_url, p.is_verified, false as liked
       from comments c join profiles p on p.user_id = c.user_id where c.id = $1`,
      [id],
    );
    return toComment(rows[0]);
  });

export const toggleCommentLike = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const existing = await sql`select 1 as x from comment_likes where user_id = ${uid} and comment_id = ${data.id}`;
    if (existing.length) await sql`delete from comment_likes where user_id = ${uid} and comment_id = ${data.id}`;
    else await sql`insert into comment_likes (user_id, comment_id) values (${uid}, ${data.id})`;
    const counts = await sql<Row>`update comments set like_count = (select count(*)::int from comment_likes where comment_id = ${data.id}) where id = ${data.id} returning like_count`;
    return { liked: existing.length === 0, likeCount: num(counts[0]?.like_count) };
  });

export const pinComment = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const comment = await sql<Row>`select id, video_id, pinned from comments where id = ${data.id}`;
    if (!comment[0]) throw new Error("Comment not found.");
    const video = await videoOwner(sql, String(comment[0].video_id));
    if (!video || String(video.user_id) !== uid) throw new Error("Only the creator can pin a comment.");
    const next = !flag(comment[0].pinned);
    await sql`update comments set pinned = false where video_id = ${String(comment[0].video_id)}`;
    if (next) await sql`update comments set pinned = true where id = ${data.id}`;
    return { pinned: next };
  });

export const deleteComment = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    const comment = await sql<Row>`select id, video_id, user_id from comments where id = ${data.id}`;
    if (!comment[0]) return { ok: true };
    const video = await videoOwner(sql, String(comment[0].video_id));
    const allowed = String(comment[0].user_id) === uid || (video && String(video.user_id) === uid) || isStaff(me?.role);
    if (!allowed) throw new Error("You cannot delete that comment.");
    const videoId = String(comment[0].video_id);
    await sql`delete from comment_likes where comment_id in (select id from comments where id = ${data.id} or parent_id = ${data.id})`;
    await sql`delete from comments where id = ${data.id} or parent_id = ${data.id}`;
    await sql`update videos set comment_count = (select count(*)::int from comments where video_id = ${videoId}) where id = ${videoId}`;
    return { ok: true };
  });

async function saveTags(sql: Sql, videoId: string, caption: string) {
  await sql`delete from video_tags where video_id = ${videoId}`;
  for (const tag of tagsOf(caption)) {
    await sql`insert into video_tags (video_id, tag) values (${videoId}, ${tag}) on conflict do nothing`;
  }
}

function assertClip(url: string) {
  if (url.startsWith("data:video/") && url.includes(";base64,") && url.length < 1_800_000) return url;
  throw new Error("That clip is too large. Trim it to under 20 seconds and try again.");
}

function assertPoster(url: string) {
  if (!url) return "";
  if (url.startsWith("data:image/") && url.length < 500_000) return url;
  throw new Error("Cover image is too large.");
}

export const createVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    return {
      caption: String(o.caption ?? ""),
      videoUrl: String(o.videoUrl ?? ""),
      posterUrl: String(o.posterUrl ?? ""),
      soundName: String(o.soundName ?? "Original audio"),
      durationMs: Math.max(0, Math.floor(Number(o.durationMs) || 0)),
      trimStartMs: Math.max(0, Math.floor(Number(o.trimStartMs) || 0)),
      trimEndMs: Math.max(0, Math.floor(Number(o.trimEndMs) || 0)),
      status: o.status === "draft" ? "draft" : "published",
    } as const;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    assertCanPost(me);
    const caption = data.caption.trim().slice(0, 500);
    const videoUrl = assertClip(data.videoUrl);
    const posterUrl = assertPoster(data.posterUrl);
    const id = crypto.randomUUID();
    await sql`insert into videos (
      id, user_id, caption, video_url, poster_url, sound_name, duration_ms, trim_start_ms, trim_end_ms, status
    ) values (
      ${id}, ${uid}, ${caption}, ${videoUrl}, ${posterUrl}, ${clipText(data.soundName || "Original audio", 40)},
      ${data.durationMs}, ${data.trimStartMs}, ${data.trimEndMs}, ${data.status}
    )`;
    await saveTags(sql, id, caption);
    if (data.status === "published") {
      await notifyMentions(sql, uid, caption, id);
      const followers = await sql<Row>`select follower_id from follows where following_id = ${uid} and status = 'active'`;
      for (const f of followers) {
        await notify(sql, String(f.follower_id), uid, "video", id, "posted a new clip");
      }
    }
    return { id };
  });

export const updateVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? ""),
      caption: String(o.caption ?? ""),
      status: o.status === "draft" ? "draft" : "published",
    } as const;
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const video = await videoOwner(sql, data.id);
    if (!video || String(video.user_id) !== uid) throw new Error("Clip not found.");
    if (String(video.status) === "removed") throw new Error("This clip was removed by moderation.");
    const caption = data.caption.trim().slice(0, 500);
    const wasDraft = String(video.status) === "draft";
    await sql`update videos set caption = ${caption}, status = ${data.status} where id = ${data.id} and user_id = ${uid}`;
    await saveTags(sql, data.id, caption);
    if (wasDraft && data.status === "published") {
      await notifyMentions(sql, uid, caption, data.id);
    }
    return { ok: true };
  });

export const deleteVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const video = await videoOwner(sql, data.id);
    if (!video || String(video.user_id) !== uid) throw new Error("Clip not found.");
    const id = data.id;
    await sql`delete from comment_likes where comment_id in (select id from comments where video_id = ${id})`;
    await sql`delete from comments where video_id = ${id}`;
    await sql`delete from likes where video_id = ${id}`;
    await sql`delete from saves where video_id = ${id}`;
    await sql`delete from views where video_id = ${id}`;
    await sql`delete from dismissals where video_id = ${id}`;
    await sql`delete from video_tags where video_id = ${id}`;
    await sql`delete from videos where id = ${id} and user_id = ${uid}`;
    return { ok: true };
  });

export const myLibrary = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    const drafts = await fetchVideos(sql, uid, `v.user_id = $1 and v.status = 'draft'`, [], "v.created_at desc", 30, 0);
    const published = await fetchVideos(sql, uid, `v.user_id = $1 and v.status = 'published'`, [], "v.created_at desc", 30, 0);
    const backdrops = await fetchVideos(sql, uid, `v.status = 'published' and v.user_id like 'seed:%'`, [], "v.created_at desc", 12, 0);
    return { drafts, published, backdrops };
  });

export const searchAll = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ q: String((input as { q?: unknown })?.q ?? "").slice(0, 60) }))
  .middleware([optionalAuth])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const viewer = uidOf(context);
    const q = data.q.trim().toLowerCase();
    if (!q) return { users: [] as PublicUser[], videos: [] as VideoCard[], tags: [] as { tag: string; count: number }[] };
    const pattern = `%${q.replace(/[%_\\]/g, "")}%`;
    const users = await sql.query<Row>(
      `select p.*,
         (select count(*)::int from follows f where f.following_id = p.user_id and f.status = 'active') + p.follower_boost as followers,
         (select status from follows mine where mine.follower_id = $2 and mine.following_id = p.user_id) as follow_status
       from profiles p
       where p.status <> 'banned' and p.user_id not like 'seed:%' and (p.username ilike $1 or lower(p.display_name) ilike $1)
       order by p.is_verified desc, p.username asc
       limit 20`,
      [pattern, viewer],
    );
    const videos = await fetchVideos(
      sql,
      viewer,
      `${VISIBLE} and (lower(v.caption) ilike $2 or lower(v.sound_name) ilike $2 or exists (select 1 from video_tags vt where vt.video_id = v.id and vt.tag ilike $2))`,
      [pattern],
      "v.like_count desc, v.created_at desc",
      18,
      0,
    );
    const tags = await sql.query<Row>(
      `select tag, count(*)::int as n from video_tags where tag ilike $1 group by tag order by n desc limit 16`,
      [pattern],
    );
    return {
      users: users.map((r) => {
        const s = String(r.follow_status ?? "");
        const follow: FollowStatus = viewer === String(r.user_id) ? "self" : s === "active" || s === "pending" ? s : "none";
        return toPublic(r, num(r.followers), follow);
      }),
      videos,
      tags: tags.map((t) => ({ tag: String(t.tag), count: num(t.n) })),
    };
  });

export const getHashtag = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({
    tag: String((input as { tag?: unknown })?.tag ?? "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24),
    cursor: Math.max(0, Math.floor(Number((input as { cursor?: unknown })?.cursor) || 0)),
  }))
  .middleware([optionalAuth])
  .handler(async ({ context, data }): Promise<FeedPage & { tag: string }> => {
    const sql = await db();
    const items = await fetchVideos(
      sql,
      uidOf(context),
      `${VISIBLE} and exists (select 1 from video_tags vt where vt.video_id = v.id and vt.tag = $2)`,
      [data.tag],
      "v.like_count desc, v.created_at desc",
      8,
      data.cursor,
    );
    return { tag: data.tag, items, nextCursor: items.length === 8 ? data.cursor + items.length : null };
  });

export const getExplore = createServerFn({ method: "POST" })
  .middleware([optionalAuth])
  .handler(async ({ context }) => {
    const sql = await db();
    const viewer = uidOf(context);
    const videos = await fetchVideos(sql, viewer, VISIBLE, [], "v.like_count desc, v.view_count desc", 8, 0);
    const tags = await sql<Row>`select tag, count(*)::int as n from video_tags group by tag order by n desc, tag asc limit 12`;
    const creators = await sql.query<Row>(
      `select p.*,
         (select count(*)::int from follows f where f.following_id = p.user_id and f.status = 'active') + p.follower_boost as followers,
         (select status from follows mine where mine.follower_id = $1 and mine.following_id = p.user_id) as follow_status
       from profiles p
       where p.status = 'active' and p.user_id not like 'seed:%'
       order by followers desc, p.created_at asc
       limit 8`,
      [viewer],
    );
    const lives = await sql<Row>`select l.*, p.username, p.display_name, p.avatar_url, p.is_verified,
        (select count(*)::int from live_viewers v where v.live_id = l.id and v.last_seen > now() - interval '20 seconds') as viewers
      from lives l join profiles p on p.user_id = l.host_id
      where l.status = 'live' and l.host_id not like 'seed:%'
      order by l.started_at desc`;
    return {
      videos,
      tags: tags.map((t) => ({ tag: String(t.tag), count: num(t.n) })),
      creators: creators.map((r) => {
        const s = String(r.follow_status ?? "");
        const follow: FollowStatus = viewer === String(r.user_id) ? "self" : s === "active" || s === "pending" ? s : "none";
        return toPublic(r, num(r.followers), follow);
      }),
      lives: lives.map(toLive),
    };
  });

export const getNotifications = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<NoteDTO[]> => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select n.*, a.username as actor_username, a.display_name as actor_name, a.avatar_url as actor_avatar
      from notifications n
      left join profiles a on a.user_id = n.actor_id
      where n.user_id = ${uid}
      order by n.created_at desc
      limit 60`;
    return rows.map((r) => ({
      id: String(r.id),
      type: String(r.type),
      body: String(r.body ?? ""),
      entityId: String(r.entity_id ?? ""),
      isRead: flag(r.is_read),
      timeLabel: timeLabel(r.created_at),
      actorUsername: r.actor_username ? String(r.actor_username) : null,
      actorName: r.actor_name ? String(r.actor_name) : null,
      actorAvatar: String(r.actor_avatar ?? ""),
    }));
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`update notifications set is_read = true where user_id = ${uid} and is_read = false`;
    return { ok: true };
  });

export const markInboxRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`update conversation_members set last_read_at = now() where user_id = ${uid}`;
    return { ok: true };
  });

export const getBadges = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    const notes = await sql<Row>`select count(*)::int as n from notifications where user_id = ${uid} and is_read = false`;
    const messages = await sql<Row>`select count(*)::int as n from messages m
      join conversation_members me on me.conversation_id = m.conversation_id and me.user_id = ${uid}
      where m.sender_id <> ${uid} and m.created_at > me.last_read_at`;
    return { notifications: num(notes[0]?.n), messages: num(messages[0]?.n) };
  });

export const listThreads = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ThreadPreview[]> => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql.query<Row>(
      `select c.id, other.username, other.display_name, other.avatar_url, other.is_verified,
              lm.body as last_body, lm.created_at as last_at,
              (select count(*)::int from messages m
                where m.conversation_id = c.id and m.sender_id <> $1 and m.created_at > me.last_read_at) as unread
       from conversations c
       join conversation_members me on me.conversation_id = c.id and me.user_id = $1
       join conversation_members them on them.conversation_id = c.id and them.user_id <> $1
       join profiles other on other.user_id = them.user_id
       left join lateral (
         select body, created_at from messages m where m.conversation_id = c.id order by created_at desc limit 1
       ) lm on true
       order by me.pinned desc, lm.created_at desc nulls last`,
      [uid],
    );
    return rows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarUrl: String(r.avatar_url ?? ""),
      isVerified: flag(r.is_verified),
      lastBody: String(r.last_body ?? "Say hello"),
      timeLabel: r.last_at ? timeLabel(r.last_at) : "",
      unread: num(r.unread),
    }));
  });

export const openThread = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ username: String((input as { username?: unknown })?.username ?? "").toLowerCase() }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const target = await sql<Row>`select * from profiles where username = ${data.username}`;
    if (!target[0]) throw new Error("That person is not on VYRO.");
    const other = String(target[0].user_id);
    if (other === uid) throw new Error("You cannot message yourself.");
    if (await blockedEither(sql, uid, other)) throw new Error("Messaging is blocked.");
    const found = await sql.query<Row>(
      `select c.id from conversations c
       join conversation_members a on a.conversation_id = c.id and a.user_id = $1
       join conversation_members b on b.conversation_id = c.id and b.user_id = $2
       limit 1`,
      [uid, other],
    );
    if (found[0]) return { id: String(found[0].id) };
    const id = crypto.randomUUID();
    await sql`insert into conversations (id) values (${id})`;
    await sql`insert into conversation_members (conversation_id, user_id) values (${id}, ${uid})`;
    await sql`insert into conversation_members (conversation_id, user_id) values (${id}, ${other})`;
    return { id };
  });

export const getThread = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const member = await sql`select muted, mute_calls, pinned, wallpaper from conversation_members where conversation_id = ${data.id} and user_id = ${uid}`;
    if (!member.length) return { other: null, following: 0, messages: [] as MessageDTO[], prefs: null, collections: [] as { id: string; title: string }[], bubble: "default" };
    await sql`update conversation_members set last_read_at = now() where conversation_id = ${data.id} and user_id = ${uid}`;
    const mine = await loadRow(sql, uid);
    const others = await sql.query<Row>(
      `select p.*,
         (select count(*)::int from follows f where f.following_id = p.user_id and f.status = 'active') + p.follower_boost as followers,
         (select count(*)::int from follows f where f.follower_id = p.user_id and f.status = 'active') as following
       from conversation_members m join profiles p on p.user_id = m.user_id
       where m.conversation_id = $1 and m.user_id <> $2
       limit 1`,
      [data.id, uid],
    );
    const messages = await sql.query<Row>(
      `select m.id, m.sender_id, m.body, m.kind, m.attachment, m.bubble, m.created_at, p.username
       from messages m join profiles p on p.user_id = m.sender_id
       where m.conversation_id = $1
       order by m.created_at asc
       limit 200`,
      [data.id],
    );
    const collections = await sql<Row>`select id, title from chat_collections where conversation_id = ${data.id} order by created_at desc limit 40`;
    const other = others[0] ? toPublic(others[0], num(others[0].followers), await followState(sql, uid, String(others[0].user_id))) : null;
    const prefs = member[0];
    return {
      other,
      following: num(others[0]?.following),
      prefs: {
        muted: flag(prefs?.muted),
        muteCalls: flag(prefs?.mute_calls),
        pinned: flag(prefs?.pinned),
        wallpaper: String(prefs?.wallpaper ?? ""),
      },
      bubble: String(mine?.chat_bubble ?? "default"),
      collections: collections.map((c) => ({ id: String(c.id), title: String(c.title) })),
      messages: messages.map((m) => ({
        id: String(m.id),
        senderId: String(m.sender_id),
        username: String(m.username),
        body: String(m.body),
        kind: String(m.kind ?? "text"),
        attachment: String(m.attachment ?? ""),
        bubble: String(m.bubble ?? "default"),
        mine: String(m.sender_id) === uid,
        timeLabel: timeLabel(m.created_at),
        createdAt: new Date(String(m.created_at)).toISOString(),
      })),
    };
  });

export const sendMessage = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; body?: unknown; kind?: unknown; attachment?: unknown };
    const kind = o.kind === "image" ? "image" : "text";
    return { id: String(o.id ?? ""), body: String(o.body ?? ""), kind, attachment: String(o.attachment ?? "") };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    assertCanPost(me);
    const body = data.body.trim().slice(0, 1000);
    const attachment = data.kind === "image" ? data.attachment : "";
    if (data.kind === "image") {
      if (!attachment.startsWith("data:image/") || attachment.length > 220_000) throw new Error("That photo is too large.");
    } else if (!body) throw new Error("Write a message first.");
    const member = await sql<Row>`select user_id from conversation_members where conversation_id = ${data.id}`;
    if (!member.some((m) => String(m.user_id) === uid)) throw new Error("Conversation not found.");
    const other = member.map((m) => String(m.user_id)).find((id) => id !== uid) ?? "";
    if (other && (await blockedEither(sql, uid, other))) throw new Error("Messaging is blocked.");
    const quiet = other
      ? await sql<Row>`select muted from conversation_members where conversation_id = ${data.id} and user_id = ${other}`
      : [];
    const id = crypto.randomUUID();
    const bubble = String(me?.chat_bubble ?? "default");
    await sql`insert into messages (id, conversation_id, sender_id, body, kind, attachment, bubble)
      values (${id}, ${data.id}, ${uid}, ${body || "Photo"}, ${data.kind}, ${attachment}, ${bubble})`;
    if (other && !flag(quiet[0]?.muted)) await notify(sql, other, uid, "message", data.id, "sent you a message");
    return { id };
  });

export const setChatPrefs = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    const wall = ["", "dusk", "ink", "mint"].includes(String(o.wallpaper ?? "")) ? String(o.wallpaper ?? "") : null;
    return {
      id: String(o.id ?? ""),
      muted: typeof o.muted === "boolean" ? o.muted : null,
      muteCalls: typeof o.muteCalls === "boolean" ? o.muteCalls : null,
      pinned: typeof o.pinned === "boolean" ? o.pinned : null,
      wallpaper: o.wallpaper === undefined ? null : wall ?? "",
    };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select muted, mute_calls, pinned, wallpaper from conversation_members where conversation_id = ${data.id} and user_id = ${uid}`;
    if (!rows[0]) throw new Error("Conversation not found.");
    await sql`update conversation_members set
      muted = ${data.muted === null ? flag(rows[0].muted) : data.muted},
      mute_calls = ${data.muteCalls === null ? flag(rows[0].mute_calls) : data.muteCalls},
      pinned = ${data.pinned === null ? flag(rows[0].pinned) : data.pinned},
      wallpaper = ${data.wallpaper === null ? String(rows[0].wallpaper ?? "") : data.wallpaper}
      where conversation_id = ${data.id} and user_id = ${uid}`;
    return { ok: true };
  });

export const setChatBubble = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const bubble = String((input as { bubble?: unknown })?.bubble ?? "default");
    if (!["default", "sky", "rose", "mint", "ink"].includes(bubble)) throw new Error("Unknown bubble.");
    return { bubble };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`update profiles set chat_bubble = ${data.bubble} where user_id = ${uid}`;
    return { ok: true };
  });

export const createCollection = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({
    id: String((input as { id?: unknown })?.id ?? ""),
    title: String((input as { title?: unknown })?.title ?? "").trim().slice(0, 40),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    if (!data.title) throw new Error("Name the collection.");
    const member = await sql`select 1 as x from conversation_members where conversation_id = ${data.id} and user_id = ${uid}`;
    if (!member.length) throw new Error("Conversation not found.");
    const id = crypto.randomUUID();
    await sql`insert into chat_collections (id, conversation_id, title, created_by) values (${id}, ${data.id}, ${data.title}, ${uid})`;
    return { id };
  });

export const startCall = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const member = await sql<Row>`select user_id, mute_calls from conversation_members where conversation_id = ${data.id}`;
    if (!member.some((m) => String(m.user_id) === uid)) throw new Error("Conversation not found.");
    const other = member.find((m) => String(m.user_id) !== uid);
    if (!other) throw new Error("Nobody to call.");
    if (flag(other.mute_calls)) throw new Error("This person muted calls.");
    await sql`update calls set status = 'ended' where conversation_id = ${data.id} and status in ('ringing', 'active')`;
    const id = crypto.randomUUID();
    await sql`insert into calls (id, conversation_id, caller_id, callee_id) values (${id}, ${data.id}, ${uid}, ${String(other.user_id)})`;
    return { id };
  });

export const callInbox = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`update calls set status = 'ended' where status = 'ringing' and created_at < now() - interval '45 seconds'`;
    const rows = await sql<Row>`select c.*, p.username, p.display_name, p.avatar_url
      from calls c
      join profiles p on p.user_id = case when c.caller_id = ${uid} then c.callee_id else c.caller_id end
      where (c.caller_id = ${uid} or c.callee_id = ${uid}) and c.status in ('ringing', 'active')
      order by c.created_at desc limit 1`;
    const row = rows[0];
    if (!row) return { call: null };
    return {
      call: {
        id: String(row.id),
        conversationId: String(row.conversation_id),
        status: String(row.status),
        caller: String(row.caller_id) === uid,
        name: String(row.display_name),
        username: String(row.username),
        avatarUrl: String(row.avatar_url ?? ""),
      },
    };
  });

export const answerCall = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select callee_id, status from calls where id = ${data.id}`;
    if (!rows[0] || String(rows[0].callee_id) !== uid) throw new Error("This call is not for you.");
    if (String(rows[0].status) !== "ringing") throw new Error("This call already ended.");
    await sql`update calls set status = 'active' where id = ${data.id}`;
    return { ok: true };
  });

export const endCall = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await sql`update calls set status = 'ended' where id = ${data.id} and (caller_id = ${uid} or callee_id = ${uid})`;
    return { ok: true };
  });

export const pushCallSignal = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; kind?: unknown; body?: unknown };
    const kind = String(o.kind ?? "");
    if (!["offer", "answer", "ice"].includes(kind)) throw new Error("Unknown signal.");
    return { id: String(o.id ?? ""), kind, body: String(o.body ?? "").slice(0, 8000) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select caller_id, callee_id from calls where id = ${data.id} and status in ('ringing', 'active')`;
    if (!rows[0] || (String(rows[0].caller_id) !== uid && String(rows[0].callee_id) !== uid)) throw new Error("Call not found.");
    await sql`insert into call_signals (id, call_id, sender_id, kind, body) values (${crypto.randomUUID()}, ${data.id}, ${uid}, ${data.kind}, ${data.body})`;
    return { ok: true };
  });

export const pullCallSignals = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? ""), after: String((input as { after?: unknown })?.after ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select id, sender_id, kind, body, created_at from call_signals
      where call_id = ${data.id} and sender_id <> ${uid} and created_at > ${data.after || "1970-01-01"}
      order by created_at asc limit 40`;
    return rows.map((r) => ({
      id: String(r.id),
      senderId: String(r.sender_id),
      kind: String(r.kind),
      body: String(r.body),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  });

export const reportContent = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { targetType?: unknown; targetId?: unknown; reason?: unknown };
    const targetType = String(o.targetType ?? "");
    if (!["user", "video", "comment", "live"].includes(targetType)) throw new Error("Unknown report.");
    return { targetType, targetId: String(o.targetId ?? "").slice(0, 80), reason: String(o.reason ?? "").trim().slice(0, 280) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    if (data.reason.length < 3) throw new Error("Add a short reason.");
    await sql`insert into reports (id, reporter_id, target_type, target_id, reason)
      values (${crypto.randomUUID()}, ${uid}, ${data.targetType}, ${data.targetId}, ${data.reason})`;
    return { ok: true };
  });

export const blockUser = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ userId: String((input as { userId?: unknown })?.userId ?? ""), unblock: Boolean((input as { unblock?: unknown })?.unblock) }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    if (data.userId === uid) throw new Error("You cannot block yourself.");
    if (data.unblock) {
      await sql`delete from blocks where blocker_id = ${uid} and blocked_id = ${data.userId}`;
      return { blocked: false };
    }
    await sql`insert into blocks (blocker_id, blocked_id) values (${uid}, ${data.userId}) on conflict do nothing`;
    await sql`delete from follows where (follower_id = ${uid} and following_id = ${data.userId}) or (follower_id = ${data.userId} and following_id = ${uid})`;
    return { blocked: true };
  });

export const listBlocks = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PublicUser[]> => {
    const sql = await db();
    const uid = mustUid(context);
    const rows = await sql<Row>`select p.*,
        (select count(*)::int from follows f where f.following_id = p.user_id and f.status = 'active') + p.follower_boost as followers
      from blocks b join profiles p on p.user_id = b.blocked_id
      where b.blocker_id = ${uid}
      order by b.created_at desc`;
    return rows.map((r) => toPublic(r, num(r.followers), "none"));
  });

async function liveById(sql: Sql, id: string): Promise<Row | null> {
  const rows = await sql<Row>`select l.*, p.username, p.display_name, p.avatar_url, p.is_verified,
      (select count(*)::int from live_viewers v where v.live_id = l.id and v.last_seen > now() - interval '20 seconds') as viewers
    from lives l join profiles p on p.user_id = l.host_id
    where l.id = ${id}`;
  return rows[0] ?? null;
}

export const listLives = createServerFn({ method: "POST" }).handler(async () => {
  const sql = await db();
  const rows = await sql<Row>`select l.*, p.username, p.display_name, p.avatar_url, p.is_verified,
      (select count(*)::int from live_viewers v where v.live_id = l.id and v.last_seen > now() - interval '20 seconds') as viewers
    from lives l join profiles p on p.user_id = l.host_id
    where l.status = 'live'
    order by l.started_at desc`;
  return rows.map(toLive);
});

export const startLive = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { title?: unknown; videoId?: unknown };
    return { title: clipText(String(o.title ?? ""), 60), videoId: String(o.videoId ?? "") };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    if (data.title.length < 2) throw new Error("Name the room.");
    let videoUrl = "";
    let posterUrl = "";
    if (data.videoId) {
      const video = await videoOwner(sql, data.videoId);
      if (!video || String(video.status) !== "published") throw new Error("Pick a published clip as the backdrop.");
      const owner = String(video.user_id);
      if (owner !== uid && !owner.startsWith("seed:")) throw new Error("Use your own clip or a VYRO backdrop.");
      videoUrl = String(video.video_url);
      posterUrl = String(video.poster_url);
    }
    const id = crypto.randomUUID();
    await sql`insert into lives (id, host_id, title, video_url, poster_url, status)
      values (${id}, ${uid}, ${data.title}, ${videoUrl}, ${posterUrl}, 'live')`;
    const followers = await sql<Row>`select follower_id from follows where following_id = ${uid} and status = 'active'`;
    for (const f of followers) await notify(sql, String(f.follower_id), uid, "live", id, `is live: ${data.title}`);
    return { id };
  });

export const getLiveRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([optionalAuth])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = uidOf(context);
    const live = await liveById(sql, data.id);
    if (!live) return { live: null, messages: [] as LiveMessage[], youAreHost: false, kicked: false, points: 0 };
    const kickedRows = uid
      ? await sql`select 1 as x from live_bans where live_id = ${data.id} and user_id = ${uid}`
      : [];
    const msgs = await sql<Row>`select c.id, c.user_id, c.body, c.created_at, p.username, p.display_name, p.avatar_url
      from live_chats c join profiles p on p.user_id = c.user_id
      where c.live_id = ${data.id}
      order by c.created_at asc
      limit 120`;
    let points = 0;
    if (uid) {
      const me = await loadRow(sql, uid);
      points = num(me?.points);
    }
    return {
      live: toLive(live),
      messages: msgs.map((m) => ({
        id: String(m.id),
        userId: String(m.user_id),
        username: String(m.username),
        displayName: String(m.display_name),
        avatarUrl: String(m.avatar_url ?? ""),
        body: String(m.body),
        timeLabel: timeLabel(m.created_at),
      })),
      youAreHost: uid !== "" && uid === String(live.host_id),
      kicked: kickedRows.length > 0,
      points,
    };
  });

export const heartbeatLive = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({ id: String((input as { id?: unknown })?.id ?? "") }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const banned = await sql`select 1 as x from live_bans where live_id = ${data.id} and user_id = ${uid}`;
    if (banned.length) return { kicked: true, viewers: 0 };
    const live = await liveById(sql, data.id);
    if (!live || String(live.status) !== "live") return { kicked: false, viewers: num(live?.viewers) };
    await sql`insert into live_viewers (live_id, user_id, last_seen) values (${data.id}, ${uid}, now())
      on conflict (live_id, user_id) do update set last_seen = now()`;
    const counts = await sql<Row>`select count(*)::int as n from live_viewers where live_id = ${data.id} and last_seen > now() - interval '20 seconds'`;
    const viewers = num(counts[0]?.n);
    await sql`update lives set viewer_peak = greatest(viewer_peak, ${viewers}) where id = ${data.id}`;
    return { kicked: false, viewers };
  });

export const sendLiveChat = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; body?: unknown };
    return { id: String(o.id ?? ""), body: String(o.body ?? "").trim().slice(0, 200) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    if (!data.body) throw new Error("Write a message first.");
    const live = await liveById(sql, data.id);
    if (!live || String(live.status) !== "live") throw new Error("This room has ended.");
    const banned = await sql`select 1 as x from live_bans where live_id = ${data.id} and user_id = ${uid}`;
    if (banned.length) throw new Error("You were removed from this room.");
    await sql`insert into live_chats (id, live_id, user_id, body) values (${crypto.randomUUID()}, ${data.id}, ${uid}, ${data.body})`;
    return { ok: true };
  });

const GIFT_POINTS: Record<GiftKind, number> = { spark: 10, flare: 50, comet: 200, crown: 500 };

export const sendGift = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; gift?: unknown };
    const gift = String(o.gift ?? "") as GiftKind;
    if (!["spark", "flare", "comet", "crown"].includes(gift)) throw new Error("Unknown gift.");
    return { id: String(o.id ?? ""), gift };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    assertCanPost(await loadRow(sql, uid));
    const live = await liveById(sql, data.id);
    if (!live || String(live.status) !== "live") throw new Error("This room has ended.");
    const host = String(live.host_id);
    if (host === uid) throw new Error("Hosts cannot gift themselves.");
    const cost = GIFT_POINTS[data.gift];
    const paid = await sql<Row>`update profiles set points = points - ${cost}
      where user_id = ${uid} and points >= ${cost} returning points`;
    if (!paid.length) throw new Error("Not enough points.");
    await sql`update profiles set points = points + ${cost} where user_id = ${host}`;
    await sql`insert into gifts (id, live_id, from_id, to_id, gift, points)
      values (${crypto.randomUUID()}, ${data.id}, ${uid}, ${host}, ${data.gift}, ${cost})`;
    const label = data.gift[0].toUpperCase() + data.gift.slice(1);
    await sql`insert into live_chats (id, live_id, user_id, body)
      values (${crypto.randomUUID()}, ${data.id}, ${uid}, ${`Sent a ${label} · ${cost} pts`})`;
    await notify(sql, host, uid, "gift", data.id, `sent a ${label}`);
    return { points: num(paid[0]?.points) };
  });

export const moderateLive = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { liveId?: unknown; action?: unknown; targetId?: unknown };
    const action = String(o.action ?? "");
    if (!["end", "delete", "kick"].includes(action)) throw new Error("Unknown action.");
    return { liveId: String(o.liveId ?? ""), action, targetId: String(o.targetId ?? "") };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const me = await loadRow(sql, uid);
    const live = await liveById(sql, data.liveId);
    if (!live) throw new Error("Room not found.");
    const host = String(live.host_id) === uid || isStaff(me?.role);
    if (!host) throw new Error("Only the host can moderate this room.");
    if (data.action === "end") {
      await sql`update lives set status = 'ended', ended_at = now() where id = ${data.liveId}`;
      await sql`delete from live_signals where live_id = ${data.liveId}`;
    } else if (data.action === "delete") {
      await sql`delete from live_chats where id = ${data.targetId} and live_id = ${data.liveId}`;
    } else if (data.action === "kick") {
      if (data.targetId === String(live.host_id)) throw new Error("You cannot remove the host.");
      await sql`insert into live_bans (live_id, user_id) values (${data.liveId}, ${data.targetId}) on conflict do nothing`;
      await sql`delete from live_viewers where live_id = ${data.liveId} and user_id = ${data.targetId}`;
    }
    return { ok: true };
  });

export const pushLiveSignal = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; kind?: unknown; body?: unknown };
    const kind = String(o.kind ?? "");
    if (!["hello", "offer", "answer", "ice"].includes(kind)) throw new Error("Unknown signal.");
    return { id: String(o.id ?? ""), kind, body: String(o.body ?? "").slice(0, 20000) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    const live = await liveById(sql, data.id);
    if (!live || String(live.status) !== "live") throw new Error("This room has ended.");
    if (!data.body) throw new Error("Empty signal.");
    await sql`insert into live_signals (id, live_id, sender_id, kind, body)
      values (${crypto.randomUUID()}, ${data.id}, ${uid}, ${data.kind}, ${data.body})`;
    return { ok: true };
  });

export const pullLiveSignals = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; after?: unknown };
    return { id: String(o.id ?? ""), after: String(o.after ?? "") };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    mustUid(context);
    const after = data.after || "1970-01-01T00:00:00.000Z";
    const rows = await sql<Row>`select id, sender_id, kind, body, created_at from live_signals
      where live_id = ${data.id} and created_at > ${after}
      order by created_at asc
      limit 80`;
    return rows.map((row) => ({
      id: String(row.id),
      senderId: String(row.sender_id),
      kind: String(row.kind),
      body: String(row.body),
      createdAt: iso(row.created_at),
    }));
  });

function dayKey(v: unknown): string {
  return iso(v).slice(0, 10);
}

export const adminOverview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await db();
    const uid = mustUid(context);
    await auditGate(sql, uid);
    const statsRow = await sql<Row>`select
      (select count(*)::int from profiles) as profiles,
      (select count(*)::int from profiles where user_id not like 'seed:%') as people,
      (select count(*)::int from videos where status = 'published') as clips,
      (select count(*)::int from comments) as comments,
      (select count(*)::int from reports where status = 'open') as reports,
      (select count(*)::int from lives where status = 'live') as lives,
      (select coalesce(sum(points), 0)::int from profiles) as points`;
    const videoDates = await sql<Row>`select created_at from videos where status = 'published'`;
    const signupDates = await sql<Row>`select created_at from profiles where user_id not like 'seed:%'`;
    const days: { day: string; clips: number; signups: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      days.push({ day: d.toISOString().slice(5, 10), clips: 0, signups: 0 });
    }
    const index = new Map(days.map((d, i) => [new Date().toISOString().slice(0, 8) + d.day, i]));
    const bump = (list: Row[], key: "clips" | "signups") => {
      for (const row of list) {
        const full = dayKey(row.created_at);
        const label = full.slice(5, 10);
        const slot = days.find((d) => d.day === label);
        if (slot && index.has(full.slice(0, 8) + label)) slot[key] += 1;
      }
    };
    bump(videoDates, "clips");
    bump(signupDates, "signups");
    const users = await sql<Row>`select user_id, username, display_name, role, status, status_note, is_verified, created_at
      from profiles order by created_at desc limit 80`;
    const clips = await sql<Row>`select v.id, v.caption, v.status,
      v.like_count + v.like_boost as like_count,
      v.comment_count + v.comment_boost as comment_count,
      v.view_count + v.view_boost as view_count,
      v.created_at, p.username
      from videos v join profiles p on p.user_id = v.user_id
      order by v.created_at desc limit 80`;
    const reports = await sql<Row>`select r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, p.username as reporter
      from reports r join profiles p on p.user_id = r.reporter_id
      order by case when r.status = 'open' then 0 else 1 end, r.created_at desc limit 80`;
    const logs = await sql<Row>`select a.id, a.action, a.target, a.detail, a.created_at, p.username
      from audit_logs a left join profiles p on p.user_id = a.actor_id
      order by a.created_at desc limit 80`;
    return {
      stats: {
        profiles: num(statsRow[0]?.profiles),
        people: num(statsRow[0]?.people),
        clips: num(statsRow[0]?.clips),
        comments: num(statsRow[0]?.comments),
        reports: num(statsRow[0]?.reports),
        lives: num(statsRow[0]?.lives),
        points: num(statsRow[0]?.points),
      },
      days,
      users: users.map((u) => ({
        userId: String(u.user_id),
        username: String(u.username),
        displayName: String(u.display_name),
        role: String(u.role),
        status: String(u.status),
        statusNote: String(u.status_note ?? ""),
        isVerified: flag(u.is_verified),
        timeLabel: timeLabel(u.created_at),
      })),
      clips: clips.map((c) => ({
        id: String(c.id),
        caption: String(c.caption ?? ""),
        status: String(c.status),
        likes: num(c.like_count),
        comments: num(c.comment_count),
        views: num(c.view_count),
        username: String(c.username),
        timeLabel: timeLabel(c.created_at),
      })),
      reports: reports.map((r) => ({
        id: String(r.id),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        reason: String(r.reason),
        status: String(r.status),
        reporter: String(r.reporter),
        timeLabel: timeLabel(r.created_at),
      })),
      logs: logs.map((l) => ({
        id: String(l.id),
        action: String(l.action),
        target: String(l.target ?? ""),
        detail: String(l.detail ?? ""),
        username: l.username ? String(l.username) : "system",
        timeLabel: timeLabel(l.created_at),
      })),
      youAreOwner: String((await loadRow(sql, uid))?.role) === "owner",
    };
  });

function isStaff(role: unknown) {
  const value = String(role ?? "");
  return value === "owner" || value === "admin" || value === "moderator";
}

async function auditGate(sql: Sql, uid: string) {
  const me = await loadRow(sql, uid);
  if (!me || !isStaff(me.role)) throw new Error("Moderation is limited to staff.");
  if (String(me.status) === "banned") throw new Error("This account is banned.");
  return me;
}

async function ownerGate(sql: Sql, uid: string) {
  const me = await auditGate(sql, uid);
  if (String(me.role) !== "owner") throw new Error("Only the owner can do that.");
  return me;
}

export const adminBoost = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    const n = (value: unknown) => {
      const amount = Math.trunc(Number(value) || 0);
      if (amount < -1_000_000 || amount > 1_000_000) throw new Error("Keep a change between -1000000 and 1000000.");
      return amount;
    };
    return {
      userId: String(o.userId ?? ""),
      videoId: String(o.videoId ?? ""),
      followers: n(o.followers),
      likes: n(o.likes),
      comments: n(o.comments),
      views: n(o.views),
    };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await ownerGate(sql, uid);
    if (data.userId && data.followers) {
      const target = await loadRow(sql, data.userId);
      if (!target) throw new Error("Person not found.");
      await sql`update profiles set follower_boost = greatest(0, follower_boost + ${data.followers}) where user_id = ${data.userId}`;
      await audit(sql, uid, "boost.followers", data.userId, String(data.followers));
    }
    if (data.videoId && (data.likes || data.comments || data.views)) {
      const clip = await sql`select id from videos where id = ${data.videoId}`;
      if (!clip.length) throw new Error("Clip not found.");
      await sql`update videos set
        like_boost = greatest(0, like_boost + ${data.likes}),
        comment_boost = greatest(0, comment_boost + ${data.comments}),
        view_boost = greatest(0, view_boost + ${data.views})
        where id = ${data.videoId}`;
      await audit(sql, uid, "boost.clip", data.videoId, `${data.likes}/${data.comments}/${data.views}`);
    }
    return { ok: true };
  });

export const adminSetUser = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as Record<string, unknown>;
    const action = String(o.action ?? "");
    if (!["warn", "suspend", "ban", "restore"].includes(action)) {
      throw new Error("Unknown action.");
    }
    return { userId: String(o.userId ?? ""), action, note: String(o.note ?? "").slice(0, 180) };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await auditGate(sql, uid);
    if (data.userId === uid && ["ban", "suspend"].includes(data.action)) {
      throw new Error("You cannot suspend your own account.");
    }
    const target = await loadRow(sql, data.userId);
    if (!target) throw new Error("Person not found.");
    if (String(target.role) === "owner" && data.action !== "warn") {
      throw new Error("The owner account cannot be suspended from here.");
    }
    const status = data.action === "restore" ? "active" : data.action === "warn" ? "warned" : data.action === "suspend" ? "suspended" : "banned";
    await sql`update profiles set status = ${status}, status_note = ${data.note} where user_id = ${data.userId}`;
    await notify(sql, data.userId, uid, "moderation", "", data.note || `Account ${status}`);
    await audit(sql, uid, `user.${data.action}`, data.userId, data.note);
    return { ok: true };
  });

export const adminSetRole = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const role = String((input as { role?: unknown })?.role ?? "");
    if (!["user", "moderator", "admin"].includes(role)) throw new Error("Unknown rank.");
    return { userId: String((input as { userId?: unknown })?.userId ?? ""), role };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await ownerGate(sql, uid);
    const target = await loadRow(sql, data.userId);
    if (!target) throw new Error("Person not found.");
    if (String(target.role) === "owner" || data.userId === uid) throw new Error("The owner rank stays on this account.");
    await sql`update profiles set role = ${data.role} where user_id = ${data.userId}`;
    await audit(sql, uid, "user.role", data.userId, data.role);
    return { ok: true };
  });

export const adminSetBadge = createServerFn({ method: "POST" })
  .validator((input: unknown) => ({
    userId: String((input as { userId?: unknown })?.userId ?? ""),
    verified: Boolean((input as { verified?: unknown })?.verified),
  }))
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await ownerGate(sql, uid);
    const target = await loadRow(sql, data.userId);
    if (!target) throw new Error("Person not found.");
    await sql`update profiles set is_verified = ${data.verified} where user_id = ${data.userId}`;
    await audit(sql, uid, data.verified ? "badge.verified" : "badge.removed", data.userId, "");
    return { ok: true };
  });

export const adminSetVideo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; status?: unknown };
    const status = o.status === "published" ? "published" : "removed";
    return { id: String(o.id ?? ""), status };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await auditGate(sql, uid);
    await sql`update videos set status = ${data.status} where id = ${data.id}`;
    await audit(sql, uid, `video.${data.status}`, data.id, "");
    return { ok: true };
  });

export const adminSetReport = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const o = (input ?? {}) as { id?: unknown; status?: unknown };
    const status = o.status === "dismissed" ? "dismissed" : "resolved";
    return { id: String(o.id ?? ""), status };
  })
  .middleware([authMiddleware])
  .handler(async ({ context, data }) => {
    const sql = await db();
    const uid = mustUid(context);
    await auditGate(sql, uid);
    await sql`update reports set status = ${data.status} where id = ${data.id}`;
    await audit(sql, uid, `report.${data.status}`, data.id, "");
    return { ok: true };
  });
