import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Radio } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { compact, fail, followersLabel } from "@/components/vyro/caption";
import { getExplore, toggleFollow } from "@/lib/vyro/api";
import type { LiveCard, PublicUser, VideoCard } from "@/lib/vyro/types";
import { useVyro } from "@/components/vyro/provider";

export const Route = createFileRoute("/explore")({ component: Explore });

function Explore() {
  const navigate = useNavigate();
  const { me } = useVyro();
  const [videos, setVideos] = useState<VideoCard[]>([]);
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [creators, setCreators] = useState<PublicUser[]>([]);
  const [lives, setLives] = useState<LiveCard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getExplore()
      .then((data) => {
        setVideos(data.videos);
        setTags(data.tags);
        setCreators(data.creators);
        setLives(data.lives);
      })
      .catch((error) => toast.error(fail(error)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold">Discover</h1>
      <p className="mt-1 text-muted">Trending clips, rooms, and people worth a follow.</p>
      {loading ? <p className="mt-6 text-sm text-muted">Loading the line…</p> : null}
      {lives.length ? (
        <section className="mt-6">
          <h2 className="font-display text-xl font-semibold">Live now</h2>
          <div className="mt-3 flex gap-3 overflow-x-auto">
            {lives.map((live) => (
              <Link key={live.id} to="/live/$id" params={{ id: live.id }} className="w-40 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                <div className="relative ratio-clip bg-elevated">
                  {live.posterUrl ? <img src={live.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-fg">
                    <Radio className="h-3 w-3" /> LIVE
                  </span>
                </div>
                <p className="truncate px-2 py-2 text-sm font-semibold">{live.title}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Tags</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Link key={tag.tag} to="/tag/$tag" params={{ tag: tag.tag }} className="rounded-full border border-line bg-surface px-3 py-2 text-sm">
              #{tag.tag} <span className="text-muted">{tag.count}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Trending</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {videos.map((video) => (
            <Link key={video.id} to="/v/$id" params={{ id: video.id }} className="ratio-clip relative overflow-hidden rounded-lg bg-elevated">
              {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
              <span className="absolute inset-x-0 bottom-0 bg-bg/70 px-2 py-2 text-xs">{compact(video.likeCount)} likes</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Creators</h2>
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {creators.map((creator) => (
            <li key={creator.userId} className="flex items-center gap-3 p-3">
              <Link to="/u/$username" params={{ username: creator.username }} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={creator.displayName} url={creator.avatarUrl} />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 font-semibold">
                    {creator.displayName}
                    {creator.isVerified ? <BadgeCheck className="h-4 w-4 fill-sky-500 text-white" /> : null}
                  </span>
                  <span className="block truncate text-sm text-muted">@{creator.username} · {followersLabel(creator.followers)}</span>
                </span>
              </Link>
              {creator.followStatus === "self" ? null : (
                <button
                  type="button"
                  className="h-10 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink"
                  onClick={() => {
                    if (!me) {
                      void navigate({ to: "/login" });
                      return;
                    }
                    toggleFollow({ data: { userId: creator.userId } })
                      .then((res) => setCreators((prev) => prev.map((item) => (item.userId === creator.userId ? { ...item, followStatus: res.status } : item))))
                      .catch((error) => toast.error(fail(error)));
                  }}
                >
                  {creator.followStatus === "active" ? "Following" : creator.followStatus === "pending" ? "Requested" : "Follow"}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
