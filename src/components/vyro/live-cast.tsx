import { useEffect, useRef, useState } from "react";
import { pullLiveSignals, pushLiveSignal } from "@/lib/vyro/api";
import { heldStream } from "@/lib/vyro/capture";

const ICE = [{ urls: "stun:stun.l.google.com:19302" }];

type Signal = { id: string; senderId: string; kind: string; body: string; createdAt: string };

export function LiveStage({
  liveId,
  meId,
  host,
  fallbackUrl,
  poster,
}: {
  liveId: string;
  meId: string;
  host: boolean;
  fallbackUrl: string;
  poster: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [note, setNote] = useState(fallbackUrl ? "" : host ? "Starting your camera…" : "Waiting for the host camera…");

  useEffect(() => {
    if (fallbackUrl) return;
    const seen = new Set<string>();
    const peers = new Map<string, RTCPeerConnection>();
    const queued = new Map<string, RTCIceCandidateInit[]>();
    let after = "";
    let stopped = false;
    const local = host ? heldStream() : null;

    if (host && !local) {
      setNote("This tab is not broadcasting. Go back and tap Go LIVE again so the camera stays open.");
      return;
    }
    if (host && local && videoRef.current) {
      videoRef.current.srcObject = local;
      videoRef.current.muted = true;
      void videoRef.current.play().catch(() => undefined);
      setNote("");
    }

    function queueIce(key: string, candidate: RTCIceCandidateInit) {
      const list = queued.get(key) ?? [];
      list.push(candidate);
      queued.set(key, list);
    }

    async function flushIce(key: string, pc: RTCPeerConnection) {
      const list = queued.get(key) ?? [];
      queued.set(key, []);
      for (const candidate of list) {
        try {
          await pc.addIceCandidate(candidate);
        } catch {
          /* a late candidate is not a failed room */
        }
      }
    }

    function peer(remoteId: string) {
      const existing = peers.get(remoteId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: ICE });
      peers.set(remoteId, pc);
      local?.getTracks().forEach((track) => pc.addTrack(track, local));
      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        void pushLiveSignal({
          data: { id: liveId, kind: "ice", body: JSON.stringify({ to: remoteId, candidate: event.candidate.toJSON() }) },
        }).catch(() => undefined);
      };
      pc.ontrack = (event) => {
        const node = videoRef.current;
        if (!node) return;
        node.srcObject = event.streams[0];
        node.muted = false;
        void node.play().then(() => setNote("")).catch(() => setNote("Tap the video if you don't hear it yet."));
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") setNote("The camera link failed. Chat still works. Strict networks block this without a relay server.");
      };
      return pc;
    }

    async function handle(signal: Signal) {
      if (seen.has(signal.id) || signal.senderId === meId) return;
      seen.add(signal.id);
      let payload: { to?: string; sdp?: string; candidate?: RTCIceCandidateInit } = {};
      try {
        payload = JSON.parse(signal.body) as typeof payload;
      } catch {
        return;
      }
      if (payload.to && payload.to !== meId && payload.to !== "host") return;
      if (host && signal.kind === "hello") {
        const pc = peer(signal.senderId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await pushLiveSignal({
          data: { id: liveId, kind: "offer", body: JSON.stringify({ to: signal.senderId, sdp: offer.sdp }) },
        });
        return;
      }
      if (!host && signal.kind === "offer" && payload.sdp && payload.to === meId) {
        const pc = peer("host");
        await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
        await flushIce("host", pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await pushLiveSignal({
          data: { id: liveId, kind: "answer", body: JSON.stringify({ to: "host", sdp: answer.sdp }) },
        });
        return;
      }
      if (host && signal.kind === "answer" && payload.sdp) {
        const pc = peers.get(signal.senderId);
        if (!pc) return;
        await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
        await flushIce(signal.senderId, pc);
        return;
      }
      if (signal.kind === "ice" && payload.candidate) {
        const key = host ? signal.senderId : "host";
        const pc = peers.get(key);
        if (!pc || !pc.remoteDescription) {
          queueIce(key, payload.candidate);
          return;
        }
        await pc.addIceCandidate(payload.candidate);
      }
    }

    async function poll() {
      if (stopped) return;
      try {
        const rows = await pullLiveSignals({ data: { id: liveId, after } });
        for (const row of rows) {
          after = row.createdAt || after;
          await handle(row);
        }
      } catch {
        /* next tick retries */
      }
    }

    if (!host) {
      void pushLiveSignal({ data: { id: liveId, kind: "hello", body: JSON.stringify({ to: "host" }) } }).catch(() =>
        setNote("Sign in to watch the camera. Chat still needs an account."),
      );
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      peers.forEach((pc) => pc.close());
    };
  }, [fallbackUrl, host, liveId, meId]);

  if (fallbackUrl) {
    return <video src={fallbackUrl} poster={poster || undefined} autoPlay loop playsInline className="pointer-events-none h-full w-full object-cover" />;
  }

  return (
    <div className="relative h-full w-full bg-black">
      <video ref={videoRef} autoPlay playsInline poster={poster || undefined} className="h-full w-full object-cover" />
      {note ? <p className="absolute inset-x-6 bottom-28 text-center text-sm text-white/80">{note}</p> : null}
    </div>
  );
}
