import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Copy, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { Sheet } from "@/components/vyro/sheet";
import { UserButton } from "@/lib/auth/gates";
import { useVyro } from "@/components/vyro/provider";
import { listBlocks, blockUser, myLibrary, updateProfile } from "@/lib/vyro/api";
import { imageToDataUrl } from "@/lib/vyro/media";
import type { PublicUser, VideoCard } from "@/lib/vyro/types";
import { fail } from "@/components/vyro/caption";

export const Route = createFileRoute("/settings")({ component: Settings });

function Settings() {
  const { me, setMe, authPending } = useVyro();
  const navigate = useNavigate();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [blocks, setBlocks] = useState<PublicUser[]>([]);
  const [posts, setPosts] = useState<VideoCard[]>([]);
  const [sheet, setSheet] = useState<"photo" | "background" | "posts" | "view" | "field" | null>(null);
  const [field, setField] = useState<"name" | "user" | "bio" | "site">("name");
  const [busy, setBusy] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    setUsername(me.username);
    setDisplayName(me.displayName);
    setBio(me.bio);
    setWebsite(me.website);
    setAvatarUrl(me.avatarUrl);
    setBannerUrl(me.bannerUrl);
    setIsPrivate(me.isPrivate);
    listBlocks().then(setBlocks).catch(() => setBlocks([]));
  }, [authPending, me, navigate]);

  if (!me) {
    return (
      <Shell>
        <p className="px-4 py-8 text-ink-soft">Loading settings…</p>
      </Shell>
    );
  }

  function save(next: Partial<{ username: string; displayName: string; bio: string; website: string; avatarUrl: string; bannerUrl: string; isPrivate: boolean }>) {
    const payload = {
      username: next.username ?? username,
      displayName: next.displayName ?? displayName,
      bio: next.bio ?? bio,
      website: next.website ?? website,
      avatarUrl: next.avatarUrl ?? avatarUrl,
      bannerUrl: next.bannerUrl ?? bannerUrl,
      isPrivate: next.isPrivate ?? isPrivate,
    };
    setBusy(true);
    updateProfile({ data: payload })
      .then((profile) => {
        setMe(profile);
        setUsername(profile.username);
        setDisplayName(profile.displayName);
        setBio(profile.bio);
        setWebsite(profile.website);
        setAvatarUrl(profile.avatarUrl);
        setBannerUrl(profile.bannerUrl);
        setIsPrivate(profile.isPrivate);
        void router.invalidate();
        toast("Saved");
        setSheet(null);
      })
      .catch((error) => toast.error(fail(error)))
      .finally(() => setBusy(false));
  }

  function onFile(file: File | undefined, kind: "avatar" | "banner") {
    if (!file) return;
    const job = kind === "avatar" ? imageToDataUrl(file, 512, 512) : imageToDataUrl(file, 960, 540);
    job
      .then((url) => {
        if (kind === "avatar") setAvatarUrl(url);
        else setBannerUrl(url);
        save(kind === "avatar" ? { avatarUrl: url } : { bannerUrl: url });
      })
      .catch((error) => toast.error(fail(error)));
  }

  const draft = field === "name" ? displayName : field === "user" ? username : field === "bio" ? bio : website;

  return (
    <Shell>
      <div className="mx-auto w-full max-w-lg pb-8">
        <header className="flex items-center justify-between px-2 pt-2">
          <Link to="/u/$username" params={{ username: me.username }} aria-label="Back" className="grid h-11 w-11 place-items-center">
            <ChevronLeft />
          </Link>
          <button type="button" onClick={() => setSheet("background")} className="h-9 rounded-full bg-chip px-4 text-sm font-semibold">
            Add background
          </button>
        </header>
        <div className="relative -mt-2 h-36">
          {bannerUrl ? <img src={bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0 bg-paper-card" />}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-paper" />
        </div>
        <div className="relative z-10 -mt-12 grid place-items-center">
          <button type="button" onClick={() => setSheet("photo")} className="grid place-items-center gap-2">
            <span className="relative">
              <Avatar name={displayName || me.displayName} url={avatarUrl} size="lg" />
              {!avatarUrl ? (
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/20 text-white">
                  <ImagePlus className="h-6 w-6" />
                </span>
              ) : null}
            </span>
            <span className="text-sm font-semibold text-sky-700">Edit photo or avatar</span>
          </button>
        </div>

        <div className="mx-4 mt-6 overflow-hidden rounded-2xl bg-paper-card">
          <Row label="Name" value={displayName} onClick={() => { setField("name"); setSheet("field"); }} />
          <Row label="Username" value={username} onClick={() => { setField("user"); setSheet("field"); }} />
          <button
            type="button"
            className="flex h-14 w-full items-center justify-between px-4 text-sm"
            onClick={() => {
              const url = `${window.location.origin}/u/${username}`;
              void navigator.clipboard.writeText(url).then(() => toast("Link copied"));
            }}
          >
            <span className="font-semibold">vyro.app/@{username}</span>
            <Copy className="h-4 w-4 text-ink-soft" />
          </button>
        </div>

        <p className="mx-4 mt-5 text-sm text-ink-soft">Basic info</p>
        <div className="mx-4 mt-2 overflow-hidden rounded-2xl bg-paper-card">
          <Row label="Bio" value={bio || "Add a bio"} onClick={() => { setField("bio"); setSheet("field"); }} />
          <Row label="Website" value={website || "Add a link"} onClick={() => { setField("site"); setSheet("field"); }} />
        </div>

        <p className="mx-4 mt-5 text-sm text-ink-soft">Others</p>
        <div className="mx-4 mt-2 overflow-hidden rounded-2xl bg-paper-card">
          <button type="button" onClick={() => save({ isPrivate: !isPrivate })} className="flex h-14 w-full items-center justify-between px-4 text-left">
            <span>Private account</span>
            <span className="font-semibold">{isPrivate ? "On" : "Off"}</span>
          </button>
          <div className="flex h-14 items-center justify-between px-4">
            <span>Live points</span>
            <span className="font-semibold">{me.points}</span>
          </div>
        </div>

        <section className="mx-4 mt-6">
          <h2 className="text-sm text-ink-soft">Blocked</h2>
          {blocks.length === 0 ? <p className="mt-2 text-sm text-ink-soft">You have not blocked anyone.</p> : null}
          <ul className="mt-2">
            {blocks.map((person) => (
              <li key={person.userId} className="flex items-center justify-between py-2">
                <span className="text-sm">@{person.username}</span>
                <button
                  type="button"
                  className="h-9 rounded-full bg-chip px-3 text-xs font-semibold"
                  onClick={() => {
                    blockUser({ data: { userId: person.userId, unblock: true } })
                      .then(() => setBlocks((prev) => prev.filter((item) => item.userId !== person.userId)))
                      .catch((error) => toast.error(fail(error)));
                  }}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </section>
        {me.role === "admin" || me.role === "owner" || me.role === "moderator" ? (
          <Link to="/admin" className="mx-4 mt-4 flex h-12 items-center rounded-2xl bg-paper-card px-4 text-sm font-semibold">
            Moderation desk
          </Link>
        ) : null}
        <div className="mx-4 mt-6">
          <UserButton />
        </div>
      </div>

      <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0], "avatar"); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => { onFile(e.target.files?.[0], "avatar"); e.target.value = ""; }} />
      <input ref={bannerRef} type="file" accept="image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0], "banner"); e.target.value = ""; }} />

      <Sheet open={sheet === "photo"} title="Profile photo" onClose={() => setSheet(null)} tone="paper">
        <div className="divide-y divide-black/10">
          <button type="button" className="flex h-14 w-full items-center px-4 font-semibold" onClick={() => cameraRef.current?.click()}>Take photo</button>
          <button type="button" className="flex h-14 w-full items-center px-4 font-semibold" onClick={() => photoRef.current?.click()}>Upload photo</button>
          <button type="button" className="flex h-14 w-full items-center px-4 font-semibold" onClick={() => setSheet("view")}>View photo</button>
        </div>
      </Sheet>
      <Sheet open={sheet === "view"} title="Photo" onClose={() => setSheet("photo")} tone="paper">
        <div className="grid place-items-center p-8">
          <Avatar name={displayName} url={avatarUrl} size="lg" />
        </div>
      </Sheet>
      <Sheet open={sheet === "background"} title="Profile background" onClose={() => setSheet(null)} tone="paper">
        <div className="divide-y divide-black/10">
          <button type="button" className="flex h-14 w-full items-center justify-center font-bold" onClick={() => bannerRef.current?.click()}>Upload photo</button>
          <button
            type="button"
            className="flex h-14 w-full items-center justify-center font-bold"
            onClick={() => {
              myLibrary()
                .then((lib) => {
                  setPosts(lib.published);
                  setSheet("posts");
                })
                .catch((error) => toast.error(fail(error)));
            }}
          >
            Choose from your posts
          </button>
          <button type="button" className="flex h-14 w-full items-center justify-center text-ink-soft" onClick={() => setSheet(null)}>Cancel</button>
        </div>
      </Sheet>
      <Sheet open={sheet === "posts"} title="Your posts" onClose={() => setSheet(null)} tone="paper">
        <div className="grid grid-cols-3 gap-1 p-3">
          {posts.map((video) => (
            <button key={video.id} type="button" className="aspect-[3/4] overflow-hidden bg-chip" onClick={() => video.posterUrl && save({ bannerUrl: video.posterUrl })}>
              {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
            </button>
          ))}
        </div>
        {posts.length === 0 ? <p className="p-4 text-sm text-ink-soft">Post a clip first, then it can become your background.</p> : null}
      </Sheet>
      <Sheet open={sheet === "field"} title={field === "name" ? "Name" : field === "user" ? "Username" : field === "bio" ? "Bio" : "Website"} onClose={() => setSheet(null)} tone="paper">
        <form
          className="space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const value = String(form.get("value") ?? "");
            if (field === "name") save({ displayName: value });
            else if (field === "user") save({ username: value });
            else if (field === "bio") save({ bio: value });
            else save({ website: value });
          }}
        >
          {field === "bio" ? (
            <textarea name="value" defaultValue={draft} rows={4} className="w-full rounded-xl border border-white/10 bg-bg px-3 py-2" />
          ) : (
            <input name="value" defaultValue={draft} className="h-12 w-full rounded-xl border border-white/10 bg-bg px-3" />
          )}
          <button type="submit" disabled={busy} className="h-11 w-full rounded-full bg-ink font-semibold text-paper-card disabled:opacity-60">
            {busy ? "Saving…" : "Save"}
          </button>
        </form>
      </Sheet>
    </Shell>
  );
}

function Row({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex h-14 w-full items-center gap-3 border-b border-white/10 px-4 text-left last:border-0">
      <span className="w-24 text-sm text-ink-soft">{label}</span>
      <span className="min-w-0 flex-1 truncate font-semibold">{value}</span>
      <ChevronRight className="h-4 w-4 text-ink-soft" />
    </button>
  );
}
