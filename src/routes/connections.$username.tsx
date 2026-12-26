import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, MoreHorizontal, Search, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { blockUser, getConnections, getProfile, openThread, toggleFollow } from "@/lib/vyro/api";
import type { PublicUser } from "@/lib/vyro/types";

type Tab = "following" | "followers" | "friends" | "suggested";
type Person = PublicUser & { followsYou: boolean; newPosts: number };

export const Route = createFileRoute("/connections/$username")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: (search.tab === "followers" || search.tab === "friends" || search.tab === "suggested" ? search.tab : "following") as Tab,
  }),
  component: Connections,
});

function Connections() {
  const { username } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  const { me } = useVyro();
  const [counts, setCounts] = useState({ following: 0, followers: 0, friends: 0 });
  const [people, setPeople] = useState<Person[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"default" | "name">("default");
  const [manage, setManage] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [menuFor, setMenuFor] = useState<Person | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getProfile({ data: { username } })
      .then((res) => {
        if (!res.profile) return;
        setCounts({ following: res.profile.following, followers: res.profile.followers, friends: res.friends });
      })
      .catch(() => undefined);
  }, [username]);

  useEffect(() => {
    setLoading(true);
    setManage(false);
    setPicked([]);
    getConnections({ data: { username, kind: tab } })
      .then(setPeople)
      .catch((error) => toast.error(fail(error)))
      .finally(() => setLoading(false));
  }, [username, tab]);

  const shown = people
    .filter((person) => {
      const needle = q.trim().toLowerCase();
      if (!needle) return true;
      return person.username.includes(needle) || person.displayName.toLowerCase().includes(needle);
    })
    .slice()
    .sort((a, b) => (sort === "name" ? a.username.localeCompare(b.username) : 0));

  function go(next: Tab) {
    void navigate({ to: "/connections/$username", params: { username }, search: { tab: next } });
  }

  function follow(person: Person) {
    if (!me) return void navigate({ to: "/login" });
    toggleFollow({ data: { userId: person.userId } })
      .then(() => getConnections({ data: { username, kind: tab } }).then(setPeople))
      .catch((error) => toast.error(fail(error)));
    setMenuFor(null);
  }

  function message(person: Person) {
    if (!me) return void navigate({ to: "/login" });
    openThread({ data: { username: person.username } })
      .then((res) => void navigate({ to: "/inbox/$id", params: { id: res.id } }))
      .catch((error) => toast.error(fail(error)));
  }

  function removePicked() {
    if (!me) return void navigate({ to: "/login" });
    Promise.all(picked.map((userId) => toggleFollow({ data: { userId } })))
      .then(() => getConnections({ data: { username, kind: tab } }).then(setPeople))
      .then(() => {
        setPicked([]);
        setManage(false);
        toast("Removed");
      })
      .catch((error) => toast.error(fail(error)));
  }

  return (
    <Shell bleed>
      <div className="flex h-full flex-col bg-bg text-fg">
        <header className="grid h-12 grid-cols-[2.75rem_1fr_2.75rem] items-center px-1">
          <button type="button" aria-label="Back" onClick={() => window.history.back()} className="grid h-11 w-11 place-items-center">
            <ChevronLeft />
          </button>
          <h1 className="truncate text-center text-lg font-bold">{username}</h1>
          <Link to="/find" aria-label="Find people" className="grid h-11 w-11 place-items-center">
            <UserPlus className="h-5 w-5" />
          </Link>
        </header>
        <div className="flex gap-4 overflow-x-auto px-4 text-sm">
          <TabButton label={`Following ${counts.following}`} active={tab === "following"} onClick={() => go("following")} />
          <TabButton label={`Followers ${counts.followers}`} active={tab === "followers"} onClick={() => go("followers")} />
          <TabButton label={`Friends ${counts.friends}`} active={tab === "friends"} onClick={() => go("friends")} />
          <TabButton label="Suggested" active={tab === "suggested"} onClick={() => go("suggested")} />
        </div>
        <label className="mx-4 mt-3 flex h-11 items-center gap-2 rounded-lg bg-elevated px-3 text-muted">
          <Search className="h-4 w-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted" />
        </label>
        {tab === "following" ? (
          <div className="mt-3 flex items-center justify-between px-4 text-sm font-semibold">
            <button type="button" onClick={() => setSort(sort === "default" ? "name" : "default")}>
              Sort by {sort === "default" ? "Default" : "Name"}
            </button>
            <button type="button" onClick={() => { setManage((on) => !on); setPicked([]); }}>
              {manage ? "Done" : "Manage"}
            </button>
          </div>
        ) : null}
        <ul className="mt-2 min-h-0 flex-1 overflow-y-auto pb-4">
          {loading ? <li className="px-4 py-6 text-sm text-muted">Loading…</li> : null}
          {!loading && shown.length === 0 ? <li className="px-4 py-10 text-center text-sm text-muted">No one in this list yet.</li> : null}
          {shown.map((person) => (
            <li key={person.userId} className="flex items-center gap-3 px-4 py-2.5">
              {manage ? (
                <input
                  type="checkbox"
                  checked={picked.includes(person.userId)}
                  onChange={() => setPicked((prev) => (prev.includes(person.userId) ? prev.filter((id) => id !== person.userId) : [...prev, person.userId]))}
                  aria-label={`Select ${person.username}`}
                />
              ) : null}
              <Link to="/u/$username" params={{ username: person.username }} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={person.displayName} url={person.avatarUrl} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{person.displayName}</span>
                  <span className="block truncate text-sm text-muted">
                    {person.newPosts > 0 ? `${person.newPosts} new post${person.newPosts === 1 ? "" : "s"}` : person.username}
                  </span>
                </span>
              </Link>
              {person.followStatus === "self" ? null : tab === "friends" ? (
                <button type="button" onClick={() => message(person)} className="h-9 shrink-0 rounded-full bg-elevated px-4 text-sm font-semibold">
                  Message
                </button>
              ) : (
                <RelButton person={person} onClick={() => follow(person)} />
              )}
              <button type="button" aria-label="More" onClick={() => setMenuFor(person)} className="grid h-9 w-9 place-items-center text-muted">
                <MoreHorizontal className="h-5 w-5" />
              </button>
            </li>
          ))}
        </ul>
        {manage && picked.length ? (
          <button type="button" onClick={removePicked} className="mx-4 mb-3 h-11 rounded-full bg-pop font-semibold text-white">
            Remove {picked.length}
          </button>
        ) : null}
        {menuFor ? (
          <div className="absolute inset-x-0 bottom-0 z-30 rounded-t-2xl border-t border-line bg-surface p-4">
            <p className="font-semibold">@{menuFor.username}</p>
            <button type="button" className="mt-3 h-11 w-full rounded-full bg-elevated font-semibold" onClick={() => follow(menuFor)}>
              {menuFor.followStatus === "active" ? "Unfollow" : "Follow"}
            </button>
            <button type="button" className="mt-2 h-11 w-full rounded-full bg-elevated font-semibold" onClick={() => message(menuFor)}>
              Message
            </button>
            <button
              type="button"
              className="mt-2 h-11 w-full rounded-full bg-elevated font-semibold text-danger"
              onClick={() => {
                if (!me) return void navigate({ to: "/login" });
                blockUser({ data: { userId: menuFor.userId } })
                  .then(() => {
                    toast("Blocked");
                    setPeople((prev) => prev.filter((person) => person.userId !== menuFor.userId));
                    setMenuFor(null);
                  })
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              Block
            </button>
            <button type="button" className="mt-2 h-10 w-full text-sm text-muted" onClick={() => setMenuFor(null)}>
              Close
            </button>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`h-10 shrink-0 border-b-2 font-semibold ${active ? "border-fg text-fg" : "border-transparent text-muted"}`}>
      {label}
    </button>
  );
}

function RelButton({ person, onClick }: { person: Person; onClick: () => void }) {
  const mutual = person.followStatus === "active" && person.followsYou;
  const followBack = person.followsYou && person.followStatus !== "active";
  const label = mutual ? "Friends" : person.followStatus === "active" ? "Following" : person.followStatus === "pending" ? "Requested" : followBack ? "Follow back" : "Follow";
  const hot = label === "Follow" || label === "Follow back";
  return (
    <button type="button" onClick={onClick} className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold ${hot ? "bg-pop text-white" : "bg-elevated text-fg"}`}>
      {label}
    </button>
  );
}
