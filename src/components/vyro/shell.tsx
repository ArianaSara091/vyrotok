import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Bell, Clapperboard, Compass, Home, MessageCircle, Plus, Radio, Search, Shield, UserRound, Users } from "lucide-react";
import { SignedIn, SignedOut, UserButton } from "@/lib/auth/gates";
import { useVyro } from "@/components/vyro/provider";
import { Avatar } from "@/components/vyro/avatar";

const nav = [
  { to: "/", label: "Home", icon: Home },
  { to: "/find", label: "Friends", icon: Users },
  { to: "/explore", label: "Discover", icon: Compass },
  { to: "/upload", label: "Create", icon: Plus, accent: true },
  { to: "/inbox", label: "Inbox", icon: MessageCircle, badge: "messages" as const },
  { to: "/live", label: "Live", icon: Radio },
];

export function Shell({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const { me, authPending, badges } = useVyro();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const thread = (path.startsWith("/inbox/") && path !== "/inbox") || path.startsWith("/v/");
  const paper =
    path.startsWith("/u/") ||
    path.startsWith("/settings") ||
    path.startsWith("/find") ||
    path.startsWith("/views") ||
    path === "/inbox";

  if (me?.status === "banned") {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-fg">
        <div className="max-w-md">
          <p className="font-display text-3xl font-bold">This account is banned</p>
          <p className="mt-2 text-muted">{me.statusNote || "A moderator closed this account."}</p>
          <div className="mt-6 flex justify-center">
            <UserButton />
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-bg px-4 py-6 lg:flex">
        <Link to="/" className="px-2 font-display text-3xl font-bold tracking-tight">
          VyroTok
        </Link>
        <p className="mt-1 px-2 text-sm text-muted">Short video, sharper taste.</p>
        <nav className="mt-8 flex flex-col gap-1">
          {nav.map((item) => (
            <NavLink key={item.to} {...item} path={path} count={item.badge ? badges[item.badge] : 0} />
          ))}
          {me ? (
            <Link to="/u/$username" params={{ username: me.username }} className={linkClass(path.startsWith("/u/") || path.startsWith("/settings"))}>
              <UserRound className="h-7 w-7" strokeWidth={2.5} />
              Profile
            </Link>
          ) : (
            <Link to="/login" className={linkClass(false)}>
              <UserRound className="h-5 w-5" />
              Profile
            </Link>
          )}
          <Link to="/notifications" className={linkClass(path.startsWith("/notifications"))}>
            <Bell className="h-5 w-5" />
            Alerts
            {badges.notifications > 0 ? <Count n={badges.notifications} /> : null}
          </Link>
          {me?.role === "admin" || me?.role === "owner" || me?.role === "moderator" ? (
            <Link to="/admin" className={linkClass(path.startsWith("/admin"))}>
              <Shield className="h-5 w-5" />
              Moderation
            </Link>
          ) : null}
        </nav>
        <div className="mt-auto px-2">
          <SignedIn>
            {me ? (
              <Link to="/settings" className="mb-3 flex items-center gap-2 rounded-lg px-1 py-2 hover:bg-surface">
                <Avatar name={me.displayName} url={me.avatarUrl} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{me.displayName}</span>
                  <span className="block truncate text-xs text-muted">@{me.username}</span>
                </span>
              </Link>
            ) : null}
            <UserButton />
          </SignedIn>
          <SignedOut>
            <Link to="/login" className="inline-flex h-11 items-center rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink">
              Sign in
            </Link>
          </SignedOut>
        </div>
      </aside>
      <div className="lg:pl-60">
        {me && (me.status === "warned" || me.status === "suspended") ? (
          <p className="bg-elevated px-4 py-2 text-center text-sm text-fg">
            {me.status === "suspended" ? "Posting is paused. " : "A moderator left a note. "}
            {me.statusNote || "Check your alerts."}
          </p>
        ) : null}
        {bleed ? (
          <div className={thread ? "stage stage-full" : "stage"}>{children}</div>
        ) : paper ? (
          <div className="min-h-dvh bg-paper pb-20 text-ink">{children}</div>
        ) : (
          <>
            <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-bg/90 px-4 py-3 backdrop-blur lg:px-8">
              <Link to="/" className="font-display text-xl font-bold lg:hidden">
                VyroTok
              </Link>
              <p className="hidden text-sm text-muted lg:block">The line</p>
              <div className="flex items-center gap-1">
                <Link to="/search" aria-label="Search" className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface">
                  <Search className="h-5 w-5" />
                </Link>
                <Link to="/notifications" aria-label="Alerts" className="relative grid h-11 w-11 place-items-center rounded-full hover:bg-surface">
                  <Bell className="h-5 w-5" />
                  {badges.notifications > 0 ? <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent" /> : null}
                </Link>
              </div>
            </header>
            <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-4 lg:px-8 lg:pb-10">{children}</div>
          </>
        )}
      </div>
      {thread ? null : (
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black text-white lg:hidden">
        <div className="flex h-20 items-center">
        <MobileItem to="/" label="Home" active={path === "/"} paper={paper}>
          <Home className="h-7 w-7" strokeWidth={2.5} />
        </MobileItem>
        <MobileItem to="/find" label="Friends" active={path.startsWith("/find")} paper={paper}>
          <Users className="h-7 w-7" strokeWidth={2.5} />
        </MobileItem>
        <Link to="/upload" aria-label="Create" className="grid h-20 flex-1 place-items-center">
          <span className="flex flex-col items-center gap-1">
            <span className="grid h-7 place-items-center">
              <span className="relative grid h-8 w-[3.25rem] place-items-center overflow-hidden rounded-[0.7rem]">
                <span className="absolute inset-y-0 left-0 w-1/2 bg-fg" />
                <span className="absolute inset-y-0 right-0 w-1/2 bg-accent" />
                <Plus className="relative h-5 w-5 text-bg" strokeWidth={3} />
              </span>
            </span>
            <span className="h-3" />
          </span>
        </Link>
        <MobileItem to="/inbox" label="Inbox" active={path.startsWith("/inbox")} paper={paper} count={badges.messages}>
          <MessageCircle className="h-7 w-7" strokeWidth={2.5} />
        </MobileItem>
        {me ? (
          <Link
            to="/u/$username"
            params={{ username: me.username }}
            aria-label="Profile"
            className={`grid h-20 flex-1 place-items-center text-xs font-semibold ${path.startsWith(`/u/${me.username}`) || path.startsWith("/settings") ? (paper ? "text-ink" : "text-accent") : paper ? "text-ink-soft" : "text-muted"}`}
          >
            <span className="flex flex-col items-center gap-1">
              <span className="grid h-7 place-items-center"><UserRound className="h-5 w-5" /></span>
              <span className="h-3 leading-3">Profile</span>
            </span>
          </Link>
        ) : (
          <Link to={authPending ? "/" : "/login"} aria-label="Profile" className={`grid h-16 flex-1 place-items-center text-[10px] font-medium ${paper ? "text-ink-soft" : "text-muted"}`}>
            <span className="flex flex-col items-center gap-1">
              <span className="grid h-7 place-items-center"><UserRound className="h-5 w-5" /></span>
              <span className="h-3 leading-3">Profile</span>
            </span>
          </Link>
        )}
        </div>
      </nav>
      )}
    </div>
  );
}

function linkClass(active: boolean) {
  return `flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold ${active ? "bg-surface text-fg" : "text-muted hover:bg-surface hover:text-fg"}`;
}

function NavLink({
  to,
  label,
  icon: Icon,
  path,
  count,
  accent,
}: {
  to: string;
  label: string;
  icon: typeof Home;
  path: string;
  count: number;
  accent?: boolean;
}) {
  const active = to === "/" ? path === "/" : path.startsWith(to);
  const className = accent
    ? "my-2 flex h-11 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-accent-ink"
    : linkClass(active);
  const inner = accent ? (
    <>
      <Clapperboard className="h-4 w-4" />
      {label}
    </>
  ) : (
    <>
      <Icon className="h-5 w-5" />
      {label}
      {count > 0 ? <Count n={count} /> : null}
    </>
  );
  if (to === "/") return <Link to="/" className={className}>{inner}</Link>;
  if (to === "/find") return <Link to="/find" className={className}>{inner}</Link>;
  if (to === "/explore") return <Link to="/explore" className={className}>{inner}</Link>;
  if (to === "/upload") return <Link to="/upload" className={className}>{inner}</Link>;
  if (to === "/inbox") return <Link to="/inbox" className={className}>{inner}</Link>;
  return <Link to="/live" className={className}>{inner}</Link>;
}

function Count({ n }: { n: number }) {
  return <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-ink">{n > 9 ? "9+" : n}</span>;
}

function MobileItem({
  to,
  label,
  active,
  children,
  dot,
  count = 0,
  paper,
}: {
  to: string;
  label: string;
  active: boolean;
  children: ReactNode;
  dot?: boolean;
  count?: number;
  paper?: boolean;
}) {
  const className = `relative grid h-16 flex-1 place-items-center text-[10px] font-medium transition active:scale-95 ${active ? (paper ? "text-ink" : "text-accent") : paper ? "text-ink-soft" : "text-muted"}`;
  const body = (
    <span className="flex flex-col items-center gap-1">
      <span className="relative grid h-8 place-items-center">
        {children}
        {count > 0 ? (
          <span className="absolute -right-4 -top-3 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#ff2d55] px-1.5 text-[13px] font-bold leading-none text-white">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
        {dot && count <= 0 ? <Dot /> : null}
      </span>
      <span className="leading-4">{label}</span>
    </span>
  );
  if (to === "/") return <Link to="/" aria-label={label} className={className}>{body}</Link>;
  if (to === "/find") return <Link to="/find" aria-label={label} className={className}>{body}</Link>;
  return <Link to="/inbox" aria-label={label} className={className}>{body}</Link>;
}

function Dot() {
  return <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-accent" />;
}
