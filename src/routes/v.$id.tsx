import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Bookmark, ChevronLeft, Forward, Heart, MessageCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { Caption, compact, fail } from "@/components/vyro/caption";
import { Comments } from "@/components/vyro/comments";
import { Sheet } from "@/components/vyro/sheet";
import { useVyro } from "@/components/vyro/provider";
import { bumpShare, getVideo, recordView, toggleLike, toggleRepost, toggleSave } from "@/lib/vyro/api";
import type { VideoCard } from "@/lib/vyro/types";

export const Route = createFileRoute("/v/$id")({
  loader: ({ params }) => getVideo({ data: { id: params.id } }),
  component: Watch,
});

function Rail({ icon, count, label, onClick }: { icon: ReactNode; count: string; label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid place-items-center text-xs font-semibold text-white drop-shadow">
      <span className="grid h-11 w-11 place-items-center">{icon}</span>
      {count}
    </button>
  );
}

function Watch() {
  const initial = Route.useLoaderData();
  const { me } = useVyro();
  const navigate = useNavigate();
  const [video, setVideo] = useState<VideoCard | null>(initial);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setVideo(initial);
  }, [initial]);

  useEffect(() => {
    if (me && video) recordView({ data: { id: video.id } }).catch(() => undefined);
  }, [me, video]);

  if (!video) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-bold">Clip unavailable</h1>
        <p className="mt-2 text-muted">It may be private, removed, or the link is wrong.</p>
        <Link to="/" className="mt-4 inline-flex text-accent">Back to the feed</Link>
      </Shell>
    );
  }

  return (
    <Shell bleed>
      <div className="relative h-full bg-black text-white">
        <video
          src={video.videoUrl}
          poster={video.posterUrl || undefined}
          muted={false}
          playsInline
          autoPlay
          loop={video.trimEndMs === 0}
          preload="auto"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          onTimeUpdate={
            video.trimEndMs > 0
              ? (event) => {
                  const el = event.currentTarget;
                  if (el.currentTime >= video.trimEndMs / 1000 - 0.05) el.currentTime = video.trimStartMs / 1000;
                }
              : undefined
          }
        />
        <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-2 pt-2">
          <button type="button" aria-label="Back" onClick={() => window.history.back()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/40">
            <ChevronLeft />
          </button>
          <Link to="/search" className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-white/30 bg-black/30 px-3 text-sm text-white/80">
            <Search className="h-4 w-4 shrink-0" />
            <span className="truncate">Find related content</span>
            <span className="ml-auto shrink-0 font-semibold text-white">Search</span>
          </Link>
        </div>
        <div className="absolute bottom-4 right-2 z-20 flex w-14 flex-col items-center gap-3 text-white">
          <Link to="/u/$username" params={{ username: video.username }} aria-label={video.username} className="mb-1 block rounded-full bg-white p-[2px]">
            <Avatar name={video.displayName} url={video.avatarUrl} />
          </Link>
          <Rail icon={<Heart className={`h-8 w-8 ${video.liked ? "fill-pop text-pop" : "fill-white text-white"}`} />} count={compact(video.likeCount)} label="Like" onClick={() => act("like")} />
          <Rail icon={<MessageCircle className="h-8 w-8 fill-white text-white" />} count={video.commentCount ? compact(video.commentCount) : "Add"} label="Comments" onClick={() => setOpen(true)} />
          <Rail icon={<Bookmark className={`h-8 w-8 ${video.saved ? "fill-accent text-accent" : "fill-white text-white"}`} />} count={compact(video.saveCount)} label="Save" onClick={() => act("save")} />
          <Rail icon={<Forward className="h-8 w-8 fill-white text-white" />} count={compact(video.shareCount)} label="Share" onClick={() => void share()} />
          <span className="disc-spin mt-1 grid h-11 w-11 place-items-center overflow-hidden rounded-full border-[3px] border-black/50 bg-neutral-800">
            {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-[10px]">♪</span>}
          </span>
        </div>
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 to-transparent px-3 pb-4 pr-16 pt-16">
          <Link to="/u/$username" params={{ username: video.username }} className="flex items-center gap-1 text-[15px] font-semibold">
            @{video.username}
            {video.isVerified ? <BadgeCheck className="h-4 w-4 fill-sky-500 text-white" /> : null}
            <span className="font-normal text-white/70">· {video.timeLabel}</span>
          </Link>
          {video.caption ? <Caption text={video.caption} className="mt-2 line-clamp-3 text-sm font-semibold" /> : null}
        </div>
        <div className="hidden h-full w-96 lg:absolute lg:inset-y-4 lg:right-4 lg:block lg:overflow-hidden lg:rounded-xl lg:border lg:border-line lg:bg-surface">
          <Comments videoId={video.id} canPin={me?.userId === video.userId} />
        </div>
      </div>
      <Sheet open={open} title="Comments" onClose={() => setOpen(false)}>
        <Comments videoId={video.id} canPin={me?.userId === video.userId} />
      </Sheet>
    </Shell>
  );

  function act(kind: "like" | "save" | "repost") {
    if (!video) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    if (kind === "like") {
      const next = { ...video, liked: !video.liked, likeCount: video.likeCount + (video.liked ? -1 : 1) };
      setVideo(next);
      toggleLike({ data: { id: video.id } })
        .then((res) => setVideo((cur) => (cur ? { ...cur, liked: res.liked, likeCount: res.likeCount } : cur)))
        .catch((error) => {
          setVideo(video);
          toast.error(fail(error));
        });
      return;
    }
    if (kind === "save") {
      const next = { ...video, saved: !video.saved, saveCount: video.saveCount + (video.saved ? -1 : 1) };
      setVideo(next);
      toggleSave({ data: { id: video.id } })
        .then((res) => setVideo((cur) => (cur ? { ...cur, saved: res.saved, saveCount: res.saveCount } : cur)))
        .catch((error) => {
          setVideo(video);
          toast.error(fail(error));
        });
      return;
    }
    toggleRepost({ data: { id: video.id, quote: "" } })
      .then((res) => setVideo((cur) => (cur ? { ...cur, reposted: res.reposted, repostCount: res.repostCount } : cur)))
      .catch((error) => toast.error(fail(error)));
  }

  async function share() {
    if (!video) return;
    const url = new URL(`/v/${video.id}`, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: "VYRO", url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch {
      await navigator.clipboard.writeText(url).catch(() => undefined);
    }
    if (me) bumpShare({ data: { id: video.id } }).catch(() => undefined);
  }
}
