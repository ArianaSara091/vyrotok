import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, Crown, Flame, Rocket, Send, Zap } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { getLiveRoom, heartbeatLive, moderateLive, sendGift, sendLiveChat } from "@/lib/vyro/api";
import { LiveStage } from "@/components/vyro/live-cast";
import type { GiftKind, LiveCard, LiveMessage } from "@/lib/vyro/types";

export const Route = createFileRoute("/live/$id")({ component: Room });

const gifts: { id: GiftKind; label: string; points: number; icon: typeof Zap }[] = [
  { id: "spark", label: "Spark", points: 10, icon: Zap },
  { id: "flare", label: "Flare", points: 50, icon: Flame },
  { id: "comet", label: "Comet", points: 200, icon: Rocket },
  { id: "crown", label: "Crown", points: 500, icon: Crown },
];

function Room() {
  const { id } = Route.useParams();
  const { me } = useVyro();
  const navigate = useNavigate();
  const [live, setLive] = useState<LiveCard | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [host, setHost] = useState(false);
  const [kicked, setKicked] = useState(false);
  const [points, setPoints] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [body, setBody] = useState("");
  const [missing, setMissing] = useState(false);

  function pull() {
    getLiveRoom({ data: { id } })
      .then((res) => {
        if (!res.live) {
          setMissing(true);
          return;
        }
        setLive(res.live);
        setMessages(res.messages);
        setHost(res.youAreHost);
        setKicked(res.kicked);
        setPoints(res.points);
        setViewers(res.live.viewers);
      })
      .catch((error) => toast.error(fail(error)));
  }

  useEffect(() => {
    pull();
    const timer = window.setInterval(pull, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!me || kicked) return;
    const beat = () => {
      heartbeatLive({ data: { id } })
        .then((res) => {
          setKicked(res.kicked);
          setViewers(res.viewers);
        })
        .catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, 5000);
    return () => window.clearInterval(timer);
  }, [me, id, kicked]);

  if (missing) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-bold">Room not found</h1>
        <Link to="/live" className="mt-3 inline-flex text-accent">All rooms</Link>
      </Shell>
    );
  }

  return (
    <Shell bleed>
      <div className="grid h-full lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="relative min-h-0 bg-bg">
          <Link to="/live" aria-label="Back" className="absolute left-3 top-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-bg/50">
            <ChevronLeft />
          </Link>
          {live ? (
            <LiveStage liveId={id} meId={me?.userId ?? ""} host={host && !live.videoUrl} fallbackUrl={live.videoUrl} poster={live.posterUrl} />
          ) : (
            <p className="grid h-full place-items-center text-muted">Opening room…</p>
          )}
          {live ? (
            <div className="absolute bottom-4 left-4 right-4 z-20 flex items-end justify-between">
              <div>
                <p className="inline-flex rounded-full bg-danger px-2 py-1 text-xs font-bold">{live.status === "live" ? "LIVE" : "ENDED"} · {viewers}</p>
                <p className="mt-2 font-display text-2xl font-bold">{live.title}</p>
                <Link to="/u/$username" params={{ username: live.username }} className="text-sm">@{live.username}</Link>
              </div>
              {host && live.status === "live" ? (
                <button
                  type="button"
                  className="h-11 rounded-full bg-bg/70 px-4 text-sm"
                  onClick={() => moderateLive({ data: { liveId: id, action: "end", targetId: "" } }).then(pull).catch((error) => toast.error(fail(error)))}
                >
                  End room
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <aside className="flex min-h-64 flex-col border-t border-line bg-surface lg:border-l lg:border-t-0">
          <div className="border-b border-line px-4 py-3 text-sm text-muted">Chat · {points ? `${points} pts` : "sign in to chat"}</div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {kicked ? <p className="text-sm text-danger">You were removed from this room.</p> : null}
            {messages.map((message) => (
              <div key={message.id} className="flex items-start gap-2 text-sm">
                <Avatar name={message.displayName} url={message.avatarUrl} size="sm" />
                <p className="min-w-0 flex-1">
                  <span className="font-semibold">{message.username}</span> {message.body}
                </p>
                {host ? (
                  <button type="button" className="text-xs text-muted" onClick={() => moderateLive({ data: { liveId: id, action: "delete", targetId: message.id } }).then(pull)}>
                    Remove
                  </button>
                ) : null}
                {host && message.userId !== me?.userId ? (
                  <button type="button" className="text-xs text-danger" onClick={() => moderateLive({ data: { liveId: id, action: "kick", targetId: message.userId } }).then(pull)}>
                    Kick
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {me && !kicked && live?.status === "live" ? (
            <div className="border-t border-line p-3">
              {!host ? (
                <div className="mb-2 flex gap-2 overflow-x-auto">
                  {gifts.map((gift) => {
                    const Icon = gift.icon;
                    return (
                    <button
                      key={gift.id}
                      type="button"
                      className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-xs"
                      onClick={() => {
                        sendGift({ data: { id, gift: gift.id } })
                          .then((res) => {
                            setPoints(res.points);
                            pull();
                          })
                          .catch((error) => toast.error(fail(error)));
                      }}
                    >
                      <Icon className="h-3.5 w-3.5 text-accent" />
                      {gift.label} {gift.points}
                    </button>
                    );
                  })}
                </div>
              ) : null}
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const text = body.trim();
                  if (!text) return;
                  setBody("");
                  sendLiveChat({ data: { id, body: text } })
                    .then(pull)
                    .catch((error) => toast.error(fail(error)));
                }}
              >
                <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Say something" className="h-11 min-w-0 flex-1 rounded-full border border-line bg-elevated px-4 text-sm outline-none focus:border-accent" />
                <button type="submit" aria-label="Send" className="grid h-11 w-11 place-items-center rounded-full bg-accent text-accent-ink">
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          ) : (
            <div className="border-t border-line p-3">
              {!me ? (
                <button type="button" onClick={() => void navigate({ to: "/login" })} className="h-11 w-full rounded-full bg-accent font-semibold text-accent-ink">
                  Sign in to chat
                </button>
              ) : (
                <p className="text-sm text-muted">{live?.status === "ended" ? "This room has ended." : "Chat is closed."}</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </Shell>
  );
}
