import { useEffect, useState } from "react";

const KEY = "vyrotok-splash";

export function Splash() {
  const [on, setOn] = useState(true);

  useEffect(() => {
    if (sessionStorage.getItem(KEY)) {
      setOn(false);
      return;
    }
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(KEY, "1");
      setOn(false);
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);

  if (!on) return null;

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black" role="status" aria-label="VyroTok">
      <div className="flex flex-col items-center">
        <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
          <path d="M16 14h18L44 58 54 14h18L44 78 16 14z" fill="#e4ff4d" />
        </svg>
        <p className="mt-3 font-display text-[2.6rem] font-bold leading-none tracking-tight text-white">VyroTok</p>
      </div>
    </div>
  );
}
