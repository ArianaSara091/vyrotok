import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, MicOff, Phone, PhoneOff, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { answerCall, callInbox, endCall, pullCallSignals, pushCallSignal } from "@/lib/vyro/api";
import { Avatar } from "@/components/vyro/avatar";

const ICE = [{ urls: "stun:stun.l.google.com:19302" }];

type Call = {
  id: string;
  conversationId: string;
  status: string;
  caller: boolean;
  name: string;
  username: string;
  avatarUrl: string;
};

export function pingCalls() {
  window.dispatchEvent(new Event("vyro-calls"));
}

export function CallDock() {
  const [call, setCall] = useState<Call | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const res = await callInbox();
        if (stop) return;
        setCall(res.call);
        if (!res.call) setAccepted(false);
      } catch {
        /* polling can miss a beat */
      }
    }
    void tick();
    const onPing = () => void tick();
    window.addEventListener("vyro-calls", onPing);
    const timer = window.setInterval(tick, 2000);
    return () => {
      stop = true;
      window.removeEventListener("vyro-calls", onPing);
      window.clearInterval(timer);
    };
  }, []);

  if (!call) return null;
  const incoming = !call.caller && call.status === "ringing" && !accepted;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
        {incoming ? "Incoming call" : "On a call"} · {call.name}
      </button>
    );
  }
  return (
    <AudioPane
      call={call}
      incoming={incoming}
      onAccept={() => {
        answerCall({ data: { id: call.id } })
          .then(() => setAccepted(true))
          .catch((error) => toast.error(error instanceof Error ? error.message : "Could not answer."));
      }}
      onHide={() => setOpen(false)}
      onEnd={() => {
        endCall({ data: { id: call.id } }).finally(() => {
          setAccepted(false);
          setCall(null);
          pingCalls();
        });
      }}
    />
  );
}

function AudioPane({
  call,
  incoming,
  onAccept,
  onEnd,
  onHide,
}: {
  call: Call;
  incoming: boolean;
  onAccept: () => void;
  onEnd: () => void;
  onHide: () => void;
}) {
  const live = call.caller || !incoming;
  const [phase, setPhase] = useState(live ? "Calling..." : "Incoming call");
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
  const micRef = useRef<MediaStreamTrack | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setPhase(incoming ? "Incoming call" : call.status === "active" ? "Connected" : "Calling...");
  }, [incoming, call.status]);

  useEffect(() => {
    if (!live) return;
    let stopped = false;
    let pc: RTCPeerConnection | null = null;
    let after = "";
    let stream: MediaStream | null = null;
    const queued: RTCIceCandidateInit[] = [];
    const audio = new Audio();
    audio.autoplay = true;
    audioRef.current = audio;

    async function setup() {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      micRef.current = stream.getAudioTracks()[0] ?? null;
      pc = new RTCPeerConnection({ iceServers: ICE });
      stream.getTracks().forEach((track) => pc?.addTrack(track, stream as MediaStream));
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        void pushCallSignal({ data: { id: call.id, kind: "ice", body: JSON.stringify(event.candidate.toJSON()) } }).catch(() => undefined);
      };
      pc.ontrack = (event) => {
        audio.srcObject = event.streams[0] ?? null;
        void audio.play().then(() => setPhase("Connected")).catch(() => setPhase("Tap if you don't hear it yet"));
      };
      if (call.caller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await pushCallSignal({ data: { id: call.id, kind: "offer", body: JSON.stringify(offer) } });
      }
    }

    void setup().catch(() => setPhase("Allow the microphone to call."));

    const timer = window.setInterval(() => {
      if (!pc) return;
      pullCallSignals({ data: { id: call.id, after } })
        .then(async (signals) => {
          for (const signal of signals) {
            after = signal.createdAt;
            if (!pc) return;
            if (signal.kind === "offer" && !call.caller && !pc.currentRemoteDescription) {
              await pc.setRemoteDescription(JSON.parse(signal.body));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await pushCallSignal({ data: { id: call.id, kind: "answer", body: JSON.stringify(answer) } });
              for (const candidate of queued.splice(0)) await pc.addIceCandidate(candidate);
            } else if (signal.kind === "answer" && call.caller && !pc.currentRemoteDescription) {
              await pc.setRemoteDescription(JSON.parse(signal.body));
              for (const candidate of queued.splice(0)) await pc.addIceCandidate(candidate);
              setPhase("Connected");
            } else if (signal.kind === "ice") {
              const candidate = JSON.parse(signal.body) as RTCIceCandidateInit;
              if (!pc.remoteDescription) queued.push(candidate);
              else await pc.addIceCandidate(candidate);
            }
          }
        })
        .catch(() => undefined);
    }, 1000);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      pc?.close();
      audio.srcObject = null;
      audioRef.current = null;
    };
  }, [live, call.id, call.caller]);

  async function toggleSpeaker() {
    const node = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!node?.setSinkId) {
      toast("This browser plays the call through the current output. Use the phone volume buttons.");
      return;
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outs = devices.filter((device) => device.kind === "audiooutput");
    const next = !speaker;
    const target = next ? outs.find((device) => /speaker/i.test(device.label))?.deviceId ?? outs[0]?.deviceId : "default";
    if (!target) {
      toast("No other speaker was found.");
      return;
    }
    await node.setSinkId(target);
    setSpeaker(next);
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-gradient-to-b from-zinc-700 to-black text-white">
      <button type="button" aria-label="Hide call" onClick={onHide} className="m-4 grid h-12 w-12 place-items-center rounded-full bg-white/15">
        <Phone className="h-5 w-5 rotate-90" />
      </button>
      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <span className="rounded-full ring-4 ring-white/20">
          <Avatar name={call.name} url={call.avatarUrl} size="xl" />
        </span>
        <p className="text-lg font-semibold">{call.name}</p>
        <p className="flex items-center gap-2 text-white/70">
          <Phone className="h-4 w-4" /> {phase}
        </p>
      </div>
      {incoming ? (
        <div className="grid grid-cols-2 gap-8 px-10 pb-16">
          <Round label="Decline" className="bg-[#ff3b30]" onClick={onEnd} icon={<PhoneOff />} />
          <Round label="Accept" className="bg-emerald-500" onClick={onAccept} icon={<Phone />} />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-6 px-8 pb-14 text-center text-sm">
          <Round label="Speaker" className={speaker ? "bg-white/20" : "bg-white text-black"} onClick={() => void toggleSpeaker()} icon={<Volume2 />} />
          <Round
            label="Mute"
            className={muted ? "bg-white text-black" : "bg-white text-black"}
            onClick={() => {
              const track = micRef.current;
              if (!track) return;
              track.enabled = muted;
              setMuted(!muted);
            }}
            icon={muted ? <MicOff /> : <Mic />}
          />
          <Round label="End" className="bg-[#ff3b30]" onClick={onEnd} icon={<PhoneOff />} />
        </div>
      )}
    </div>
  );
}

function Round({ label, className, onClick, icon }: { label: string; className: string; onClick: () => void; icon: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="grid place-items-center gap-2">
      <span className={`grid h-16 w-16 place-items-center rounded-full ${className}`}>{icon}</span>
      {label}
    </button>
  );
}
