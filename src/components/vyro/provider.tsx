import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { ensureMe, getBadges, updateProfile } from "@/lib/vyro/api";
import type { ProfileDTO } from "@/lib/vyro/types";
import { CallDock } from "@/components/vyro/audio-call";
import { fail } from "@/components/vyro/caption";
import { toast } from "sonner";

type Ctx = {
  me: ProfileDTO | null;
  setMe: (profile: ProfileDTO | null) => void;
  authPending: boolean;
  ready: boolean;
  badges: { notifications: number; messages: number };
  refreshBadges: () => void;
};

const VyroContext = createContext<Ctx | null>(null);

export function useVyro() {
  const ctx = useContext(VyroContext);
  if (!ctx) throw new Error("VYRO context missing");
  return ctx;
}

export function VyroProvider({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const [me, setMe] = useState<ProfileDTO | null>(null);
  const [ready, setReady] = useState(false);
  const [badges, setBadges] = useState({ notifications: 0, messages: 0 });
  const id = user?.id;
  const name = user?.displayName ?? "";
  const email = user?.primaryEmail ?? "";

  useEffect(() => {
    if (isPending) return;
    if (!id) {
      setMe(null);
      setReady(true);
      setBadges({ notifications: 0, messages: 0 });
      return;
    }
    let cancel = false;
    setReady(false);
    ensureMe({ data: { name, email } })
      .then((profile) => {
        if (!cancel) setMe(profile);
      })
      .catch(() => {
        if (!cancel) setMe(null);
      })
      .finally(() => {
        if (!cancel) setReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [isPending, id, name, email]);

  const refreshBadges = useCallback(() => {
    if (!id) return;
    getBadges()
      .then(setBadges)
      .catch(() => setBadges({ notifications: 0, messages: 0 }));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    refreshBadges();
    const timer = window.setInterval(refreshBadges, 30000);
    return () => window.clearInterval(timer);
  }, [id, refreshBadges]);

  return (
    <VyroContext.Provider value={{ me, setMe, authPending: isPending || !ready, ready, badges, refreshBadges }}>
      {children}
      {me ? <CallDock /> : null}
      {me && !me.onboarded ? <Onboarding me={me} onDone={setMe} /> : null}
    </VyroContext.Provider>
  );
}

function Onboarding({ me, onDone }: { me: ProfileDTO; onDone: (profile: ProfileDTO) => void }) {
  const [username, setUsername] = useState(me.username);
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(nextUsername: string, nextName: string, nextBio: string) {
    setBusy(true);
    setError("");
    try {
      const profile = await updateProfile({
        data: {
          username: nextUsername,
          displayName: nextName,
          bio: nextBio,
          website: me.website,
          avatarUrl: me.avatarUrl,
          bannerUrl: me.bannerUrl,
          isPrivate: me.isPrivate,
        },
      });
      onDone(profile);
      toast("You're on VYRO.");
    } catch (err) {
      setError(fail(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 px-4">
      <form
        className="w-full max-w-md rounded-xl border border-line bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void save(username, displayName, bio);
        }}
      >
        <p className="font-display text-2xl font-bold">Claim your name</p>
        <p className="mt-1 text-sm text-muted">This is how people find you on the line.</p>
        <label className="mt-4 block text-sm text-muted">
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-elevated px-3 text-fg outline-none focus:border-accent" />
        </label>
        <label className="mt-3 block text-sm text-muted">
          Display name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-line bg-elevated px-3 text-fg outline-none focus:border-accent" />
        </label>
        <label className="mt-3 block text-sm text-muted">
          Bio
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} className="mt-1 w-full rounded-md border border-line bg-elevated px-3 py-2 text-fg outline-none focus:border-accent" />
        </label>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="submit" disabled={busy} className="h-11 flex-1 rounded-full bg-accent font-semibold text-accent-ink disabled:opacity-60">
            {busy ? "Saving…" : "Enter VYRO"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(me.username, me.displayName, me.bio)}
            className="h-11 rounded-full border border-line px-4 text-sm"
          >
            Later
          </button>
        </div>
      </form>
    </div>
  );
}
