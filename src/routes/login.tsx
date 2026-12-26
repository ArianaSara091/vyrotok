import { useState, type FormEvent } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { GROK_PROVIDERS, authClient, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (isPending) {
    return <main className="grid min-h-dvh place-items-center bg-bg text-muted">Checking session…</main>;
  }
  if (user) return <Navigate to="/" />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result =
        mode === "up"
          ? await authClient.signUp.email({ email, password, name: name || email.split("@")[0] || "Member" })
          : await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.message || "Could not sign you in.");
        return;
      }
      const token = (result.data as { token?: string } | null)?.token;
      if (token) window.sessionStorage.setItem("grok-auth.bearer-token", token);
      await authClient.getSession();
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 py-10 text-fg">
      <div className="w-full max-w-md">
        <p className="font-display text-5xl font-bold tracking-tight">VyroTok</p>
        <p className="mt-2 text-muted">Short video, sharper taste. Sign in to post, follow, and go live.</p>
        <div className="mt-8 space-y-2">
          {GROK_PROVIDERS.map((provider) => (
            <button
              key={provider.providerId}
              type="button"
              onClick={() => void signIn(provider.providerId, { callbackURL: "/" })}
              className="h-11 w-full rounded-full border border-line bg-surface font-semibold hover:border-accent"
            >
              Continue with {provider.label}
            </button>
          ))}
        </div>
        <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
          <span className="h-px flex-1 bg-line" />
          or email
          <span className="h-px flex-1 bg-line" />
        </div>
        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          {mode === "up" ? (
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" className="h-11 w-full rounded-md border border-line bg-elevated px-3 outline-none focus:border-accent" />
          ) : null}
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="Email" className="h-11 w-full rounded-md border border-line bg-elevated px-3 outline-none focus:border-accent" />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required minLength={8} placeholder="Password" className="h-11 w-full rounded-md border border-line bg-elevated px-3 outline-none focus:border-accent" />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button type="submit" disabled={busy} className="h-11 w-full rounded-full bg-accent font-semibold text-accent-ink disabled:opacity-60">
            {busy ? "Working…" : mode === "up" ? "Create account" : "Sign in"}
          </button>
        </form>
        <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-4 text-sm text-muted underline">
          {mode === "in" ? "Need an account? Create one" : "Already on VYRO? Sign in"}
        </button>
      </div>
    </main>
  );
}
