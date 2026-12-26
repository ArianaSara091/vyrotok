export const LOOKS = [
  { id: "none", label: "Normal", css: "none" },
  { id: "warm", label: "Warm", css: "sepia(0.4) saturate(1.35) contrast(1.05)" },
  { id: "cool", label: "Cool", css: "saturate(0.85) hue-rotate(18deg) contrast(1.05)" },
  { id: "mono", label: "Mono", css: "grayscale(1) contrast(1.15)" },
  { id: "fade", label: "Fade", css: "contrast(0.9) brightness(1.08) saturate(0.8)" },
  { id: "vivid", label: "Vivid", css: "saturate(1.6) contrast(1.12)" },
] as const;

export type LookId = (typeof LOOKS)[number]["id"];

export function lookCss(id: string, enhance: boolean) {
  const base = LOOKS.find((look) => look.id === id)?.css ?? "none";
  if (!enhance) return base;
  const boost = "brightness(1.08) contrast(1.12) saturate(1.08)";
  return base === "none" ? boost : `${base} ${boost}`;
}

let held: MediaStream | null = null;

export function holdStream(stream: MediaStream | null) {
  held = stream;
}

export function heldStream() {
  return held;
}

export async function setTorch(stream: MediaStream | null, on: boolean) {
  const track = stream?.getVideoTracks()[0];
  if (!track) throw new Error("Open the camera first.");
  const caps = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
  if (!caps?.torch) throw new Error("Flash isn't available on this camera.");
  await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
}

export function withLook(source: MediaStream, css: string) {
  if (!css || css === "none") return source;
  const video = document.createElement("video");
  video.srcObject = source;
  video.muted = true;
  video.playsInline = true;
  void video.play().catch(() => undefined);
  const canvas = document.createElement("canvas");
  const settings = source.getVideoTracks()[0]?.getSettings();
  canvas.width = settings?.width || 720;
  canvas.height = settings?.height || 1280;
  const ctx = canvas.getContext("2d");
  const painted = canvas.captureStream(24);
  const draw = () => {
    if (ctx && video.readyState >= 2) {
      ctx.filter = css;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(draw);
  };
  draw();
  source.getAudioTracks().forEach((track) => painted.addTrack(track));
  return painted;
}

export function grabFrame(video: HTMLVideoElement, filter: string) {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || 720;
  canvas.height = video.videoHeight || 1280;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.filter = filter;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}
