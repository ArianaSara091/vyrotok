import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Aperture, ImagePlus, RefreshCw, Send, Sparkles, SwitchCamera, Wand2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { LOOKS, grabFrame, lookCss, setTorch, withLook, type LookId } from "@/lib/vyro/capture";
import { createVideo, deleteVideo, myLibrary, openThread, sendMessage, suggestPeople, updateVideo } from "@/lib/vyro/api";
import { framePoster, prepareClip, recorderMime, stillToClip } from "@/lib/vyro/media";
import type { SuggestedPerson, VideoCard } from "@/lib/vyro/types";

type Shot = { id: string; url: string; blob: Blob; photo: boolean };

export function CameraScreen() {
  const { me, authPending } = useVyro();
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const tick = useRef(0);
  const gallery = useRef<HTMLInputElement>(null);
  const swapPick = useRef<HTMLInputElement>(null);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [capture, setCapture] = useState<"photo" | "video">("video");
  const [lane, setLane] = useState<"camera" | "swap">("camera");
  const [look, setLook] = useState<LookId>("none");
  const [enhance, setEnhance] = useState(false);
  const [flash, setFlash] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [shots, setShots] = useState<Shot[]>([]);
  const [edit, setEdit] = useState<Shot | null>(null);
  const [caption, setCaption] = useState("");
  const [panel, setPanel] = useState<null | "effects" | "send" | "drafts">(null);
  const [people, setPeople] = useState<SuggestedPerson[]>([]);
  const [drafts, setDrafts] = useState<VideoCard[]>([]);
  const [swapA, setSwapA] = useState("");
  const [mix, setMix] = useState(0.5);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const filter = lookCss(look, enhance);

  useEffect(() => {
    if (!me) return;
    void openCamera(facing);
    myLibrary().then((lib) => setDrafts(lib.drafts)).catch(() => undefined);
    suggestPeople().then(setPeople).catch(() => undefined);
    return () => {
      window.clearInterval(tick.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  useEffect(() => {
    const node = videoRef.current;
    const media = streamRef.current;
    if (!node || !media) return;
    node.srcObject = media;
    void node.play().catch(() => undefined);
  });

  async function openCamera(next: "user" | "environment") {
    try {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      const media = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { facingMode: next, width: { ideal: 720 }, height: { ideal: 1280 } },
      });
      streamRef.current = media;
      setFacing(next);
      setError("");
      setFlash(false);
      const node = videoRef.current;
      if (node) {
        node.srcObject = media;
        void node.play().catch(() => undefined);
      }
    } catch {
      setError("Camera and microphone permission is required. Allow them in the browser, then try again.");
    }
  }

  function remember(blob: Blob, photo: boolean) {
    const shot = { id: crypto.randomUUID(), url: URL.createObjectURL(blob), blob, photo };
    setShots((prev) => [shot, ...prev].slice(0, 8));
    setEdit(shot);
    setCaption("");
  }

  function takePhoto() {
    const node = videoRef.current;
    if (!node) return;
    const frame = grabFrame(node, filter);
    if (!frame) {
      toast.error("The camera is not ready yet.");
      return;
    }
    if (lane === "swap" && !swapA) {
      setSwapA(frame);
      toast("First photo locked. Take the second one.");
      return;
    }
    setBusy("Saving photo");
    void stillToClip(frame)
      .then((blob) => {
        remember(blob, true);
        if (lane === "swap" && swapA) toast("Both shots are ready. Drag the slider, then post.");
      })
      .catch((err) => toast.error(fail(err)))
      .finally(() => setBusy(""));
  }

  function startRecording() {
    const media = streamRef.current;
    const mime = recorderMime();
    if (!media || !mime) {
      toast.error("This browser cannot record video.");
      return;
    }
    chunks.current = [];
    const rec = new MediaRecorder(withLook(media, filter), { mimeType: mime, videoBitsPerSecond: 380_000, audioBitsPerSecond: 32_000 });
    recRef.current = rec;
    rec.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks.current, { type: rec.mimeType || "video/webm" });
      remember(blob, false);
    };
    rec.start(200);
    setRecording(true);
    setSeconds(0);
    const started = Date.now();
    tick.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= 60) stopRecording();
    }, 250);
  }

  function stopRecording() {
    window.clearInterval(tick.current);
    recRef.current?.stop();
    setRecording(false);
  }

  async function publish(status: "draft" | "published") {
    const shot = edit;
    if (!shot || !me) return;
    setBusy(status === "draft" ? "Saving draft" : "Posting");
    try {
      const prepared = await prepareClip(shot.blob, 0, 60, () => undefined);
      const created = await createVideo({
        data: {
          caption,
          videoUrl: prepared.dataUrl,
          posterUrl: prepared.poster,
          soundName: shot.photo ? "Photo" : "Original audio",
          durationMs: prepared.durationMs,
          trimStartMs: prepared.trimStartMs,
          trimEndMs: prepared.trimEndMs,
          status,
        },
      });
      toast(status === "draft" ? "Draft saved" : "Posted");
      if (status === "published") void navigate({ to: "/v/$id", params: { id: created.id } });
      else {
        const lib = await myLibrary();
        setDrafts(lib.drafts);
        setEdit(null);
      }
    } catch (err) {
      toast.error(fail(err));
    } finally {
      setBusy("");
    }
  }

  async function sendTo(username: string) {
    if (!edit) {
      toast("Take a photo or video first.");
      return;
    }
    setBusy("Sending");
    try {
      const prepared = await prepareClip(edit.blob, 0, 60, () => undefined);
      const created = await createVideo({
        data: {
          caption: caption || "Sent from camera",
          videoUrl: prepared.dataUrl,
          posterUrl: prepared.poster,
          soundName: edit.photo ? "Photo" : "Original audio",
          durationMs: prepared.durationMs,
          trimStartMs: 0,
          trimEndMs: 0,
          status: "published",
        },
      });
      const thread = await openThread({ data: { username } });
      const url = new URL(`/v/${created.id}`, window.location.origin).toString();
      await sendMessage({ data: { id: thread.id, body: url } });
      toast(`Sent to @${username}`);
      setPanel(null);
    } catch (err) {
      toast.error(fail(err));
    } finally {
      setBusy("");
    }
  }

  function onGallery(file: File | undefined) {
    if (!file) return;
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        const url = String(reader.result || "");
        if (lane === "swap") {
          setSwapA(url);
          toast("Photo locked for PhotoSwap. Take the second shot.");
          return;
        }
        setBusy("Opening photo");
        void stillToClip(url)
          .then((blob) => remember(blob, true))
          .catch((err) => toast.error(fail(err)))
          .finally(() => setBusy(""));
      };
      reader.readAsDataURL(file);
      return;
    }
    remember(file, false);
  }

  if (!authPending && !me) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-bold">Camera</h1>
        <p className="mt-2 text-muted">Sign in to shoot or go live.</p>
        <Link to="/login" className="mt-4 inline-flex h-11 items-center rounded-full bg-pop px-5 font-semibold text-white">
          Sign in
        </Link>
      </Shell>
    );
  }

  return (
    <Shell bleed>
      <div className="relative h-full overflow-hidden bg-black text-white">
        <video ref={videoRef} muted playsInline className="pointer-events-none h-full w-full object-cover" style={{ filter }} />
        {error ? (
          <div className="absolute inset-0 z-20 grid place-items-center bg-black px-8 text-center">
            <div>
              <p className="text-lg font-semibold">Camera is blocked</p>
              <p className="mt-2 text-sm text-white/70">{error}</p>
              <button type="button" onClick={() => void openCamera(facing)} className="mt-4 h-11 rounded-full bg-pop px-5 font-semibold">
                Try again
              </button>
            </div>
          </div>
        ) : null}
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Link to="/" aria-label="Close camera" className="grid h-11 w-11 place-items-center">
            <X className="h-7 w-7" />
          </Link>
          <button type="button" onClick={() => setPanel("send")} className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur">
            Send to
          </button>
          <button type="button" aria-label="Flip camera" className="grid h-11 w-11 place-items-center" onClick={() => void openCamera(facing === "user" ? "environment" : "user")}>
            <SwitchCamera className="h-6 w-6" />
          </button>
        </div>
        <div className="absolute right-2 top-24 z-20 flex flex-col gap-4">
          <Tool icon={<Zap className={flash ? "fill-yellow-300 text-yellow-300" : ""} />} label="Flash" onClick={() => {
            const next = !flash;
            setTorch(streamRef.current, next).then(() => setFlash(next)).catch((err) => toast.error(fail(err)));
          }} />
          <Tool icon={<Wand2 />} label="Effects" onClick={() => setPanel(panel === "effects" ? null : "effects")} />
          <Tool icon={<Sparkles />} label={enhance ? "Enhanced" : "Enhance"} onClick={() => setEnhance((on) => !on)} />
        </div>
        {recording ? <p className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full bg-pop px-3 py-1 text-sm font-bold">{seconds}s</p> : null}
        {busy ? <p className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm">{busy}</p> : null}
        <div className="absolute inset-x-0 bottom-3 z-20 px-4">
          <div className="mb-3 flex items-center justify-center gap-5 text-sm font-semibold">
            <button type="button" className={lane === "camera" ? "" : "text-white/50"} onClick={() => setLane("camera")}>Camera</button>
            <button type="button" className={lane === "swap" ? "" : "text-white/50"} onClick={() => setLane("swap")}>PhotoSwap</button>
          </div>
          <div className="flex items-center justify-between">
            <button type="button" aria-label="Open gallery" className="grid h-12 w-12 place-items-center overflow-hidden rounded-lg bg-white/15" onClick={() => gallery.current?.click()}>
              {shots[0] ? <img src={shots[0].url} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5" />}
            </button>
            <button
              type="button"
              aria-label={capture === "photo" ? "Take photo" : recording ? "Stop recording" : "Start recording"}
              onClick={() => {
                if (capture === "photo") takePhoto();
                else if (recording) stopRecording();
                else startRecording();
              }}
              className={`grid h-[4.6rem] w-[4.6rem] place-items-center rounded-full border-4 ${recording ? "border-pop" : "border-white"}`}
            >
              <span className={`block ${recording ? "h-7 w-7 rounded-md bg-pop" : capture === "photo" ? "h-14 w-14 rounded-full bg-white" : "h-14 w-14 rounded-full bg-pop"}`} />
            </button>
            <div className="flex w-12 flex-col gap-1">
              {shots.slice(0, 2).map((shot) => (
                <button key={shot.id} type="button" className="h-6 overflow-hidden rounded bg-white/20" onClick={() => setEdit(shot)}>
                  <img src={shot.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex justify-center gap-6 text-sm font-semibold">
            <button type="button" className={capture === "photo" ? "" : "text-white/50"} onClick={() => { if (recording) stopRecording(); setCapture("photo"); }}>Photo</button>
            <button type="button" className={capture === "video" ? "" : "text-white/50"} onClick={() => setCapture("video")}>Video</button>
          </div>
          <button type="button" onClick={() => setPanel("drafts")} className="mx-auto mt-2 block text-xs text-white/70">Drafts · {drafts.length}</button>
        </div>
        <input ref={gallery} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { onGallery(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={swapPick} type="file" accept="image/*" className="hidden" onChange={(e) => { onGallery(e.target.files?.[0]); e.target.value = ""; }} />

        {panel === "effects" ? (
          <div className="absolute inset-x-0 bottom-0 z-30 rounded-t-2xl bg-black/90 p-4">
            <div className="flex gap-2 overflow-x-auto">
              {LOOKS.map((item) => (
                <button key={item.id} type="button" onClick={() => setLook(item.id)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${look === item.id ? "bg-white text-black" : "bg-white/10"}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <button type="button" className="mt-3 h-10 w-full text-sm text-white/70" onClick={() => setPanel(null)}>Done</button>
          </div>
        ) : null}

        {panel === "send" ? (
          <div className="absolute inset-x-0 bottom-0 z-30 max-h-[60%] overflow-y-auto rounded-t-2xl bg-[#16181d] p-4">
            <p className="font-semibold">Send to</p>
            {!edit ? <p className="mt-2 text-sm text-white/60">Take a photo or video first. It is posted, then the link goes to that person.</p> : null}
            {people.length === 0 ? <p className="mt-3 text-sm text-white/60">No one to send to yet.</p> : null}
            <ul className="mt-3 space-y-2">
              {people.map((person) => (
                <li key={person.user.userId}>
                  <button type="button" disabled={!edit || Boolean(busy)} onClick={() => void sendTo(person.user.username)} className="flex w-full items-center gap-3 rounded-xl bg-white/5 px-3 py-2 text-left disabled:opacity-50">
                    <Avatar name={person.user.displayName} url={person.user.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1 truncate">@{person.user.username}</span>
                    <Send className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="mt-3 h-10 w-full text-sm text-white/70" onClick={() => setPanel(null)}>Close</button>
          </div>
        ) : null}

        {panel === "drafts" ? (
          <div className="absolute inset-x-0 bottom-0 z-30 max-h-[50%] overflow-y-auto rounded-t-2xl bg-[#16181d] p-4">
            <p className="font-semibold">Drafts</p>
            {drafts.length === 0 ? <p className="mt-2 text-sm text-white/60">No drafts waiting.</p> : null}
            {drafts.map((draft) => (
              <div key={draft.id} className="mt-3 flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-sm">{draft.caption || "Untitled draft"}</p>
                <button type="button" className="h-9 rounded-full bg-pop px-3 text-sm font-semibold" onClick={() => {
                  updateVideo({ data: { id: draft.id, caption: draft.caption, status: "published" } })
                    .then(() => { toast("Draft posted"); setDrafts((prev) => prev.filter((item) => item.id !== draft.id)); })
                    .catch((err) => toast.error(fail(err)));
                }}>Post</button>
                <button type="button" aria-label="Delete draft" className="h-9 px-2 text-sm text-white/60" onClick={() => {
                  deleteVideo({ data: { id: draft.id } }).then(() => setDrafts((prev) => prev.filter((item) => item.id !== draft.id))).catch((err) => toast.error(fail(err)));
                }}>Delete</button>
              </div>
            ))}
            <button type="button" className="mt-3 h-10 w-full text-sm text-white/70" onClick={() => setPanel(null)}>Close</button>
          </div>
        ) : null}

        {edit && panel === null ? (
          <div className="absolute inset-0 z-30 flex flex-col bg-black">
            <video src={edit.url} controls playsInline className="min-h-0 flex-1 object-contain" onLoadedData={(e) => { const p = framePoster(e.currentTarget); if (p) e.currentTarget.dataset.poster = p; }} />
            {lane === "swap" && swapA ? (
              <div className="px-4">
                <p className="text-xs text-white/60">PhotoSwap mix</p>
                <input type="range" min={0} max={1} step={0.01} value={mix} onChange={(e) => setMix(Number(e.target.value))} className="w-full" />
                <img src={swapA} alt="First PhotoSwap shot" className="mt-1 h-16 w-12 rounded object-cover" style={{ opacity: 1 - mix }} />
              </div>
            ) : null}
            <div className="space-y-2 p-4">
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} placeholder="Caption" className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm outline-none" />
              <div className="flex gap-2">
                <button type="button" disabled={Boolean(busy)} onClick={() => void publish("published")} className="h-11 flex-1 rounded-full bg-pop font-semibold disabled:opacity-60">{busy || "Post"}</button>
                <button type="button" disabled={Boolean(busy)} onClick={() => void publish("draft")} className="h-11 rounded-full bg-white/10 px-4">Draft</button>
                <button type="button" aria-label="Retake" onClick={() => setEdit(null)} className="grid h-11 w-11 place-items-center rounded-full bg-white/10"><RefreshCw className="h-4 w-4" /></button>
              </div>
              {lane === "swap" && !swapA ? (
                <button type="button" onClick={() => swapPick.current?.click()} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white/10 text-sm">
                  <Aperture className="h-4 w-4" /> Pick the other PhotoSwap photo
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function Tool({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="grid justify-items-center gap-1 text-[10px] font-semibold">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-black/40">{icon}</span>
      {label}
    </button>
  );
}
