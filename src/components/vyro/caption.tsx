import { Link } from "@tanstack/react-router";

export function Caption({ text, className = "" }: { text: string; className?: string }) {
  const parts = text.split(/([#@][a-zA-Z0-9_]+)/g);
  return (
    <p className={className}>
      {parts.map((part, i) => {
        if (part.startsWith("#") && part.length > 1) {
          return (
            <Link key={i} to="/tag/$tag" params={{ tag: part.slice(1).toLowerCase() }} className="font-semibold text-fg">
              {part}
            </Link>
          );
        }
        if (part.startsWith("@") && part.length > 1) {
          return (
            <Link key={i} to="/u/$username" params={{ username: part.slice(1).toLowerCase() }} className="font-semibold text-fg">
              {part}
            </Link>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

export function compact(n: number) {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(1)}m`;
}

export function followersLabel(n: number) {
  return `${compact(n)} follower${n === 1 ? "" : "s"}`;
}

export function safeHref(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    /* ignore */
  }
  return "";
}

export function fail(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong";
}
