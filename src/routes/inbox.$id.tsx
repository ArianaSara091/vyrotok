import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BellOff, Camera, ChevronLeft, Image as ImageIcon, MoreHorizontal, Phone, Pin, Search, Send, UserRound, Users, Wallpaper } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { pingCalls } from "@/components/vyro/audio-call";
import { createCollection, getThread, reportContent, sendMessage, setChatBubble, setChatPrefs, startCall } from "@/lib/vyro/api";
import { imageToDataUrl } from "@/lib/vyro/media";
import type { MessageDTO, PublicUser } from "@/lib/vyro/types";

export const Route = createFileRoute("/inbox/$id")({ component: Thread });

type Prefs = { muted: boolean; muteCalls: boolean; pinned: boolean; wallpaper: string };
type Panel = "chat" | "info" | "search" | "bubbles";

const BUBBLES = [
  { id: "default", label: "Default", cls: "bg-accent text-accent-ink" },
  { id: "sky", label: "Sky", cls: "bg-sky-500 text-white" },
  { id: "rose", label: "Rose", cls: "bg-rose-500 text-white" },
  { id: "mint", label: "Mint", cls: "bg-emerald-400 text-black" },
  { id: "ink", label: "Ink", cls: "bg-white text-black" },
];

const WALLS: Record<string, string> = {
  "": "bg-bg",
  dusk: "bg-gradient-to-b from-zinc-900 to-slate-800",
  ink: "bg-black",
  mint: "bg-gradient-to-b from-zinc-900 to-emerald-950",
};

function bubbleClass(id: string) {
  return BUBBLES.find((item) => item.id === id)?.cls ?? BUBBLES[0].cls;
}

