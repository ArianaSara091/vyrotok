import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { Shell } from "@/components/vyro/shell";
import { fail } from "@/components/vyro/caption";
import { useVyro } from "@/components/vyro/provider";
import { adminBoost, adminOverview, adminSetBadge, adminSetReport, adminSetRole, adminSetUser, adminSetVideo } from "@/lib/vyro/api";

export const Route = createFileRoute("/admin")({ component: Admin });

type Desk = Awaited<ReturnType<typeof adminOverview>>;

function Admin() {
  const { me, authPending } = useVyro();
  const navigate = useNavigate();
  const [desk, setDesk] = useState<Desk | null>(null);
  const [tab, setTab] = useState<"overview" | "people" | "badges" | "numbers" | "clips" | "reports" | "log">("overview");
  const [query, setQuery] = useState("");
  const [boostFollowers, setBoostFollowers] = useState("100");
  const [boostLikes, setBoostLikes] = useState("100");
  const [boostComments, setBoostComments] = useState("10");
  const [boostViews, setBoostViews] = useState("1000");
  const [error, setError] = useState("");

  function load() {
    adminOverview()
      .then(setDesk)
      .catch((err) => setError(fail(err)));
  }

  useEffect(() => {
    if (authPending) return;
    if (!me) {
      void navigate({ to: "/login" });
      return;
    }
    if (me.role !== "admin" && me.role !== "owner" && me.role !== "moderator") {
      setError("Moderation is limited to staff.");
      return;
    }
    load();
  }, [authPending, me, navigate]);

  if (error && !desk) {
    return (
      <Shell>
        <h1 className="font-display text-3xl font-bold">Moderation</h1>
        <p className="mt-2 text-muted">{error}</p>
        <Link to="/" className="mt-4 inline-flex text-accent">Back home</Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold">Moderation desk</h1>
      <p className="mt-1 text-sm text-muted">People, clips, reports, and an audit trail.</p>
      <div className="mt-4 flex gap-2 overflow-x-auto">
        {(["overview", "people", "badges", "numbers", "clips", "reports", "log"] as const).map((key) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold capitalize ${tab === key ? "bg-accent text-accent-ink" : "bg-surface text-muted"}`}>
            {key}
          </button>
        ))}
      </div>
      {!desk ? <p className="mt-6 text-sm text-muted">Loading the desk…</p> : null}
      {desk && tab === "overview" ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="People" value={desk.stats.people} />
            <Stat label="Clips" value={desk.stats.clips} />
            <Stat label="Comments" value={desk.stats.comments} />
            <Stat label="Open reports" value={desk.stats.reports} />
            <Stat label="Live rooms" value={desk.stats.lives} />
            <Stat label="Points" value={desk.stats.points} />
          </div>
          <div className="mt-4 h-56 rounded-xl border border-line bg-surface p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={desk.days}>
                <XAxis dataKey="day" stroke="var(--color-muted)" fontSize={12} />
                <YAxis allowDecimals={false} stroke="var(--color-muted)" fontSize={12} />
                <Tooltip />
                <Bar dataKey="clips" fill="var(--color-accent)" radius={4} />
                <Bar dataKey="signups" fill="var(--color-fg)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : null}
      {desk && tab === "people" ? (
        <div className="mt-4">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the next warn, suspend, or ban" className="mb-3 h-11 w-full rounded-md border border-line bg-surface px-3 outline-none focus:border-accent" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-2">Person</th>
                  <th>Status</th>
                  <th>Role</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {desk.users.map((user) => (
                  <tr key={user.userId} className="border-t border-line">
                    <td className="py-2">
                      <Link to="/u/$username" params={{ username: user.username }} className="font-semibold">@{user.username}</Link>
                      {user.isVerified ? <BadgeCheck className="ml-1 inline h-4 w-4 fill-sky-500 text-white" /> : null}
                    </td>
                    <td>{user.status}</td>
                    <td>
                      {desk.youAreOwner && user.role !== "owner" ? (
                        <select
                          value={user.role}
                          onChange={(event) => {
                            adminSetRole({ data: { userId: user.userId, role: event.target.value } })
                              .then(() => { toast("Rank updated"); load(); })
                              .catch((err) => toast.error(fail(err)));
                          }}
                          className="h-8 rounded-md border border-line bg-bg px-2 text-xs"
                        >
                          <option value="user">user</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </select>
                      ) : (
                        user.role
                      )}
                    </td>
                    <td className="flex flex-wrap gap-1 py-2">
                      <Mini label="Warn" onClick={() => runUser(user.userId, "warn")} />
                      <Mini label="Suspend" onClick={() => runUser(user.userId, "suspend")} />
                      <Mini label="Ban" onClick={() => runUser(user.userId, "ban")} />
                      <Mini label="Restore" onClick={() => runUser(user.userId, "restore")} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {desk && tab === "badges" ? (
        <div className="mt-4">
          {!desk.youAreOwner ? <p className="text-sm text-muted">Only the owner can give badges.</p> : null}
          {desk.youAreOwner ? (
            <>
              <p className="text-sm text-muted">Blue tick sits next to the name. Only you can give it or take it back.</p>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a username" className="mt-3 h-11 w-full rounded-md border border-line bg-surface px-3 outline-none" />
              <ul className="mt-3 divide-y divide-line">
                {desk.users
                  .filter((user) => user.username.includes(query.trim().toLowerCase()) || user.displayName.toLowerCase().includes(query.trim().toLowerCase()))
                  .map((user) => (
                    <li key={user.userId} className="flex items-center gap-3 py-3">
                      <BadgeCheck className={`h-5 w-5 ${user.isVerified ? "fill-sky-500 text-white" : "text-muted"}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{user.displayName}</span>
                        <span className="text-sm text-muted">@{user.username}</span>
                      </span>
                      <button
                        type="button"
                        className={`h-9 rounded-full px-3 text-xs font-semibold ${user.isVerified ? "border border-line" : "bg-sky-500 text-white"}`}
                        onClick={() => {
                          adminSetBadge({ data: { userId: user.userId, verified: !user.isVerified } })
                            .then(() => { toast(user.isVerified ? "Badge removed" : "Blue tick given"); load(); })
                            .catch((err) => toast.error(fail(err)));
                        }}
                      >
                        {user.isVerified ? "Remove tick" : "Give blue tick"}
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {desk && tab === "numbers" ? (
        <div className="mt-4 space-y-6">
          {!desk.youAreOwner ? <p className="text-sm text-muted">Only the owner can add followers, likes, comments, and views.</p> : null}
          {desk.youAreOwner ? (
            <>
              <section className="rounded-xl border border-line p-4">
                <h2 className="font-semibold">Followers</h2>
                <p className="mt-1 text-sm text-muted">Adds to the number on that profile. It does not create accounts.</p>
                <label className="mt-3 block text-xs text-muted">Person</label>
                <select id="boost-user" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3" defaultValue={desk.users[0]?.userId ?? ""}>
                  {desk.users.map((user) => (
                    <option key={user.userId} value={user.userId}>@{user.username}</option>
                  ))}
                </select>
                <label className="mt-3 block text-xs text-muted">How many to add</label>
                <input value={boostFollowers} onChange={(e) => setBoostFollowers(e.target.value)} inputMode="numeric" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3" />
                <button
                  type="button"
                  className="mt-3 h-10 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink"
                  onClick={() => {
                    const userId = (document.getElementById("boost-user") as HTMLSelectElement | null)?.value ?? "";
                    adminBoost({ data: { userId, followers: Number(boostFollowers) || 0, likes: 0, comments: 0, views: 0, videoId: "" } })
                      .then(() => { toast("Followers updated"); load(); })
                      .catch((err) => toast.error(fail(err)));
                  }}
                >
                  Add followers
                </button>
              </section>
              <section className="rounded-xl border border-line p-4">
                <h2 className="font-semibold">Likes, comments, views</h2>
                <p className="mt-1 text-sm text-muted">Adds to the numbers on that clip.</p>
                <label className="mt-3 block text-xs text-muted">Clip</label>
                <select id="boost-clip" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-3" defaultValue={desk.clips[0]?.id ?? ""}>
                  {desk.clips.map((clip) => (
                    <option key={clip.id} value={clip.id}>@{clip.username} · {(clip.caption || "Untitled").slice(0, 42)}</option>
                  ))}
                </select>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <label className="text-xs text-muted">Likes<input value={boostLikes} onChange={(e) => setBoostLikes(e.target.value)} inputMode="numeric" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-2 text-sm text-fg" /></label>
                  <label className="text-xs text-muted">Comments<input value={boostComments} onChange={(e) => setBoostComments(e.target.value)} inputMode="numeric" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-2 text-sm text-fg" /></label>
                  <label className="text-xs text-muted">Views<input value={boostViews} onChange={(e) => setBoostViews(e.target.value)} inputMode="numeric" className="mt-1 h-11 w-full rounded-md border border-line bg-surface px-2 text-sm text-fg" /></label>
                </div>
                <button
                  type="button"
                  className="mt-3 h-10 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink"
                  onClick={() => {
                    const videoId = (document.getElementById("boost-clip") as HTMLSelectElement | null)?.value ?? "";
                    adminBoost({ data: { userId: "", videoId, followers: 0, likes: Number(boostLikes) || 0, comments: Number(boostComments) || 0, views: Number(boostViews) || 0 } })
                      .then(() => { toast("Clip numbers updated"); load(); })
                      .catch((err) => toast.error(fail(err)));
                  }}
                >
                  Add to clip
                </button>
              </section>
            </>
          ) : null}
        </div>
      ) : null}
      {desk && tab === "clips" ? (
        <ul className="mt-4 divide-y divide-line">
          {desk.clips.map((clip) => (
            <li key={clip.id} className="flex items-center gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <Link to="/v/$id" params={{ id: clip.id }} className="font-semibold">{clip.caption.slice(0, 80) || "Untitled"}</Link>
                <p className="text-muted">@{clip.username} · {clip.status} · {clip.likes} likes</p>
              </div>
              <button
                type="button"
                className="h-9 rounded-full border border-line px-3 text-xs"
                onClick={() => {
                  adminSetVideo({ data: { id: clip.id, status: clip.status === "removed" ? "published" : "removed" } })
                    .then(() => {
                      toast(clip.status === "removed" ? "Restored" : "Removed");
                      load();
                    })
                    .catch((err) => toast.error(fail(err)));
                }}
              >
                {clip.status === "removed" ? "Restore" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {desk && tab === "reports" ? (
        <ul className="mt-4 space-y-3">
          {desk.reports.length === 0 ? <p className="text-sm text-muted">No reports.</p> : null}
          {desk.reports.map((report) => (
            <li key={report.id} className="rounded-lg border border-line p-3 text-sm">
              <p className="font-semibold">{report.targetType} · {report.status}</p>
              <p className="mt-1">{report.reason}</p>
              <p className="text-muted">by @{report.reporter} · {report.timeLabel}</p>
              {report.status === "open" ? (
                <div className="mt-2 flex gap-2">
                  <Mini label="Resolve" onClick={() => adminSetReport({ data: { id: report.id, status: "resolved" } }).then(load)} />
                  <Mini label="Dismiss" onClick={() => adminSetReport({ data: { id: report.id, status: "dismissed" } }).then(load)} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {desk && tab === "log" ? (
        <ul className="mt-4 divide-y divide-line text-sm">
          {desk.logs.map((log) => (
            <li key={log.id} className="py-2">
              <span className="font-semibold">{log.action}</span>
              <span className="text-muted"> · @{log.username} · {log.timeLabel}</span>
              {log.detail ? <p className="text-muted">{log.detail}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Shell>
  );

  function runUser(userId: string, action: "warn" | "suspend" | "ban" | "restore") {
    adminSetUser({ data: { userId, action, note } })
      .then(() => {
        toast("Updated");
        load();
      })
      .catch((err) => toast.error(fail(err)));
  }
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-2xl font-bold">{value}</p>
    </div>
  );
}

function Mini({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-8 rounded-full border border-line px-2 text-xs">
      {label}
    </button>
  );
}
