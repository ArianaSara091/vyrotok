import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, QrCode, Radio, Search, Share2, Users, X } from "lucide-react";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { Sheet } from "@/components/vyro/sheet";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { searchAll, suggestPeople, toggleFollow } from "@/lib/vyro/api";
import type { PublicUser, SuggestedPerson, VideoCard } from "@/lib/vyro/types";

export const Route = createFileRoute("/find")({ component: FindPeople });

function FindPeople() {
  const { me } = useVyro();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [found, setFound] = useState<PublicUser[]>([]);
  const [clips, setClips] = useState<VideoCard[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [qr, setQr] = useState("");
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    suggestPeople().then(setPeople).catch(() => setPeople([]));
  }, []);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setFound([]);
      setClips([]);
      return;
    }
    const handle = window.setTimeout(() => {
      searchAll({ data: { q: query } })
        .then((res) => {
          setFound(res.users);
          setClips(res.videos);
        })
        .catch(() => undefined);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [q]);

  useEffect(() => {
    if (!me || !qr) return;
    const url = `${window.location.origin}/u/${me.username}`;
    QRCode.toDataURL(url, { width: 280, margin: 1, color: { dark: "#121212", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [me, qr]);

  const visible = people.filter((person) => !hidden.includes(person.user.userId));

  function follow(userId: string) {
    if (!me) return void navigate({ to: "/login" });
    toggleFollow({ data: { userId } })
      .then(() => suggestPeople().then(setPeople))
      .catch((error) => toast.error(fail(error)));
  }

  return (
    <Shell>
      <div className="mx-auto w-full max-w-lg">
        <header className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center px-2 pt-2">
          <Link to="/" aria-label="Back" className="grid h-11 w-11 place-items-center"><ChevronLeft /></Link>
          <h1 className="text-center text-lg font-bold">Find people</h1>
          <button type="button" aria-label="Your QR code" className="grid h-11 w-11 place-items-center" onClick={() => (me ? setQr("open") : navigate({ to: "/login" }))}>
            <QrCode className="h-5 w-5" />
          </button>
        </header>
        <div className="px-4">
          <label className="flex h-11 items-center gap-2 rounded-lg bg-chip px-3 text-ink-soft">
            <Search className="h-4 w-4" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or username" className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft" />
          </label>
        </div>

        {q.trim() ? (
          <div className="mt-4">
            {found.map((user) => (
              <Link key={user.userId} to="/u/$username" params={{ username: user.username }} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={user.displayName} url={user.avatarUrl} />
                <span>
                  <span className="block font-semibold">{user.displayName}</span>
                  <span className="text-sm text-ink-soft">@{user.username}</span>
                </span>
              </Link>
            ))}
            <div className="grid grid-cols-3 gap-1 px-4">
              {clips.map((video) => (
                <Link key={video.id} to="/v/$id" params={{ id: video.id }} className="aspect-[3/4] overflow-hidden rounded-md bg-chip">
                  {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
                </Link>
              ))}
            </div>
          </div>
        ) : (
          <>
            <ul className="mt-3">
              <Row icon={<Radio className="h-5 w-5" />} tint="bg-violet-500" title="On VYRO now" text="People already posting." onClick={() => setAsk(true)} />
              <Row icon={<QrCode className="h-5 w-5" />} tint="bg-orange-500" title="Use QR code" text="Show your code so someone can open your profile." onClick={() => (me ? setQr("open") : navigate({ to: "/login" }))} />
              <Row
                icon={<Share2 className="h-5 w-5" />}
                tint="bg-amber-400"
                title="Invite friends"
                text="Share your profile to connect."
                onClick={() => {
                  if (!me) return void navigate({ to: "/login" });
                  const url = `${window.location.origin}/u/${me.username}`;
                  if (navigator.share) void navigator.share({ title: "VYRO", url }).catch(() => undefined);
                  else void navigator.clipboard.writeText(url).then(() => toast("Link copied"));
                }}
              />
              <Row icon={<Users className="h-5 w-5" />} tint="bg-emerald-500" title="Suggested" text="Accounts worth a follow. No contact upload." onClick={() => setAsk(true)} />
            </ul>
            <div className="mt-6 flex items-center gap-2 px-4">
              <h2 className="text-base font-bold">Suggested accounts</h2>
            </div>
            {visible.map((person) => (
              <article key={person.user.userId} className="mt-4">
                <div className="flex items-center gap-3 px-4">
                  <Link to="/u/$username" params={{ username: person.user.username }}>
                    <Avatar name={person.user.displayName} url={person.user.avatarUrl} />
                  </Link>
                  <Link to="/u/$username" params={{ username: person.user.username }} className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{person.user.displayName}</span>
                    <span className="block truncate text-sm text-ink-soft">@{person.user.username}</span>
                    <span className="block truncate text-xs text-ink-soft">{person.note}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => follow(person.user.userId)}
                    className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold ${person.user.followStatus === "active" ? "bg-chip text-ink" : "bg-pop text-white"}`}
                  >
                    {person.user.followStatus === "active" ? "Following" : person.user.followStatus === "pending" ? "Requested" : person.note === "Follows you" ? "Follow back" : "Follow"}
                  </button>
                  <button type="button" aria-label="Hide" onClick={() => setHidden((prev) => [...prev, person.user.userId])} className="grid h-9 w-9 place-items-center text-ink-soft">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {person.posters.length ? (
                  <div className="mt-3 flex gap-1 overflow-x-auto px-4">
                    {person.posters.map((poster) => (
                      <Link key={poster.id} to="/v/$id" params={{ id: poster.id }} className="h-28 w-24 shrink-0 overflow-hidden rounded-md bg-chip">
                        <img src={poster.posterUrl} alt="" className="h-full w-full object-cover" />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </>
        )}
      </div>

      <Sheet open={Boolean(qr)} title="Your QR code" onClose={() => setQr("")} tone="paper">
        <div className="grid place-items-center gap-3 p-6 text-center">
          {qr && qr !== "open" ? <img src={qr} alt="QR code for your profile" className="h-56 w-56" /> : <p className="text-sm text-ink-soft">Making your code…</p>}
          {me ? <p className="text-sm text-ink-soft">@{me.username}</p> : null}
        </div>
      </Sheet>

      <Sheet open={ask} title="Suggested accounts" onClose={() => setAsk(false)} tone="paper">
        <div className="space-y-3 p-4">
          <p className="text-sm text-ink-soft">VYRO only suggests people already here. It does not read your contacts or other apps.</p>
          <button type="button" onClick={() => setAsk(false)} className="h-11 w-full rounded-full bg-ink font-semibold text-paper-card">OK</button>
        </div>
      </Sheet>
    </Shell>
  );
}

function Row({ icon, tint, title, text, onClick }: { icon: ReactNode; tint: string; title: string; text: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className={`grid h-11 w-11 place-items-center rounded-full text-white ${tint}`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{title}</span>
          <span className="block text-sm text-ink-soft">{text}</span>
        </span>
      </button>
    </li>
  );
}
