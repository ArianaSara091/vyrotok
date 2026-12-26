const tones = ["bg-accent text-accent-ink", "bg-fg text-bg", "bg-elevated text-accent border border-line"];

function tone(name: string) {
  let h = 0;
  for (const c of name) h = (h + c.charCodeAt(0)) % tones.length;
  return tones[h] ?? tones[0];
}

const sizes = {
  sm: "h-8 w-8 text-xs",
  md: "h-11 w-11 text-sm",
  story: "h-14 w-14 text-base",
  lg: "h-20 w-20 text-2xl",
  xl: "h-24 w-24 text-3xl",
};

export function Avatar({
  name,
  url,
  size = "md",
}: {
  name: string;
  url?: string;
  size?: keyof typeof sizes;
}) {
  const cls = sizes[size];
  if (url) {
    return <img src={url} alt="" className={`${cls} shrink-0 rounded-full object-cover`} />;
  }
  return (
    <span className={`${cls} ${tone(name || "?")} grid shrink-0 place-items-center rounded-full font-display font-semibold`}>
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}
