import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Camera, FlipHorizontal, Monitor, Radio, Settings, Share2, Sparkles, Users, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { LOOKS, holdStream, lookCss, setTorch, withLook, type LookId } from "@/lib/vyro/capture";
import { getConnections, listLives, startLive } from "@/lib/vyro/api";
import type { LiveCard, PublicUser } from "@/lib/vyro/types";

const GAMES = ["Just chatting", "Action", "Racing", "Sports", "Puzzle", "Other"];
type Lane = "camera" | "gaming" | "studio";

export function LiveSetup() {
  const { me } = useVyro();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handed = useRef(false);
  const [lane, setLane] = useState<Lane>("camera");
  const [title, setTitle] = useState("");
  const [game, setGame] = useState(GAMES[0]);
  const [look, setLook] = useState<LookId>("none");
  const [enhance, setEnhance] = useState(false);
  const [panel, setPanel] = useState<null | "effects" | "settings" | "service" | "design" | "fans" | "interact" | "center" | "studio" | "tips">(null);
  const [practice, setPractice] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [rooms, setRooms] = useState<LiveCard[]>([]);
  const [fans, setFans] = useState<PublicUser[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const filter = lookCss(look, enhance);

  useEffect(() => {
    void openCamera();
    listLives().then(setRooms).catch(() => undefined);
    return () => {
      if (!handed.current) streamRef.current?.getTracks().forEach((track) => track.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!practice) return;
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [practice]);

  async function openCamera(deviceId?: string) {
    try {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const media = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user", width: { ideal: 720 }, height: { ideal: 1280 } },
      });
      streamRef.current = media;
      setError("");
      const node = videoRef.current;
      if (node) {
        node.srcObject = media;
        node.muted = true;
        void node.play().catch(() => undefined);
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((item) => item.kind === "videoinput"));
    } catch {
      setError("Camera and microphone permission is required before you can go LIVE.");
    }
  }

  async function shareScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error("This phone cannot share its screen from the browser. iOS needs a native app for that. Desktop Chrome and Android can.");
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const mic = streamRef.current?.getAudioTracks()[0];
      if (mic) display.addTrack(mic);
      streamRef.current?.getVideoTracks().forEach((track) => track.stop());
      streamRef.current = display;
      const node = videoRef.current;
      if (node) {
        node.srcObject = display;
        void node.play().catch(() => undefined);
      }
      display.getVideoTracks()[0].addEventListener("ended", () => {
        toast("Screen share stopped.");
        void openCamera();
      });
      toast("Screen share is on. Viewers see it after Go LIVE.");
    } catch {
      toast.error("Screen share was blocked or cancelled.");
    }
  }

  async function flip() {
    const current = streamRef.current?.getVideoTracks()[0];
    const mode = current?.getSettings().facingMode === "environment" ? "user" : "environment";
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: mode } });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = media;
      if (videoRef.current) videoRef.current.srcObject = media;
    } catch (err) {
      toast.error(fail(err));
    }
  }

  function toggleMic() {
    const tracks = streamRef.current?.getAudioTracks() ?? [];
    if (!tracks.length) {
      toast.error("No microphone on this stream.");
      return;
    }
    const next = !micOn;
    tracks.forEach((track) => {
      track.enabled = next;
    });
    setMicOn(next);
  }

  async function goLive() {
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    if (lane === "studio") {
      setPanel("studio");
      return;
    }
    const name = title.trim();
    if (name.length < 2) {
      toast.error("Add a title first.");
      return;
    }
    if (!streamRef.current) {
      toast.error(error || "Camera is not open.");
      return;
    }
    setBusy(true);
    try {
      const full = lane === "gaming" ? `${game}: ${name}` : name;
      const res = await startLive({ data: { title: full, videoId: "" } });
      handed.current = true;
      holdStream(withLook(streamRef.current, filter));
      sessionStorage.setItem("vyro-broadcast", res.id);
      void navigate({ to: "/live/$id", params: { id: res.id } });
    } catch (err) {
      toast.error(fail(err));
      setBusy(false);
    }
  }

  function loadFans() {
    if (!me) return void navigate({ to: "/login" });
    getConnections({ data: { username: me.username, kind: "followers" } })
      .then(setFans)
      .catch((err) => toast.error(fail(err)));
    setPanel("fans");
  }

  async function share() {
    const url = window.location.origin;
    if (navigator.share) {
      try {
        await navigator.share({ title: "VyroTok LIVE", url });
        return;
      } catch {
        return;
      }
    }
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  }

  return (
    <Shell bleed>
      <div className="relative h-full overflow-hidden bg-black text-white">
        <video ref={videoRef} muted playsInline className="pointer-events-none h-full w-full object-cover" style={{ filter }} />
        {error ? <p className="absolute inset-x-6 top-24 z-20 text-center text-sm text-white/80">{error}</p> : null}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Link to="/" aria-label="Close" className="grid h-11 w-11 place-items-center"><X /></Link>
          <button type="button" onClick={() => { listLives().then(setRooms).catch(() => undefined); setPanel("center"); }} className="rounded-full bg-white/15 px-3 py-2 text-sm font-semibold">
            LIVE Center
          </button>
        </div>
        {!practice ? (
          <button type="button" onClick={() => setPractice(true)} className="absolute left-3 right-3 top-16 z-20 rounded-2xl bg-black/55 p-3 text-left backdrop-blur">
            <p className="text-sm font-semibold">Warm up for your LIVE</p>
            <p className="text-xs text-white/70">Practice privately before you go LIVE. Nothing is published.</p>
            <span className="mt-2 inline-flex h-8 items-center rounded-full bg-white px-3 text-xs font-bold text-black">Practice Now</span>
          </button>
        ) : (
          <div className="absolute left-3 right-3 top-16 z-20 rounded-2xl bg-black/70 p-3">
            <p className="text-sm font-semibold">Private practice · {seconds}s</p>
            <p className="text-xs text-white/70">Only this phone can see the camera. Viewers are not connected.</p>
            <button type="button" className="mt-2 text-sm font-semibold text-pop" onClick={() => setPractice(false)}>Stop practice</button>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black via-black/80 to-transparent px-3 pb-3 pt-10">
          <div className="mb-3 flex gap-3 overflow-x-auto text-[10px] font-semibold">
            <Mini icon={<FlipHorizontal className="h-5 w-5" />} label="Flip" onClick={() => void flip()} />
            <Mini icon={<Sparkles className="h-5 w-5" />} label="Enhance" onClick={() => setEnhance((on) => !on)} />
            <Mini icon={<Wand2 className="h-5 w-5" />} label="Effects" onClick={() => setPanel("effects")} />
            <Mini icon={<Settings className="h-5 w-5" />} label="Settings" onClick={() => setPanel("settings")} />
            <Mini icon={<Radio className="h-5 w-5" />} label="Service+" onClick={() => setPanel("service")} />
            <Mini icon={<span className="text-sm font-black">Aa</span>} label="Design" onClick={() => setPanel("design")} />
            <Mini icon={<Users className="h-5 w-5" />} label="Fan Club" onClick={loadFans} />
            <Mini icon={<Camera className="h-5 w-5" />} label="Interact" onClick={() => setPanel("interact")} />
            <Mini icon={<Share2 className="h-5 w-5" />} label="Share" onClick={() => void share()} />
          </div>
          <div className="flex items-center gap-2">
            <Avatar name={me?.displayName || "You"} url={me?.avatarUrl} size="sm" />
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a title" className="h-11 min-w-0 flex-1 rounded-xl bg-white/10 px-3 text-sm outline-none" />
          </div>
          {lane === "gaming" ? (
            <label className="mt-2 block text-xs text-white/70">
              Game
              <select value={game} onChange={(e) => setGame(e.target.value)} className="mt-1 h-10 w-full rounded-xl bg-white/10 px-3 text-sm text-white">
                {GAMES.map((item) => <option key={item} className="text-black">{item}</option>)}
              </select>
            </label>
          ) : null}
          <button type="button" disabled={busy} onClick={() => void goLive()} className="mt-2 h-12 w-full rounded-full bg-pop text-base font-bold disabled:opacity-60">
            {busy ? "Starting…" : "Go LIVE"}
          </button>
          <div className="mt-2 grid grid-cols-3 gap-1 text-center text-[11px] font-semibold">
            <button type="button" className={lane === "camera" ? "rounded-lg bg-white/15 py-2" : "py-2 text-white/55"} onClick={() => { setLane("camera"); void openCamera(); }}>Device camera</button>
            <button type="button" className={lane === "gaming" ? "rounded-lg bg-white/15 py-2" : "py-2 text-white/55"} onClick={() => { setLane("gaming"); setPanel("tips"); }}>Mobile gaming</button>
            <button type="button" className={lane === "studio" ? "rounded-lg bg-white/15 py-2" : "py-2 text-white/55"} onClick={() => { setLane("studio"); setPanel("studio"); }}>LIVE Studio</button>
          </div>
        </div>

        {panel ? (
          <div className="absolute inset-x-0 bottom-0 z-30 max-h-[70%] overflow-y-auto rounded-t-2xl bg-[#141418] p-4">
            {panel === "effects" ? (
              <div className="flex flex-wrap gap-2">
                {LOOKS.map((item) => (
                  <button key={item.id} type="button" onClick={() => setLook(item.id)} className={`h-10 rounded-full px-4 text-sm font-semibold ${look === item.id ? "bg-white text-black" : "bg-white/10"}`}>{item.label}</button>
                ))}
              </div>
            ) : null}
            {panel === "settings" ? (
              <div className="space-y-3 text-sm">
                <button type="button" onClick={toggleMic} className="h-11 w-full rounded-full bg-white/10">{micOn ? "Mute microphone" : "Unmute microphone"}</button>
                <button type="button" onClick={() => setTorch(streamRef.current, true).catch((err) => toast.error(fail(err)))} className="h-11 w-full rounded-full bg-white/10">Flash, if the camera has it</button>
                <p className="text-white/60">Cameras</p>
                {devices.map((device) => (
                  <button key={device.deviceId} type="button" onClick={() => void openCamera(device.deviceId)} className="block h-10 w-full truncate rounded-lg bg-white/5 px-3 text-left">
                    {device.label || "Camera"}
                  </button>
                ))}
                <button type="button" onClick={() => void shareScreen()} className="h-11 w-full rounded-full bg-white/10">Share screen</button>
              </div>
            ) : null}
            {panel === "service" ? (
              <p className="text-sm text-white/80">Viewers can send Spark (10), Flare (50), Comet (200) or Crown (500) points once the room is open. Points move only if they have them.</p>
            ) : null}
            {panel === "design" ? (
              <p className="text-sm text-white/80">The title is the name of the room. Effects and Enhance change the picture this camera sends.</p>
            ) : null}
            {panel === "fans" ? (
              <div>
                <p className="font-semibold">Fan Club</p>
                <p className="mt-1 text-sm text-white/60">Followers are notified when you go LIVE.</p>
                {fans.length === 0 ? <p className="mt-3 text-sm text-white/60">No followers yet.</p> : null}
                <ul className="mt-3 space-y-2">
                  {fans.map((fan) => (
                    <li key={fan.userId} className="flex items-center gap-2 text-sm">
                      <Avatar name={fan.displayName} url={fan.avatarUrl} size="sm" /> @{fan.username}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {panel === "interact" ? (
              <p className="text-sm text-white/80">After Go LIVE, viewers chat and send gifts. You can delete a message or remove someone from the room.</p>
            ) : null}
            {panel === "center" ? (
              <div>
                <p className="font-semibold">LIVE Center</p>
                {rooms.length === 0 ? <p className="mt-2 text-sm text-white/60">Nobody is live.</p> : null}
                <ul className="mt-3 space-y-2">
                  {rooms.map((room) => (
                    <li key={room.id}>
                      <Link to="/live/$id" params={{ id: room.id }} className="block rounded-xl bg-white/5 px-3 py-2">
                        <span className="font-semibold">{room.title}</span>
                        <span className="block text-xs text-white/60">@{room.username} · {room.viewers} watching</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {panel === "tips" ? (
              <div className="space-y-3 text-sm text-white/80">
                <p className="font-semibold text-white">How to go LIVE with a game</p>
                <p>Pick a game, then share the screen. The browser asks which window to send. iPhone Safari cannot broadcast the screen from a site. This button says so instead of pretending.</p>
                <button type="button" onClick={() => void shareScreen()} className="h-11 w-full rounded-full bg-pop font-semibold text-white">Share screen</button>
                <button type="button" onClick={() => {
                  const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
                  if (!orientation?.lock) {
                    toast.error("This browser will not rotate the page. Turn the phone yourself.");
                    return;
                  }
                  void orientation.lock("landscape").catch(() => toast.error("Rotation was blocked. Turn the phone yourself."));
                }} className="h-11 w-full rounded-full bg-white/10">Landscape</button>
              </div>
            ) : null}
            {panel === "studio" ? (
              <div className="space-y-3 text-sm text-white/80">
                <p className="flex items-center gap-2 font-semibold text-white"><Monitor className="h-4 w-4" /> LIVE Studio</p>
                <p>Desktop apps such as OBS need an RTMP address. This app has no ingest server, so a stream key would not connect.</p>
                <button type="button" className="h-11 w-full rounded-full bg-white font-semibold text-black" onClick={() => toast.error("No desktop ingest server is configured. Use Device camera or screen share.")}>
                  Get Access
                </button>
                <button type="button" className="h-11 w-full rounded-full bg-white/10" onClick={() => { setLane("camera"); void openCamera(); setPanel(null); }}>
                  Share camera instead
                </button>
              </div>
            ) : null}
            <button type="button" className="mt-4 h-10 w-full text-sm text-white/60" onClick={() => setPanel(null)}>Close</button>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function Mini({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="grid w-14 shrink-0 justify-items-center gap-1">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-black/45">{icon}</span>
      {label}
    </button>
  );
}
