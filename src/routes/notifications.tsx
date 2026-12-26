import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Settings } from "lucide-react";
import { Shell } from "@/components/vyro/shell";
import { useVyro } from "@/components/vyro/provider";
import { getNotifications, markNotificationsRead } from "@/lib/vyro/api";
import type { NoteDTO } from "@/lib/vyro/types";

export const Route = createFileRoute("/notifications")({ component: Notifications });

type Filter = "all" | "activity" | "account" | "live";

function bucket(type: string): Filter {
  if (type === "live" || type === "gift") return "live";
  if (type === "system") return "account";
  return "activity";
}

function href(note: NoteDTO): { to: "/v/$id"; params: { id: string } } | { to: "/u/$username"; params: { username: string } } | { to: "/live/$id"; params: { id: string } } | { to: "/inbox/$id"; params: { id: string } } | { to: "/" } {
  if (note.type === "follow" || note.type === "follow_request" || note.type === "nudge") {
    return note.actorUsername ? { to: "/u/$username", params: { username: note.actorUsername } } : { to: "/" };
  }
  if (note.type === "live" || note.type === "gift") return { to: "/live/$id", params: { id: note.entityId } };
  if (note.type === "message") return { to: "/inbox/$id", params: { id: note.entityId } };
  if (note.entityId) return { to: "/v/$id", params: { id: note.entityId } };
  return { to: "/" };
}

function Notifications() {
  const { me, authPending, refreshBadges } = useVyro();
  const navigate = useNavigate();
  const [items, setItems] = useState<NoteDTO[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    getNotifications()
      .then(async (notes) => {
        setItems(notes);
        await markNotificationsRead();
        refreshBadges();
      })
      .finally(() => setLoading(false));
  }, [authPending, me, navigate, refreshBadges]);

  const shown = items.filter((note) => filter === "all" || bucket(note.type) === filter);

  return (
    <Shell bleed>
      <div className="flex h-full flex-col bg-bg text-fg">
        <header className="grid h-12 grid-cols-[2.75rem_1fr_2.75rem] items-center px-1">
          <button type="button" aria-label="Back" onClick={() => window.history.back()} className="grid h-11 w-11 place-items-center">
            <ChevronLeft />
          </button>
          <h1 className="text-center text-lg font-bold">System notifications</h1>
          <Link to="/settings" aria-label="Settings" className="grid h-11 w-11 place-items-center">
            <Settings className="h-5 w-5" />
          </Link>
        </header>
        <div className="flex gap-2 overflow-x-auto px-4 pb-2">
          {(
            [
              ["all", "All"],
              ["activity", "Activity"],
              ["account", "Account updates"],
              ["live", "LIVE"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} className={`h-8 shrink-0 rounded-full px-3 text-sm font-semibold ${filter === id ? "bg-accent text-accent-ink" : "bg-elevated text-muted"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4">
          {loading ? <p className="text-sm text-muted">Loading…</p> : null}
          {!loading && shown.length === 0 ? <p className="py-10 text-center text-sm text-muted">Nothing in this filter yet.</p> : null}
          {shown.map((note) => (
            <article key={note.id} className="rounded-2xl border border-line bg-surface p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-elevated text-xs">{(note.actorName || "V").slice(0, 1)}</span>
                {note.actorName || "VyroTok"} · {bucket(note.type) === "live" ? "LIVE" : bucket(note.type) === "account" ? "Account" : "Activity"}
                {!note.isRead ? <span className="h-2 w-2 rounded-full bg-pop" /> : null}
              </p>
              <p className="mt-3 text-base font-semibold leading-snug">{note.body}</p>
              <div className="mt-3 flex items-center justify-between text-sm text-muted">
                <Link {...href(note)} className="font-semibold text-fg">
                  View more
                </Link>
                <span>{note.timeLabel}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </Shell>
  );
}
