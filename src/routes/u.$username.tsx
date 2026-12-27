import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  BadgeCheck,
  Bookmark,
  ChevronRight,
  Eye,
  Grid3x3,
  Heart,
  Lock,
  Menu,
  MessageCircle,
  Pencil,
  Play,
  QrCode,
  Repeat2,
  Settings,
  UserPlus,
  UserRound,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { compact, fail } from "@/components/vyro/caption";
import { Sheet } from "@/components/vyro/sheet";
import { useVyro } from "@/components/vyro/provider";
import {
  blockUser,
  getProfile,
  openThread,
  recordProfileView,
  reportContent,
  resolveFollow,
  toggleFollow,
} from "@/lib/vyro/api";
import type { ProfileDTO, VideoCard } from "@/lib/vyro/types";

export const Route = createFileRoute("/u/$username")({
  loader: ({ params }) => getProfile({ data: { username: params.username } }),
  component: ProfilePage,
});

type Tab = "clips" | "private" | "reposts" | "saved" | "liked";

function ProfilePage() {
  const initial = Route.useLoaderData();
  const navigate = useNavigate();
  const { me, setMe } = useVyro();
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<Tab>("clips");
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const loaded = data.profile;
  const profile =
    loaded && me && loaded.userId === me.userId
      ? {
          ...loaded,
          username: me.username,
          displayName: me.displayName,
          bio: me.bio,
          website: me.website,
          avatarUrl: me.avatarUrl,
          bannerUrl: me.bannerUrl,
          isPrivate: me.isPrivate,
        }
      : loaded;

  useEffect(() => {
    if (!profile || profile.isMe) return;
    if (!me) return;
    recordProfileView({ data: { userId: profile.userId } }).catch((error) => toast.error(fail(error)));
  }, [me, profile]);

  const { username: routeName } = Route.useParams();

  useEffect(() => {
    const pull = () => getProfile({ data: { username: routeName } }).then(setData).catch(() => undefined);
    void pull();
    const timer = window.setInterval(pull, 5000);
    return () => window.clearInterval(timer);
  }, [routeName]);

  async function reload() {
    if (!profile) return;
    setData(await getProfile({ data: { username: profile.username } }));
  }

  if (!profile) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-bold">No one by that name</h1>
        <Link to="/search" className="mt-4 inline-flex text-pop">Search VYRO</Link>
      </Shell>
    );
  }

  const grid =
    tab === "liked" ? data.liked : tab === "saved" ? data.saved : tab === "reposts" ? data.reposts : data.videos;

  return (
    <Shell>
      <div className="mx-auto w-full max-w-lg">
        <div className="relative h-20 overflow-hidden">
          {profile.bannerUrl ? (
            <img src={profile.bannerUrl} alt="" className="banner-drift absolute inset-0 h-full w-full origin-center object-cover" />
          ) : (
            <div className="absolute inset-0 bg-paper-card" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-paper" />
          <header className="absolute inset-x-0 top-0 z-10 flex h-12 items-center justify-between px-2">
            {profile.isMe ? (
              <Link to="/settings" aria-label="Edit profile" className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white">
                <Pencil className="h-5 w-5" />
              </Link>
            ) : (
              <button type="button" aria-label="Back" onClick={() => window.history.back()} className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-sm font-semibold text-white">
                Back
              </button>
            )}
            <div className="flex items-center gap-2">
              {profile.isMe ? (
                <Link to="/find" aria-label="Find people" className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white">
                  <UserPlus className="h-5 w-5" />
                </Link>
              ) : (
                <button
                  type="button"
                  aria-label="Message"
                  className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white"
                  onClick={() => {
                    if (!me) return void navigate({ to: "/login" });
                    openThread({ data: { username: profile.username } })
                      .then((res) => void navigate({ to: "/inbox/$id", params: { id: res.id } }))
                      .catch((error) => toast.error(fail(error)));
                  }}
                >
                  <MessageCircle className="h-5 w-5" />
                </button>
              )}
              <button type="button" aria-label="Menu" onClick={() => setMenu(true)} className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white">
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </header>
        </div>

        <div className="relative z-10 -mt-12 flex items-end justify-between gap-3 px-4">
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="flex items-center gap-1 text-xl font-bold">
              <span className="truncate">{profile.displayName}</span>
              {profile.isVerified ? <BadgeCheck className="h-4 w-4 shrink-0 fill-sky-500 text-white" /> : null}
              {profile.isPrivate ? <Lock className="h-3.5 w-3.5 shrink-0 text-ink-soft" /> : null}
            </h1>
            <p className="text-sm text-ink-soft">@{profile.username}</p>
            <div className="mt-4 flex gap-6 text-left">
              <Link to="/connections/$username" params={{ username: profile.username }} search={{ tab: "following" }}>
                <span key={profile.following} className="count-pop block text-xl font-bold leading-none">{compact(profile.following)}</span>
                <span className="mt-1.5 block text-xs text-ink-soft">Following</span>
              </Link>
              <Link to="/connections/$username" params={{ username: profile.username }} search={{ tab: "followers" }}>
                <span key={profile.followers} className="count-pop block text-xl font-bold leading-none">{compact(profile.followers)}</span>
                <span className="mt-1.5 block text-xs text-ink-soft">Followers</span>
              </Link>
              <Stat n={profile.likes} label="Likes" />
            </div>
          </div>
          <div className="relative shrink-0">
            <span className="block rounded-full ring-2 ring-paper">
              <Avatar name={profile.displayName} url={profile.avatarUrl} size="lg" />
            </span>
            {profile.isMe ? (
              <Link to="/settings" aria-label="Add photo" className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-sky-500 text-white">
                <span className="text-lg leading-none">+</span>
              </Link>
            ) : null}
          </div>
        </div>

        {profile.bio ? <p className="mt-3 px-4 text-sm font-medium">{profile.bio}</p> : null}

        {!profile.isMe ? (
          <div className="mt-4 flex gap-2 px-4">
            <button
              type="button"
              className={`h-10 flex-1 rounded-md text-sm font-semibold transition active:scale-95 ${profile.followStatus === "active" ? "bg-chip text-ink" : "bg-pop text-white"}`}
              onClick={() => {
                if (!me) return void navigate({ to: "/login" });
                const before = profile.followStatus;
                toggleFollow({ data: { userId: profile.userId } })
                  .then((res) => {
                    const next = res.status;
                    setData((prev) => {
                      if (!prev.profile) return prev;
                      const gained = next === "active" && before !== "active" ? 1 : next !== "active" && before === "active" ? -1 : 0;
                      return { ...prev, profile: { ...prev.profile, followStatus: next, followers: Math.max(0, prev.profile.followers + gained) } };
                    });
                    const mine = next === "active" && before !== "active" ? 1 : next !== "active" && before === "active" ? -1 : 0;
                    setMe({ ...me, following: Math.max(0, me.following + mine) });
                  })
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              {profile.followStatus === "active" ? "Following" : profile.followStatus === "pending" ? "Requested" : "Follow"}
            </button>
            <button
              type="button"
              className="h-10 rounded-md bg-chip px-4 text-sm font-semibold"
              onClick={() => {
                if (!me) return void navigate({ to: "/login" });
                openThread({ data: { username: profile.username } })
                  .then((res) => void navigate({ to: "/inbox/$id", params: { id: res.id } }))
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              Message
            </button>
          </div>
        ) : null}

        {profile.isMe && data.requests.length ? (
          <section className="mx-4 mt-4 rounded-xl bg-paper-card p-3">
            <h2 className="text-sm font-semibold">Follow requests</h2>
            <ul className="mt-2 space-y-2">
              {data.requests.map((person) => (
                <li key={person.userId} className="flex items-center gap-2">
                  <Avatar name={person.displayName} url={person.avatarUrl} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">@{person.username}</span>
                  <button type="button" className="h-8 rounded-full bg-pop px-3 text-xs font-semibold text-white" onClick={() => act(person.userId, true)}>
                    Accept
                  </button>
                  <button type="button" className="h-8 rounded-full bg-chip px-3 text-xs" onClick={() => act(person.userId, false)}>
                    Decline
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-5 flex border-b border-white/10">
          <IconTab label="Posts" active={tab === "clips"} onClick={() => setTab("clips")} icon={<Grid3x3 className="h-5 w-5" />} />
          {profile.isMe ? <IconTab label="Private" active={tab === "private"} onClick={() => setTab("private")} icon={<Lock className="h-5 w-5" />} /> : null}
          <IconTab label="Reposts" active={tab === "reposts"} onClick={() => setTab("reposts")} icon={<Repeat2 className="h-5 w-5" />} />
          {profile.isMe ? <IconTab label="Saved" active={tab === "saved"} onClick={() => setTab("saved")} icon={<Bookmark className="h-5 w-5" />} /> : null}
          {profile.isMe ? <IconTab label="Liked" active={tab === "liked"} onClick={() => setTab("liked")} icon={<Heart className="h-5 w-5" />} /> : null}
        </div>

        {profile.locked ? (
          <p className="px-6 py-16 text-center text-sm text-ink-soft">
            {profile.blocked ? "You can't view this profile." : "This account is private. Follow to see their clips."}
          </p>
        ) : tab === "private" ? (
          <p className="px-6 py-16 text-center text-sm text-ink-soft">Clips you keep private show up here. Nothing is locked yet.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-0.5 bg-black/10">
              {tab === "clips" && profile.isMe && data.drafts.length ? (
                <Link to="/upload" className="relative aspect-[3/4] bg-elevated">
                  {data.drafts[0]?.posterUrl ? <img src={data.drafts[0].posterUrl} alt="" className="h-full w-full object-cover opacity-80" /> : null}
                  <span className="absolute inset-0 bg-black/35" />
                  <span className="absolute left-2 top-2 text-sm font-bold text-white">Drafts: {data.drafts.length}</span>
                </Link>
              ) : null}
              {grid.map((video) => (
                <Clip key={video.id} video={video} />
              ))}
            </div>
            {grid.length === 0 && !(tab === "clips" && data.drafts.length) ? (
              <p className="px-6 py-16 text-center text-sm text-ink-soft">Nothing in this tab yet.</p>
            ) : (
              <p className="py-8 text-center text-sm text-ink-soft">No more results</p>
            )}
          </>
        )}
      </div>

      {profile.isMe && (data.profileViews > 0 || profile.likes > 0) ? (
        <Link to="/views" className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-pop px-4 py-2 text-sm font-bold text-white shadow-lg lg:left-[calc(50%+7.5rem)]">
          <span className="inline-flex items-center gap-1"><Eye className="h-4 w-4" /> {compact(data.profileViews)}</span>
          <span className="inline-flex items-center gap-1"><Heart className="h-4 w-4 fill-white" /> {compact(profile.likes)}</span>
        </Link>
      ) : null}

      {menu ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/60" onClick={() => setMenu(false)} />
          <div className="relative flex h-full w-[78%] max-w-sm flex-col overflow-y-auto bg-paper-card pt-4 text-ink shadow-2xl">
            <MenuList
              profile={profile}
              onClose={() => setMenu(false)}
              onReport={() => {
                setMenu(false);
                setReporting(true);
              }}
              onBlock={() => {
                if (!me) return void navigate({ to: "/login" });
                blockUser({ data: { userId: profile.userId, unblock: profile.blocked } })
                  .then(() => {
                    toast(profile.blocked ? "Unblocked" : "Blocked");
                    setMenu(false);
                    void reload();
                  })
                  .catch((error) => toast.error(fail(error)));
              }}
            />
          </div>
        </div>
      ) : null}

      <Sheet open={reporting} title="Report" onClose={() => setReporting(false)} tone="paper">
        <form
          className="space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!me) return void navigate({ to: "/login" });
            reportContent({ data: { targetType: "user", targetId: profile.userId, reason } })
              .then(() => { toast("Report sent"); setReporting(false); setReason(""); })
              .catch((error) => toast.error(fail(error)));
          }}
        >
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} className="w-full rounded-md border border-white/10 bg-bg px-3 py-2" placeholder="Why are you reporting this account?" />
          <button type="submit" className="h-11 rounded-full bg-pop px-5 font-semibold text-white">Send</button>
        </form>
      </Sheet>
    </Shell>
  );

  function act(userId: string, accept: boolean) {
    resolveFollow({ data: { userId, accept } })
      .then(() => reload())
      .catch((error) => toast.error(fail(error)));
  }
}

function Stat({ n, label, onClick }: { n: number; label: string; onClick?: () => void }) {
  const body = (
    <>
      <span key={n} className="count-pop block text-xl font-bold leading-none">{compact(n)}</span>
      <span className="mt-1.5 block text-xs text-ink-soft">{label}</span>
    </>
  );
  if (!onClick) return <p>{body}</p>;
  return <button type="button" onClick={onClick}>{body}</button>;
}

function IconTab({ label, active, onClick, icon }: { label: string; active: boolean; onClick: () => void; icon: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`grid h-11 flex-1 place-items-center border-b-2 ${active ? "border-ink text-ink" : "border-transparent text-ink-soft"}`}>
      {icon}
    </button>
  );
}

function Clip({ video }: { video: VideoCard }) {
  return (
    <Link to="/v/$id" params={{ id: video.id }} className="relative aspect-[3/4] bg-chip">
      {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
      <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 text-xs font-semibold text-white drop-shadow">
        <Play className="h-3 w-3 fill-white" /> {compact(video.viewCount)}
      </span>
    </Link>
  );
}

function MenuList({
  profile,
  onClose,
  onReport,
  onBlock,
}: {
  profile: ProfileDTO;
  onClose: () => void;
  onReport: () => void;
  onBlock: () => void;
}) {
  if (!profile.isMe) {
    return (
      <div className="p-2">
        <button type="button" onClick={onReport} className="flex h-12 w-full items-center px-3 text-left font-semibold">Report</button>
        <button type="button" onClick={onBlock} className="flex h-12 w-full items-center px-3 text-left font-semibold">{profile.blocked ? "Unblock" : "Block"}</button>
      </div>
    );
  }
  const rows = [
    { to: "/views" as const, icon: <Eye className="h-5 w-5" />, label: "Profile views" },
    { to: "/find" as const, icon: <QrCode className="h-5 w-5" />, label: "Your QR code" },
    { to: "/notifications" as const, icon: <UserRound className="h-5 w-5" />, label: "Activity" },
    { to: "/settings" as const, icon: <Wallet className="h-5 w-5" />, label: `Wallet · ${profile.points} pts` },
    { to: "/settings" as const, icon: <Settings className="h-5 w-5" />, label: "Settings and privacy" },
  ];
  return (
    <div className="py-2">
      <p className="px-4 pb-1 text-xs font-semibold text-ink-soft">Personal tools</p>
      {rows.map((row) => (
        <Link key={row.label} to={row.to} onClick={onClose} className="flex h-12 items-center gap-3 px-4">
          {row.icon}
          <span className="flex-1 font-semibold">{row.label}</span>
          <ChevronRight className="h-4 w-4 text-ink-soft" />
        </Link>
      ))}
    </div>
  );
}
