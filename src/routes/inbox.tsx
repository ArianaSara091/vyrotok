import { useEffect, useState } from "react";
import { Outlet, createFileRoute, Link, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { Camera, ChevronDown, Inbox as InboxIcon, Search, UserRound, Zap } from "lucide-react";
import { Avatar } from "@/components/vyro/avatar";
import { Shell } from "@/components/vyro/shell";
import { useVyro } from "@/components/vyro/provider";
import { getExplore, getNotifications, listThreads, markInboxRead } from "@/lib/vyro/api";
import type { LiveCard, NoteDTO, PublicUser, ThreadPreview } from "@/lib/vyro/types";

export const Route = createFileRoute("/inbox")({ component: InboxLayout });

function InboxLayout() {
  const matchRoute = useMatchRoute();
  if (matchRoute({ to: "/inbox/$id" })) return <Outlet />;
  return <Inbox />;
}

function Inbox() {
  const { me, authPending, badges, refreshBadges } = useVyro();
  const navigate = useNavigate();
  const [items, setItems] = useState<ThreadPreview[]>([]);
  const [notes, setNotes] = useState<NoteDTO[]>([]);
  const [lives, setLives] = useState<LiveCard[]>([]);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [menu, setMenu] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    markInboxRead()
      .catch(() => undefined)
      .then(() => refreshBadges())
      .then(() => Promise.all([listThreads(), getNotifications().catch(() => [] as NoteDTO[]), getExplore().catch(() => null)]))
      .then(([threads, alerts, explore]) => {
        setItems(threads);
        setNotes(alerts);
        setLives(explore?.lives ?? []);
        setPeople((explore?.creators ?? []).filter((person) => person.userId !== me.userId).slice(0, 8));
      })
      .finally(() => setLoading(false));
  }, [authPending, me, navigate, refreshBadges]);

  const shown = filter === "unread" ? items.filter((thread) => thread.unread > 0) : items;
  const follows = notes.filter((note) => note.type === "follow" || note.type === "follow_request");
  const names = follows.slice(0, 2).map((note) => note.actorName).filter(Boolean);
  const extra = Math.max(0, follows.length - names.length);
  const activityLine = names.length ? `${names.join(", ")}${extra ? ` and ${extra} others` : ""}` : "New follows and likes land here";
  const system = notes.find((note) => note.type !== "follow" && note.type !== "follow_request");

  return (
    <Shell>
      <div className="px-4">
      <header className="flex items-center gap-2">
        <span className="w-11" />
        <div className="relative flex flex-1 justify-center">
          <button type="button" onClick={() => setMenu((open) => !open)} className="inline-flex items-center gap-1 text-lg font-bold text-ink">
            Inbox
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <ChevronDown className="h-4 w-4 text-ink-soft" />
          </button>
          {menu ? (
            <div className="absolute top-9 z-10 w-36 overflow-hidden rounded-xl border border-white/10 bg-paper-card py-1 text-sm shadow-lg">
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-chip" onClick={() => { setFilter("all"); setMenu(false); }}>
                All
              </button>
              <button type="button" className="block w-full px-3 py-2 text-left hover:bg-chip" onClick={() => { setFilter("unread"); setMenu(false); }}>
                Unread
              </button>
            </div>
          ) : null}
        </div>
        <Link to="/search" aria-label="Search" className="grid h-11 w-11 place-items-center text-ink">
          <Search className="h-5 w-5" />
        </Link>
      </header>

      <div className="no-scrollbar -mx-4 mt-2 flex gap-4 overflow-x-auto px-4 pb-2">
        <Link to="/upload" className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
          <span className="relative">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-chip text-ink-soft">
              <UserRound className="h-8 w-8" />
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 grid h-6 w-6 place-items-center rounded-full bg-sky-500 text-white">
              <span className="text-lg leading-none">+</span>
            </span>
          </span>
          <span className="text-xs text-ink">Create</span>
        </Link>
        {lives.map((live) => (
          <Link key={live.id} to="/live/$id" params={{ id: live.id }} className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
            <span className="rounded-full bg-gradient-to-tr from-sky-400 via-fuchsia-500 to-emerald-300 p-[2px]">
              <span className="block rounded-full bg-paper p-[2px]">
                <Avatar name={live.displayName} url={live.avatarUrl} size="story" />
              </span>
            </span>
            <span className="w-full truncate text-xs text-ink">{live.username}</span>
          </Link>
        ))}
        {people.map((person) => (
          <Link key={person.userId} to="/u/$username" params={{ username: person.username }} className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
            <span className="rounded-full bg-gradient-to-tr from-sky-400 to-emerald-300 p-[2px]">
              <span className="block rounded-full bg-paper p-[2px]">
                <Avatar name={person.displayName} url={person.avatarUrl} size="story" />
              </span>
            </span>
            <span className="w-full truncate text-xs text-ink">{person.username}</span>
          </Link>
        ))}
      </div>

      <Link to="/notifications" className="mt-3 flex items-center gap-3 py-2">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-pop text-white">
          <Zap className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">Activity & new followers</span>
          <span className="block truncate text-sm text-ink-soft">{activityLine}</span>
        </span>
        {badges.notifications > 0 ? <span className="grid h-6 min-w-6 place-items-center rounded-full bg-pop px-1.5 text-xs font-bold text-white">{badges.notifications > 99 ? "99+" : badges.notifications}</span> : null}
      </Link>

      <Link to="/notifications" className="flex items-center gap-3 py-2">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-[#1c2430] text-white">
          <InboxIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">System notifications</span>
          <span className="block truncate text-sm text-ink-soft">
            {system ? `${system.body} · ${system.timeLabel}` : "VYRO: You're in. Alerts show up here."}
          </span>
        </span>
        {system && !system.isRead ? <span className="h-2 w-2 rounded-full bg-pop" /> : null}
      </Link>

      {loading ? <p className="mt-4 text-sm text-ink-soft">Loading messages…</p> : null}
      {!loading && shown.length === 0 ? <p className="mt-6 text-sm text-ink-soft">{filter === "unread" ? "No unread messages." : "No threads yet. Open a profile and tap Message."}</p> : null}
      <ul className="mt-2">
        {shown.map((thread) => (
          <li key={thread.id}>
            <div className="flex items-center gap-3 py-2.5">
              <Link to="/inbox/$id" params={{ id: thread.id }} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={thread.displayName} url={thread.avatarUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{thread.displayName}</span>
                  <span className="block truncate text-sm text-ink-soft">
                    {thread.lastBody}
                    {thread.timeLabel ? ` · ${thread.timeLabel}` : ""}
                  </span>
                </span>
              </Link>
              {thread.unread > 0 ? (
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-pop px-1.5 text-xs font-bold text-white">{thread.unread > 99 ? "99+" : thread.unread}</span>
              ) : (
                <Link to="/inbox/$id" params={{ id: thread.id }} aria-label={`Open chat with ${thread.displayName}`} className="grid h-11 w-11 place-items-center text-ink-soft">
                  <Camera className="h-5 w-5" />
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      </div>
    </Shell>
  );
}
