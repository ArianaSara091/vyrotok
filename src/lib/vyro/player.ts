import { useSyncExternalStore } from "react";

let muted = true;
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useMuted() {
  return useSyncExternalStore(subscribe, () => muted, () => true);
}

export function toggleMuted() {
  muted = !muted;
  listeners.forEach((l) => l());
}

export function setMuted(next: boolean) {
  muted = next;
  listeners.forEach((l) => l());
}