function Thread() {
  const { id } = Route.useParams();
  const { me, authPending, refreshBadges } = useVyro();
  const navigate = useNavigate();
  const photoRef = useRef<HTMLInputElement>(null);
  const [other, setOther] = useState<PublicUser | null>(null);
  const [following, setFollowing] = useState(0);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [prefs, setPrefs] = useState<Prefs>({ muted: false, muteCalls: false, pinned: false, wallpaper: "" });
  const [bubble, setBubble] = useState("default");
  const [collections, setCollections] = useState<{ id: string; title: string }[]>([]);
  const [body, setBody] = useState("");
  const [panel, setPanel] = useState<Panel>("chat");
  const [infoTab, setInfoTab] = useState<"links" | "photos" | "collections">("links");
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);

  function load() {
    getThread({ data: { id } })
      .then((res) => {
        setOther(res.other);
        setFollowing(res.following ?? 0);
        setMessages(res.messages);
        if (res.prefs) setPrefs(res.prefs);
        if (res.bubble) setBubble(res.bubble);
        setCollections(res.collections ?? []);
        refreshBadges();
      })
      .catch((error) => toast.error(fail(error)))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authPending, me, id]);

  async function send(event?: FormEvent, extra?: { kind: "image"; attachment: string }) {
    event?.preventDefault();
    const text = body.trim();
    if (!extra && !text) return;
    setBody("");
    try {
      await sendMessage({ data: { id, body: text, kind: extra?.kind ?? "text", attachment: extra?.attachment ?? "" } });
      load();
    } catch (error) {
      toast.error(fail(error));
      if (!extra) setBody(text);
    }
  }

  function pref(next: Partial<Prefs>) {
    const merged = { ...prefs, ...next };
    setPrefs(merged);
    setChatPrefs({ data: { id, ...next } })
      .catch((error) => toast.error(fail(error)));
  }

  const shown = query.trim()
    ? messages.filter((message) => message.body.toLowerCase().includes(query.trim().toLowerCase()))
    : messages;
  const photos = messages.filter((message) => message.kind === "image" && message.attachment.startsWith("data:image/"));
  const links = messages.filter((message) => /https?:\/\/|\/v\//.test(message.body));

  return (
    <Shell bleed>
      <div className={`flex h-full flex-col text-fg ${WALLS[prefs.wallpaper] ?? "bg-bg"}`}>
        <div className="flex h-14 shrink-0 items-center gap-2 px-1">
          <button type="button" aria-label="Back" onClick={() => (panel === "chat" ? navigate({ to: "/inbox" }) : setPanel("chat"))} className="grid h-11 w-11 place-items-center">
            <ChevronLeft className="h-5 w-5" />
          </button>
          {panel === "search" ? (
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this chat" className="h-10 min-w-0 flex-1 rounded-full bg-surface px-4 outline-none" />
          ) : other ? (
            <button type="button" onClick={() => setPanel("info")} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <Avatar name={other.displayName} url={other.avatarUrl} size="sm" />
              <span className="truncate font-semibold">{other.displayName}</span>
            </button>
          ) : (
            <p className="font-semibold">Message</p>
          )}
          <button
            type="button"
            aria-label="Audio call"
            className="grid h-11 w-11 place-items-center"
            onClick={() => {
              startCall({ data: { id } })
                .then(() => pingCalls())
                .catch((error) => toast.error(fail(error)));
            }}
          >
            <Phone className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Chat details" onClick={() => setPanel(panel === "info" ? "chat" : "info")} className="grid h-11 w-11 place-items-center">
            <MoreHorizontal className="h-5 w-5" />
          </button>
        </div>

        {panel === "info" && other ? (
          <div className="min-h-0 flex-1 overflow-y-auto pb-6">
            <div className="grid place-items-center gap-2 px-4 pt-4">
              <Avatar name={other.displayName} url={other.avatarUrl} size="xl" />
              <p className="text-lg font-semibold">{other.displayName}</p>
              <div className="mt-2 grid w-full grid-cols-3 gap-2 text-center text-xs">
                <button type="button" className="grid place-items-center gap-1" onClick={() => toast("Group chats aren't available yet.")}>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-surface"><Users className="h-5 w-5" /></span>
                  Create group
                </button>
                <Link to="/u/$username" params={{ username: other.username }} className="grid place-items-center gap-1">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-surface"><UserRound className="h-5 w-5" /></span>
                  View profile
                </Link>
                <button type="button" className="grid place-items-center gap-1" onClick={() => setPanel("search")}>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-surface"><Search className="h-5 w-5" /></span>
                  Search
                </button>
              </div>
            </div>
            <div className="mt-6">
              <Row icon={<span className="text-lg">●</span>} label="Chat bubble" onClick={() => setPanel("bubbles")} />
              <div className="flex items-center gap-3 px-4 py-3">
                <Wallpaper className="h-5 w-5" />
                <span className="font-semibold">Wallpaper</span>
                <span className="ml-auto flex gap-2">
                  {["", "dusk", "ink", "mint"].map((key) => (
                    <button key={key || "none"} type="button" aria-label={key || "Default wallpaper"} onClick={() => pref({ wallpaper: key })} className={`h-7 w-7 rounded-full border ${prefs.wallpaper === key ? "border-white" : "border-transparent"} ${key === "" ? "bg-zinc-700" : key === "dusk" ? "bg-slate-500" : key === "ink" ? "bg-black" : "bg-emerald-700"}`} />
                  ))}
                </span>
              </div>
              <Row icon={<BellOff className="h-5 w-5" />} label="Alert tone" hint="Phone default" />
              <Toggle icon={<BellOff className="h-5 w-5" />} label="Mute messages" on={prefs.muted} onClick={() => pref({ muted: !prefs.muted })} />
              <Toggle icon={<Phone className="h-5 w-5" />} label="Mute calls" on={prefs.muteCalls} onClick={() => pref({ muteCalls: !prefs.muteCalls })} />
              <Toggle icon={<Pin className="h-5 w-5" />} label="Pin to top" on={prefs.pinned} onClick={() => pref({ pinned: !prefs.pinned })} />
              <form
                className="flex gap-2 px-4 py-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  reportContent({ data: { targetType: "user", targetId: other.userId, reason: reason || "Reported from chat" } })
                    .then(() => { toast("Report sent"); setReason(""); })
                    .catch((error) => toast.error(fail(error)));
                }}
              >
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Report this chat" className="h-11 min-w-0 flex-1 rounded-full bg-surface px-4 outline-none" />
                <button type="submit" className="h-11 rounded-full bg-surface px-4 text-sm font-semibold">Send</button>
              </form>
            </div>
            <div className="mt-4 grid grid-cols-3 border-t border-line text-center text-xs">
              <button type="button" onClick={() => setInfoTab("links")} className={`py-3 ${infoTab === "links" ? "border-b-2 border-white font-semibold" : "text-muted"}`}>Links</button>
              <button type="button" onClick={() => setInfoTab("photos")} className={`py-3 ${infoTab === "photos" ? "border-b-2 border-white font-semibold" : "text-muted"}`}>Photos</button>
              <button type="button" onClick={() => setInfoTab("collections")} className={`py-3 ${infoTab === "collections" ? "border-b-2 border-white font-semibold" : "text-muted"}`}>Collections</button>
            </div>
            {infoTab === "photos" ? (
              photos.length ? (
                <div className="grid grid-cols-3 gap-1 p-1">
                  {photos.map((message) => <img key={message.id} src={message.attachment} alt="" className="aspect-square w-full object-cover" />)}
                </div>
              ) : <Empty text="Photos and videos will appear here" />
            ) : null}
            {infoTab === "links" ? (
              links.length ? (
                <ul className="px-4 py-2 text-sm">
                  {links.map((message) => <li key={message.id} className="truncate py-2 text-muted">{message.body}</li>)}
                </ul>
              ) : <Empty text="Shared links will appear here" />
            ) : null}
            {infoTab === "collections" ? (
              <div className="px-4 py-6 text-center">
                {collections.length === 0 ? <Empty text="Create shared collections. Add a name and both of you can see it in this chat." /> : null}
                <ul className="mb-4 text-left">
                  {collections.map((item) => <li key={item.id} className="border-b border-line py-3 font-semibold">{item.title}</li>)}
                </ul>
                <form
                  className="flex justify-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    createCollection({ data: { id, title } })
                      .then(() => { setTitle(""); load(); })
                      .catch((error) => toast.error(fail(error)));
                  }}
                >
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Collection name" className="h-11 rounded-full bg-surface px-4 outline-none" />
                  <button type="submit" className="h-11 rounded-lg bg-surface px-4 font-semibold">+ Create</button>
                </form>
              </div>
            ) : null}
          </div>
        ) : null}

        {panel === "bubbles" ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <p className="text-lg font-bold">Select bubble style</p>
            <p className="mt-1 text-sm text-muted">The bubble applies to all chats. It only changes messages you send after saving.</p>
            <div className={`mt-4 max-w-xs rounded-2xl px-4 py-3 text-sm ${bubbleClass(bubble)}`}>Did you know you can change your bubble style?</div>
            <div className="mt-6 grid grid-cols-3 gap-4">
              {BUBBLES.map((item) => (
                <button key={item.id} type="button" onClick={() => setBubble(item.id)} className="grid place-items-center gap-2">
                  <span className={`h-10 w-16 rounded-full ${item.cls} ${bubble === item.id ? "ring-2 ring-white" : ""}`} />
                  <span className="text-sm font-semibold">{item.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="mt-6 h-11 rounded-full bg-accent px-5 font-semibold text-accent-ink"
              onClick={() => {
                setChatBubble({ data: { bubble } })
                  .then(() => { toast("Saved"); setPanel("info"); })
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              Save
            </button>
          </div>
        ) : null}

        {panel === "chat" || panel === "search" ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
              {other && panel === "chat" ? (
                <div className="grid place-items-center gap-1 py-6 text-center">
                  <Avatar name={other.displayName} url={other.avatarUrl} size="xl" />
                  <p className="mt-2 font-semibold">{other.displayName}</p>
                  <p className="text-sm text-muted">{following} following · {other.followers} followers</p>
                </div>
              ) : null}
              {loading ? <p className="text-sm text-muted">Opening thread…</p> : null}
              {shown.map((message, index) => {
                const previous = shown[index - 1];
                const stamp = message.createdAt && (!previous || Date.parse(message.createdAt) - Date.parse(previous.createdAt) > 1000 * 60 * 30);
                const shared = message.body.match(/https?:\/\/\S+|\/v\/[A-Za-z0-9-]+/)?.[0];
                return (
                  <div key={message.id}>
                    {stamp ? <p className="py-2 text-center text-xs text-muted">{new Date(message.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p> : null}
                    <div className={`max-w-[78%] ${message.mine ? "ml-auto" : ""}`}>
                      {shared ? <p className={`mb-1 text-xs text-muted ${message.mine ? "text-right" : ""}`}>Shared as a link</p> : null}
                      {message.kind === "image" && message.attachment ? (
                        <img src={message.attachment} alt="" className="max-h-64 rounded-2xl object-cover" />
                      ) : (
                        <p className={`rounded-2xl px-3 py-2 text-sm ${message.mine ? bubbleClass(message.bubble) : "bg-surface text-fg"}`}>{message.body}</p>
                      )}
                    </div>
                  </div>
                );
              })}
              {!loading && shown.length === 0 ? <p className="text-sm text-muted">{panel === "search" ? "No messages match." : "No messages yet."}</p> : null}
            </div>
            <form onSubmit={(event) => void send(event)} className="safe-bottom flex shrink-0 items-center gap-2 px-3 py-2">
              <button type="button" aria-label="Camera" onClick={() => photoRef.current?.click()} className="grid h-10 w-10 place-items-center">
                <Camera className="h-5 w-5" />
              </button>
              <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message..." className="h-11 min-w-0 flex-1 rounded-full bg-surface px-4 outline-none" />
              <button type="button" aria-label="Photo" onClick={() => photoRef.current?.click()} className="grid h-10 w-10 place-items-center">
                <ImageIcon className="h-5 w-5" />
              </button>
              <button type="submit" aria-label="Send" className="grid h-10 w-10 place-items-center rounded-full bg-accent text-accent-ink">
                <Send className="h-4 w-4" />
              </button>
            </form>
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                imageToDataUrl(file, 720, 720)
                  .then((attachment) => send(undefined, { kind: "image", attachment }))
                  .catch((error) => toast.error(fail(error)));
              }}
            />
          </>
        ) : null}
      </div>
    </Shell>
  );
}

function Row({ icon, label, hint, onClick }: { icon: ReactNode; label: string; hint?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left">
      {icon}
      <span className="font-semibold">{label}</span>
      {hint ? <span className="ml-auto text-sm text-muted">{hint}</span> : null}
    </button>
  );
}

function Toggle({ icon, label, on, onClick }: { icon: ReactNode; label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left">
      {icon}
      <span className="font-semibold">{label}</span>
      <span className={`ml-auto h-7 w-12 rounded-full p-1 ${on ? "bg-accent" : "bg-zinc-600"}`}>
        <span className={`block h-5 w-5 rounded-full bg-white transition ${on ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-8 py-8 text-center text-sm text-muted">{text}</p>;
}
