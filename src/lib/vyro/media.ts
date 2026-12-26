function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export function recorderMime() {
  return pickMime();
}

export function stillToClip(dataUrl: string) {
  return new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 540;
      canvas.height = 960;
      const ctx = canvas.getContext("2d");
      const mime = pickMime();
      if (!ctx || !mime || !canvas.captureStream) {
        reject(new Error("This browser cannot turn a photo into a clip."));
        return;
      }
      const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      const draw = () => ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      draw();
      const stream = canvas.captureStream(12);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 280_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || mime }));
      rec.start();
      const timer = window.setInterval(draw, 120);
      window.setTimeout(() => {
        window.clearInterval(timer);
        rec.stop();
        stream.getTracks().forEach((track) => track.stop());
      }, 1200);
    };
    img.onerror = () => reject(new Error("Could not read that photo."));
    img.src = dataUrl;
  });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that clip."));
    reader.readAsDataURL(blob);
  });
}

function loadVideo(src: string) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.playsInline = true;
    video.muted = true;
    video.src = src;
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error("Could not read that clip."));
  });
}

export function framePoster(video: HTMLVideoElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext("2d");
  if (!ctx || !video.videoWidth) return "";
  const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.72);
}

export async function imageToDataUrl(file: File, width: number, height: number) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not crop that image.");
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.74);
}

async function recompress(video: HTMLVideoElement, start: number, end: number, onProgress: (n: number) => void) {
  const mime = pickMime();
  const capture = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
  if (!mime || !capture) throw new Error("This browser cannot compress a clip that large. Record a shorter one.");
  video.currentTime = start;
  await new Promise((resolve) => {
    video.onseeked = () => resolve(null);
  });
  const stream = capture.call(video);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 420_000, audioBitsPerSecond: 32_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
  });
  rec.start(120);
  video.muted = true;
  await video.play();
  await new Promise<void>((resolve, reject) => {
    const timer = window.setInterval(() => {
      const span = Math.max(0.2, end - start);
      const p = Math.min(1, (video.currentTime - start) / span);
      onProgress(40 + Math.round(p * 40));
      if (video.currentTime >= end - 0.05 || video.ended) {
        window.clearInterval(timer);
        video.pause();
        rec.stop();
        resolve();
      }
    }, 120);
    video.onerror = () => {
      window.clearInterval(timer);
      reject(new Error("Compression stopped."));
    };
  });
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(chunks, { type: rec.mimeType || "video/webm" });
}

export async function prepareClip(
  source: Blob,
  startSec: number,
  endSec: number,
  onProgress: (n: number) => void,
) {
  onProgress(8);
  const objectUrl = URL.createObjectURL(source);
  try {
    const video = await loadVideo(objectUrl);
    const duration = Number.isFinite(video.duration) ? video.duration : endSec;
    const start = Math.max(0, Math.min(startSec, Math.max(0, duration - 0.4)));
    const end = Math.max(start + 0.4, Math.min(endSec || duration, duration));
    video.currentTime = Math.min(duration - 0.05, start + 0.15);
    await new Promise((resolve) => {
      video.onseeked = () => resolve(null);
    });
    onProgress(28);
    const poster = framePoster(video);
    const span = end - start;
    const full = span > duration - 0.3;
    if (source.size < 1_200_000 && full) {
      onProgress(72);
      const dataUrl = await blobToDataUrl(source);
      if (dataUrl.length > 1_750_000) throw new Error("That clip is still too large. Trim it shorter.");
      onProgress(90);
      return { dataUrl, poster, durationMs: Math.round(duration * 1000), trimStartMs: 0, trimEndMs: 0 };
    }
    if (source.size < 1_200_000) {
      onProgress(72);
      const dataUrl = await blobToDataUrl(source);
      if (dataUrl.length > 1_750_000) throw new Error("That clip is still too large. Trim it shorter.");
      onProgress(90);
      return {
        dataUrl,
        poster,
        durationMs: Math.round(duration * 1000),
        trimStartMs: Math.round(start * 1000),
        trimEndMs: Math.round(end * 1000),
      };
    }
    const blob = await recompress(video, start, Math.min(end, start + 15), onProgress);
    const dataUrl = await blobToDataUrl(blob);
    if (dataUrl.length > 1_750_000) throw new Error("Could not shrink that clip enough. Try a shorter cut.");
    onProgress(92);
    return { dataUrl, poster, durationMs: Math.round((Math.min(end, start + 15) - start) * 1000), trimStartMs: 0, trimEndMs: 0 };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
