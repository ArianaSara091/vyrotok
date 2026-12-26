import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Settings } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { listProfileViews, nudgeViewer, toggleFollow } from "@/lib/vyro/api";
import type { ViewerDTO } from "@/lib/vyro/types";

export const Route = createFileRoute("/views")({ component: Views });

function Views() {
  const { me, authPending } = useVyro();
  const navigate = useNavigate();
  const [items, setItems] = useState<ViewerDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    listProfileViews()
      .then(setItems)
      .catch((error) => toast.error(fail(error)))
      .finally(() => setLoading(false));
  }, [authPending, me, navigate]);

  function follow(person: ViewerDTO) {
    toggleFollow({ data: { userId: person.userId } })
      .then(() => listProfileViews().then(setItems))
      .catch((error) => toast.error(fail(error)));
  }

  function nudge(person: ViewerDTO) {
    nudgeViewer({ data: { userId: person.userId } })
      .then(() => {
        toast("Nudged");
        return listProfileViews().then(setItems);
      })
      .catch((error) => toast.error(fail(error)));
  }

  const fresh = items.filter((item) => item.timeLabel.endsWith("m") || item.timeLabel.endsWith("h") || item.timeLabel === "just now");
  const older = items.filter((item) => !fresh.includes(item));

  return (
    <Shell>
      <div className="mx-auto min-h-dvh w-full max-w-lg bg-paper-card">
        <header className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center px-2 pt-2">
          {me ? (
            <Link to="/u/$username" params={{ username: me.username }} aria-label="Back" className="grid h-11 w-11 place-items-center">
              <ChevronLeft />
            </Link>
          ) : (
            <Link to="/" aria-label="Back" className="grid h-11 w-11 place-items-center">
              <ChevronLeft />
            </Link>
          )}
          <h1 className="text-center text-lg font-bold">Profile views</h1>
          <Link to="/settings" aria-label="Settings" className="grid h-11 w-11 place-items-center"><Settings className="h-5 w-5" /></Link>
        </header>
        {loading ? <p className="px-4 py-6 text-sm text-ink-soft">Loading…</p> : null}
        {!loading && items.length === 0 ? <p className="px-6 py-16 text-center text-sm text-ink-soft">When someone opens your profile, they show up here.</p> : null}
        {fresh.length ? (
          <ul className="bg-mint">
            {fresh.map((person) => (
              <Person key={person.userId} person={person} onFollow={() => follow(person)} onNudge={() => nudge(person)} />
            ))}
          </ul>
        ) : null}
        <ul>
          {older.map((person) => (
            <Person key={person.userId} person={person} onFollow={() => follow(person)} onNudge={() => nudge(person)} />
          ))}
        </ul>
      </div>
    </Shell>
  );
}

function Person({ person, onFollow, onNudge }: { person: ViewerDTO; onFollow: () => void; onNudge: () => void }) {
  const following = person.followStatus === "active";
  const label = following ? (person.nudged ? "Nudged" : "Nudge") : person.followsYou ? "Follow back" : person.followStatus === "pending" ? "Requested" : "Follow";
  const pop = !following && person.followStatus !== "pending";
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Link to="/u/$username" params={{ username: person.username }}>
        <Avatar name={person.displayName} url={person.avatarUrl} />
      </Link>
      <Link to="/u/$username" params={{ username: person.username }} className="min-w-0 flex-1">
        <span className="block truncate font-bold">{person.displayName}</span>
        <span className="block truncate text-sm text-ink-soft">{person.note}</span>
      </Link>
      <button
        type="button"
        disabled={person.nudged && following}
        onClick={following ? onNudge : onFollow}
        className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold disabled:opacity-60 ${pop ? "bg-pop text-white" : "bg-chip text-ink"}`}
      >
        {label}
      </button>
    </li>
  );
}
