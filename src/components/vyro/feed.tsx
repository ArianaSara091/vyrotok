import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, Bookmark, Check, Copy, Download, Flag, Forward, Heart, Link2, MessageCircle, Music2, Plus, Repeat2, Search } from "lucide-react";
import { toast } from "sonner";
import {
  blockUser,
  bumpShare,
  deleteVideo,
  dismissVideo,
  getExplore,
  getFeed,
  openThread,
  recordView,
  reportContent,
  sendMessage,
  toggleFollow,
  toggleLike,
  toggleRepost,
  toggleSave,
} from "@/lib/vyro/api";
import type { FeedPage, PublicUser, VideoCard } from "@/lib/vyro/types";
import { useVyro } from "@/components/vyro/provider";
import { Avatar } from "@/components/vyro/avatar";
import { Caption, compact, fail, followersLabel } from "@/components/vyro/caption";
import { Comments } from "@/components/vyro/comments";
import { Sheet } from "@/components/vyro/sheet";

export function Feed({
  initial,
  tab,
  onTab,
}: {
  initial: FeedPage;
  tab: "foryou" | "following";
  onTab: (tab: "foryou" | "following") => void;
}) {
  const { me, authPending } = useVyro();
  const navigate = useNavigate();
  const scroller = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [burst, setBurst] = useState<string | null>(null);
  const [commentsFor, setCommentsFor] = useState<VideoCard | null>(null);
  const [menuFor, setMenuFor] = useState<VideoCard | null>(null);
  const [repostFor, setRepostFor] = useState<VideoCard | null>(null);
  const [quote, setQuote] = useState("");
  const [reportFor, setReportFor] = useState<VideoCard | null>(null);
  const [reason, setReason] = useState("");
  const [shareFor, setShareFor] = useState<VideoCard | null>(null);
  const [shareQuery, setShareQuery] = useState("");
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const [sentTo, setSentTo] = useState<Record<string, boolean>>({});
  const [savedFlash, setSavedFlash] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [creators, setCreators] = useState<PublicUser[]>([]);
  const nodes = useRef<(HTMLVideoElement | null)[]>([]);
  const seen = useRef(new Set<string>());
  const tap = useRef(0);

  useEffect(() => {
    setItems(initial.items);
    setCursor(initial.nextCursor);
    setActive(0);
    setPaused(false);
  }, [initial]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      getExplore()
        .then((data) => setCreators(data.creators.slice(0, 4)))
        .catch(() => setCreators([]));
    }, 700);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const height = root.clientHeight || 1;
        const max = Math.max(0, Math.round(root.scrollHeight / height) - 1);
        const index = Math.max(0, Math.min(max, Math.round(root.scrollTop / height)));
        setActive((prev) => (prev === index ? prev : index));
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [items.length, tab]);

  useEffect(() => {
    const playActive = () => {
      nodes.current.forEach((node, index) => {
        if (!node) return;
        node.muted = false;
        node.volume = 1;
        if (index === active && !paused) {
          const start = (items[index]?.trimStartMs ?? 0) / 1000;
          if (start > 0 && node.currentTime < start) node.currentTime = start;
          if (node.paused) void node.play().catch(() => undefined);
        } else if (!node.paused) {
          node.pause();
        }
      });
    };
    playActive();
    const unlock = () => playActive();
    window.addEventListener("pointerdown", unlock);
    return () => window.removeEventListener("pointerdown", unlock);
    // items is read for trim-in only; likes must not restart playback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, paused]);

  useEffect(() => {
    const video = items[active];
    if (!video || !me || seen.current.has(video.id)) return;
    const timer = window.setTimeout(() => {
      if (seen.current.has(video.id)) return;
      seen.current.add(video.id);
      recordView({ data: { id: video.id } }).catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [active, items, me]);

  useEffect(() => {
    if (cursor == null || loadingMore) return;
    if (active < items.length - 1) return;
    setLoadingMore(true);
    getFeed({ data: { tab, cursor } })
      .then((page) => {
        setItems((prev) => {
          const ids = new Set(prev.map((item) => item.id));
          return prev.concat(page.items.filter((item) => !ids.has(item.id)));
        });
        setCursor(page.nextCursor);
      })
      .catch((error) => {
        toast.error(fail(error));
        setCursor(null);
      })
      .finally(() => setLoadingMore(false));
  }, [active, cursor, items.length, loadingMore, tab]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = Math.max(0, Math.min(items.length, active + (event.key === "ArrowDown" ? 1 : -1)));
        scroller.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "start" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, items.length]);

  function patch(id: string, fn: (video: VideoCard) => VideoCard) {
    setItems((prev) => prev.map((video) => (video.id === id ? fn(video) : video)));
  }

  function needSignIn() {
    if (me) return true;
    if (authPending) {
      toast("One moment — still signing you in.");
      return false;
    }
    void navigate({ to: "/login" });
    return false;
  }

  async function like(video: VideoCard) {
    if (!needSignIn()) return;
    patch(video.id, (item) => ({
      ...item,
      liked: !item.liked,
      likeCount: item.likeCount + (item.liked ? -1 : 1),
    }));
    try {
      const res = await toggleLike({ data: { id: video.id } });
      patch(video.id, (item) => ({ ...item, liked: res.liked, likeCount: res.likeCount }));
    } catch (error) {
      patch(video.id, () => video);
      toast.error(fail(error));
    }
  }

  function onTap(video: VideoCard) {
    const now = Date.now();
    if (now - tap.current < 260) {
      setPaused(false);
      setBurst(video.id);
      window.setTimeout(() => setBurst((current) => (current === video.id ? null : current)), 700);
      if (!video.liked) void like(video);
      return;
    }
    tap.current = now;
    setPaused((value) => !value);
  }

  async function share(video: VideoCard) {
    const url = new URL(`/v/${video.id}`, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: "VYRO", text: video.caption, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        toast("Link copied");
      } catch {
        toast.error("Could not share that clip");
      }
    }
    if (me) bumpShare({ data: { id: video.id } }).catch(() => undefined);
  }

  async function follow(video: VideoCard) {
    if (!needSignIn() || !me || me.userId === video.userId) return;
    setFollowed((prev) => ({ ...prev, [video.userId]: !prev[video.userId] }));
    try {
      const res = await toggleFollow({ data: { userId: video.userId } });
      setFollowed((prev) => ({ ...prev, [video.userId]: res.status !== "none" }));
    } catch (error) {
      setFollowed((prev) => ({ ...prev, [video.userId]: false }));
      toast.error(fail(error));
    }
  }

  async function sendClip(username: string, video: VideoCard) {
    if (!needSignIn()) return;
    const url = new URL(`/v/${video.id}`, window.location.origin).toString();
    try {
      const thread = await openThread({ data: { username } });
      await sendMessage({ data: { id: thread.id, body: video.caption ? `${video.caption}\n${url}` : url } });
      setSentTo((prev) => ({ ...prev, [username]: true }));
      toast("Sent");
      if (me) bumpShare({ data: { id: video.id } }).catch(() => undefined);
    } catch (error) {
      toast.error(fail(error));
    }
  }

  return (
    <div className="flex h-full items-stretch justify-center gap-6 lg:px-6 lg:py-4">
      <div className="relative isolate h-full w-full overflow-hidden bg-black lg:max-w-md lg:rounded-xl lg:border lg:border-line">
        <div ref={scroller} className="player-scroll no-scrollbar h-full snap-y snap-mandatory overflow-y-scroll">
          {items.length === 0 ? (
            <section className="flex h-full snap-start flex-col items-center justify-center px-8 text-center">
              <p className="font-display text-3xl font-bold">{tab === "following" ? "Your line is quiet" : "Nothing here yet"}</p>
              <p className="mt-2 text-muted">
                {tab === "following"
                  ? "Follow people you know. Their clips show up here."
                  : "This line starts empty. Create an account and post the first clip."}
              </p>
              <Link to={me ? "/upload" : "/login"} className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-5 font-semibold text-accent-ink">
                {me ? "Post a clip" : "Create your account"}
              </Link>
            </section>
          ) : null}
          {items.map((video, index) => {
            const hot = Math.abs(index - active) <= 1;
            return (
              <article key={video.id} data-index={index} className="relative h-full snap-start snap-always bg-bg">
                {hot ? (
                  <video
                    ref={(node) => {
                      nodes.current[index] = node;
                    }}
                    src={video.videoUrl}
                    poster={video.posterUrl || undefined}
                    muted={false}
                    playsInline
                    loop={video.trimEndMs === 0}
                    preload={index === active ? "auto" : "none"}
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
                ) : video.posterUrl ? (
                  <img src={video.posterUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
                ) : null}
                <button type="button" aria-label={paused ? "Play" : "Pause"} className="absolute inset-0 z-[1] touch-pan-y" onClick={() => onTap(video)} />
              </article>
            );
          })}
          {items.length > 0 && cursor == null ? (
            <section data-index={items.length} className="flex h-full snap-start snap-always flex-col items-center justify-center px-8 text-center">
              <p className="font-display text-3xl font-bold">You're caught up</p>
              <p className="mt-2 text-muted">That is the end of this line. Discover has more.</p>
              <Link to="/explore" className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-5 font-semibold text-accent-ink">
                Keep looking
              </Link>
            </section>
          ) : null}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-end justify-between px-2 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
          <Link to="/live" className="pointer-events-auto grid h-11 w-11 place-items-center" aria-label="Live">
            <span className="rounded-md border border-white/80 px-1 text-[10px] font-black leading-4">LIVE</span>
          </Link>
          <div className="pointer-events-auto flex items-center gap-4 pb-1 text-[15px] font-semibold">
            <Link to="/explore" className="text-white/75">
              Community
            </Link>
            <button type="button" onClick={() => onTab("following")} className={tab === "following" ? "border-b-2 border-white pb-0.5" : "text-white/75"}>
              Following
            </button>
            <button type="button" onClick={() => onTab("foryou")} className={tab === "foryou" ? "border-b-2 border-white pb-0.5" : "text-white/75"}>
              For You
            </button>
          </div>
          <Link to="/search" aria-label="Search" className="pointer-events-auto grid h-11 w-11 place-items-center">
            <Search className="h-6 w-6" />
          </Link>
        </div>
        {items[active] ? (
          <>
            <div className="pointer-events-none absolute bottom-1 right-1 z-20 flex w-14 flex-col items-center gap-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
              <div className="pointer-events-auto relative mb-1">
                <Link to="/u/$username" params={{ username: items[active].username }} aria-label={items[active].username} className="block rounded-full bg-gradient-to-tr from-sky-400 via-fuchsia-400 to-emerald-300 p-[2px]">
                  <span className="block rounded-full bg-black p-[2px]">
                    <Avatar name={items[active].displayName} url={items[active].avatarUrl} size="story" />
                  </span>
                </Link>
                {me?.userId !== items[active].userId ? (
                  <button type="button" aria-label={followed[items[active].userId] ? "Unfollow" : "Follow"} onClick={() => void follow(items[active])} className={`absolute -bottom-2 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full ${followed[items[active].userId] ? "bg-white text-black" : "bg-pop text-white"}`}>
                    {followed[items[active].userId] ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" strokeWidth={3} />}
                  </button>
                ) : null}
              </div>
              <Action icon={<Heart className={`h-8 w-8 ${items[active].liked ? "fill-pop text-pop" : "fill-white text-white"}`} />} label="Like" count={items[active].likeCount} onClick={() => void like(items[active])} />
              <Action icon={<MessageCircle className="h-8 w-8 fill-white text-white" />} label="Comments" count={items[active].commentCount} onClick={() => setCommentsFor(items[active])} />
              <Action
                icon={<Bookmark className={`h-8 w-8 ${items[active].saved ? "fill-amber-400 text-amber-400" : "fill-white text-white"}`} />}
                label="Save"
                count={items[active].saveCount}
                onClick={() => {
                  const video = items[active];
                  if (!needSignIn()) return;
                  const nextSaved = !video.saved;
                  patch(video.id, (item) => ({ ...item, saved: nextSaved, saveCount: item.saveCount + (item.saved ? -1 : 1) }));
                  if (nextSaved) {
                    setSavedFlash(true);
                    window.setTimeout(() => setSavedFlash(false), 2200);
                  }
                  toggleSave({ data: { id: video.id } })
                    .then((res) => patch(video.id, (item) => ({ ...item, saved: res.saved, saveCount: res.saveCount })))
                    .catch((error) => {
                      patch(video.id, () => video);
                      toast.error(fail(error));
                    });
                }}
              />
              <Action icon={<Forward className="h-8 w-8 fill-white text-white" />} label="Share" count={items[active].shareCount} onClick={() => { setShareQuery(""); setShareFor(items[active]); }} />
              <Link to="/u/$username" params={{ username: items[active].username }} aria-label={items[active].soundName} className="pointer-events-auto mt-1">
                <span className="disc-spin grid h-11 w-11 place-items-center overflow-hidden rounded-full border-[3px] border-black/40 bg-elevated">
                  {items[active].posterUrl ? <img src={items[active].posterUrl} alt="" className="h-full w-full object-cover" /> : <Music2 className="h-4 w-4" />}
                </span>
              </Link>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 text-white">
              <div className="scrim absolute inset-0" />
              {burst === items[active].id ? <Heart className="pop-heart pointer-events-none absolute bottom-36 left-1/2 h-20 w-20 -translate-x-1/2 fill-pop text-pop" /> : null}
              <div className="relative max-w-[78%] p-3 pb-3 pr-16">
                <div className="pointer-events-auto">
                  <Link to="/u/$username" params={{ username: items[active].username }} className="flex items-center gap-1 text-[15px] font-semibold drop-shadow">
                    @{items[active].username}
                    {items[active].isVerified ? <BadgeCheck className="h-4 w-4 fill-sky-500 text-white" /> : null}
                  </Link>
                  {items[active].repostOf ? <p className="mt-1 text-xs text-white/80">Repost{items[active].originalUsername ? ` from @${items[active].originalUsername}` : ""}</p> : null}
                  {items[active].repostQuote ? <p className="mt-1 text-sm">{items[active].repostQuote}</p> : null}
                  <Caption text={items[active].caption} className="mt-1 line-clamp-2 text-sm drop-shadow" />
                </div>
              </div>
              {savedFlash ? (
                <div className="pointer-events-auto relative mx-3 mb-2 flex items-center justify-between rounded-xl bg-black/70 px-4 py-3 text-sm">
                  <span className="flex items-center gap-2 font-semibold"><Check className="h-4 w-4" /> Saved</span>
                  {me ? (
                    <Link to="/u/$username" params={{ username: me.username }} className="font-semibold text-sky-400">
                      View ›
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
      <aside className="hidden w-72 shrink-0 pt-6 xl:block">
        <p className="font-display text-xl font-semibold">On the line</p>
        <p className="mt-1 text-sm text-muted">Arrow keys move the line. Volume is the phone's.</p>
        <ul className="mt-4 space-y-3">
          {creators.map((creator) => (
            <li key={creator.userId}>
              <Link to="/u/$username" params={{ username: creator.username }} className="flex items-center gap-3 rounded-lg p-2 hover:bg-surface">
                <Avatar name={creator.displayName} url={creator.avatarUrl} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{creator.displayName}</span>
                  <span className="block truncate text-xs text-muted">{followersLabel(creator.followers)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
      <Sheet open={Boolean(commentsFor)} title="Comments" bare dock="bottom" tone="paper" onClose={() => setCommentsFor(null)}>
        {commentsFor ? <Comments videoId={commentsFor.id} canPin={me?.userId === commentsFor.userId} tone="paper" onClose={() => setCommentsFor(null)} /> : null}
      </Sheet>
      <Sheet open={Boolean(shareFor)} title="Send to" bare dock="bottom" tone="paper" onClose={() => setShareFor(null)}>
        {shareFor ? (
          <div className="max-h-[70dvh] overflow-y-auto px-4 pb-6 pt-3 text-ink">
            <div className="mb-3 flex items-center gap-2">
              <Search className="h-5 w-5 text-ink-soft" />
              <input value={shareQuery} onChange={(e) => setShareQuery(e.target.value)} placeholder="Search" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
              <button type="button" aria-label="Close panel" onClick={() => setShareFor(null)} className="grid h-9 w-9 place-items-center rounded-full bg-chip text-ink-soft">
                ×
              </button>
            </div>
            <p className="text-center text-base font-bold">Send to</p>
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-2">
              {creators
                .filter((person) => person.username !== me?.username && `${person.displayName} ${person.username}`.toLowerCase().includes(shareQuery.trim().toLowerCase()))
                .map((person) => (
                  <button key={person.userId} type="button" onClick={() => void sendClip(person.username, shareFor)} className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
                    <span className="relative">
                      <Avatar name={person.displayName} url={person.avatarUrl} />
                      {sentTo[person.username] ? <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" /> : null}
                    </span>
                    <span className="w-full truncate text-[11px]">{person.username}</span>
                  </button>
                ))}
            </div>
            <div className="no-scrollbar mt-2 flex gap-4 overflow-x-auto pb-3">
              <ShareChip label="Repost" className="bg-amber-400 text-black" onClick={() => { setRepostFor(shareFor); setShareFor(null); }}>
                <Repeat2 className="h-6 w-6" />
              </ShareChip>
              <ShareChip label="Copy link" className="bg-sky-500 text-white" onClick={() => void share(shareFor)}>
                <Link2 className="h-6 w-6" />
              </ShareChip>
              <ShareChip label="WhatsApp" className="bg-emerald-500 text-white" onClick={() => openShare(shareFor, "https://wa.me/?text=")}>
                <MessageCircle className="h-6 w-6" />
              </ShareChip>
              <ShareChip label="X" className="bg-black text-white" onClick={() => openShare(shareFor, "https://twitter.com/intent/tweet?text=")}>
                <span className="text-lg font-black">𝕏</span>
              </ShareChip>
              <ShareChip label="Telegram" className="bg-sky-400 text-white" onClick={() => openShare(shareFor, "https://t.me/share/url?url=")}>
                <Forward className="h-6 w-6" />
              </ShareChip>
            </div>
            <div className="no-scrollbar flex gap-4 overflow-x-auto border-t border-white/10 pt-3">
              <ShareChip label="Report" className="bg-chip text-ink" onClick={() => { setReportFor(shareFor); setShareFor(null); }}>
                <Flag className="h-5 w-5" />
              </ShareChip>
              <ShareChip
                label="Not interested"
                className="bg-chip text-ink"
                onClick={() => {
                  if (!needSignIn()) return;
                  dismissVideo({ data: { id: shareFor.id } })
                    .then(() => setItems((prev) => prev.filter((item) => item.id !== shareFor.id)))
                    .catch((error) => toast.error(fail(error)));
                  setShareFor(null);
                }}
              >
                <Heart className="h-5 w-5" />
              </ShareChip>
              <ShareChip
                label="Download"
                className="bg-chip text-ink"
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = shareFor.videoUrl;
                  a.download = `${shareFor.username}.mp4`;
                  a.click();
                }}
              >
                <Download className="h-5 w-5" />
              </ShareChip>
              <ShareChip label="Copy caption" className="bg-chip text-ink" onClick={() => { void navigator.clipboard.writeText(shareFor.caption); toast("Caption copied"); }}>
                <Copy className="h-5 w-5" />
              </ShareChip>
            </div>
          </div>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(menuFor)} title="Clip" onClose={() => setMenuFor(null)}>
        {menuFor ? (
          <div className="flex flex-col p-2">
            <MenuButton
              label="Not interested"
              onClick={() => {
                if (!needSignIn()) return;
                dismissVideo({ data: { id: menuFor.id } })
                  .then(() => setItems((prev) => prev.filter((item) => item.id !== menuFor.id)))
                  .catch((error) => toast.error(fail(error)));
                setMenuFor(null);
              }}
            />
            <MenuButton
              label="Copy link"
              onClick={() => {
                void navigator.clipboard.writeText(new URL(`/v/${menuFor.id}`, window.location.origin).toString());
                toast("Link copied");
                setMenuFor(null);
              }}
            />
            <MenuButton
              label="Report"
              onClick={() => {
                setReportFor(menuFor);
                setMenuFor(null);
              }}
            />
            {me && me.userId !== menuFor.userId ? (
              <MenuButton
                label="Block creator"
                onClick={() => {
                  blockUser({ data: { userId: menuFor.userId, unblock: false } })
                    .then(() => {
                      setItems((prev) => prev.filter((item) => item.userId !== menuFor.userId));
                      toast("Blocked");
                    })
                    .catch((error) => toast.error(fail(error)));
                  setMenuFor(null);
                }}
              />
            ) : null}
            {me?.userId === menuFor.userId ? (
              <MenuButton
                label="Delete clip"
                danger
                onClick={() => {
                  deleteVideo({ data: { id: menuFor.id } })
                    .then(() => setItems((prev) => prev.filter((item) => item.id !== menuFor.id)))
                    .catch((error) => toast.error(fail(error)));
                  setMenuFor(null);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(repostFor)} title="Repost" onClose={() => setRepostFor(null)}>
        {repostFor ? (
          <form
            className="space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void sendRepost(repostFor, quote);
            }}
          >
            <textarea value={quote} onChange={(e) => setQuote(e.target.value)} rows={3} placeholder="Add a thought (optional)" className="w-full rounded-md border border-line bg-elevated px-3 py-2 outline-none focus:border-accent" />
            <button type="submit" className="h-11 w-full rounded-full bg-accent font-semibold text-accent-ink">
              Repost
            </button>
          </form>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(reportFor)} title="Report" onClose={() => setReportFor(null)}>
        {reportFor ? (
          <form
            className="space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!needSignIn()) return;
              reportContent({ data: { targetType: "video", targetId: reportFor.id, reason } })
                .then(() => {
                  toast("Report sent");
                  setReason("");
                  setReportFor(null);
                })
                .catch((error) => toast.error(fail(error)));
            }}
          >
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="What is wrong with this clip?" className="w-full rounded-md border border-line bg-elevated px-3 py-2 outline-none focus:border-accent" />
            <button type="submit" className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-accent-ink">
              <Flag className="h-4 w-4" />
              Send report
            </button>
          </form>
        ) : null}
      </Sheet>
    </div>
  );

  async function sendRepost(video: VideoCard, text: string) {
    if (!needSignIn()) return;
    try {
      const res = await toggleRepost({ data: { id: video.id, quote: text } });
      patch(video.id, (item) => ({ ...item, reposted: res.reposted, repostCount: res.repostCount }));
      toast(res.reposted ? "Reposted" : "Repost removed");
      setQuote("");
      setRepostFor(null);
    } catch (error) {
      toast.error(fail(error));
    }
  }
}

function Action({
  icon,
  label,
  count,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="pointer-events-auto grid place-items-center text-xs font-bold leading-tight"
      aria-label={label}
    >
      {icon}
      <span className="mt-0.5">{compact(count)}</span>
    </button>
  );
}

function ShareChip({ label, className, onClick, children }: { label: string; className: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
      <span className={`grid h-12 w-12 place-items-center rounded-full ${className}`}>{children}</span>
      <span className="text-[11px] leading-tight text-ink-soft">{label}</span>
    </button>
  );
}

function openShare(video: VideoCard, prefix: string) {
  const url = new URL(`/v/${video.id}`, window.location.origin).toString();
  window.open(`${prefix}${encodeURIComponent(`${video.caption} ${url}`)}`, "_blank", "noopener,noreferrer");
}

function MenuButton({ label, onClick, danger = false }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`h-11 rounded-lg px-3 text-left font-medium hover:bg-elevated ${danger ? "text-danger" : ""}`}>
      {label}
    </button>
  );
}
