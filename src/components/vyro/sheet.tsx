import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export function Sheet({
  open,
  title,
  onClose,
  children,
  tone = "ink",
  bare = false,
  dock = "center",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  tone?: "ink" | "paper";
  bare?: boolean;
  dock?: "center" | "bottom";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-50 flex items-end justify-center ${dock === "center" ? "sm:items-center" : ""}`}>
      <button type="button" aria-label="Close" className={`absolute inset-0 ${tone === "paper" ? "bg-black/60" : "bg-bg/75"}`} onClick={onClose} />
      <div className={`relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[1.4rem] border ${dock === "center" ? "sm:rounded-xl" : ""} ${tone === "paper" ? "border-white/10 bg-paper-card text-ink" : "border-line bg-surface"}`}>
        {bare ? null : (
          <div className={`flex items-center justify-between border-b px-4 py-2 ${tone === "paper" ? "border-white/10" : "border-line"}`}>
            <h2 className="font-display text-lg font-semibold">{title}</h2>
            <button type="button" aria-label="Close panel" onClick={onClose} className="grid h-11 w-11 place-items-center">
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className={bare ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 overflow-y-auto"}>{children}</div>
      </div>
    </div>
  );
}
