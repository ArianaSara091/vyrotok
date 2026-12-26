import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/vyro/shell";
import { Avatar } from "@/components/vyro/avatar";
import { searchAll } from "@/lib/vyro/api";
import type { PublicUser, VideoCard } from "@/lib/vyro/types";

export const Route = createFileRoute("/search")({ component: SearchPage });

function SearchPage() {
  const [q, setQ] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [videos, setVideos] = useState<VideoCard[]>([]);
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const query = q.trim();
      if (!query) {
        setUsers([]);
        setVideos([]);
        setTags([]);
        return;
      }
      setBusy(true);
      searchAll({ data: { q: query } })
        .then((res) => {
          setUsers(res.users);
          setVideos(res.videos);
          setTags(res.tags);
        })
        .finally(() => setBusy(false));
    }, 220);
    return () => window.clearTimeout(handle);
  }, [q]);

  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold">Search</h1>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="People, clips, tags" className="mt-4 h-12 w-full rounded-full border border-line bg-surface px-4 outline-none focus:border-accent" />
      {busy ? <p className="mt-4 text-sm text-muted">Searching…</p> : null}
      {!q.trim() ? <p className="mt-6 text-muted">Try a name, a word from a caption, or a tag.</p> : null}
      {q.trim() && !busy && !users.length && !videos.length && !tags.length ? <p className="mt-6 text-muted">Nothing under that name yet.</p> : null}
      {tags.length ? (
        <div className="mt-5 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Link key={tag.tag} to="/tag/$tag" params={{ tag: tag.tag }} className="rounded-full border border-line px-3 py-2 text-sm">
              #{tag.tag}
            </Link>
          ))}
        </div>
      ) : null}
      <ul className="mt-5 space-y-2">
        {users.map((user) => (
          <li key={user.userId}>
            <Link to="/u/$username" params={{ username: user.username }} className="flex items-center gap-3 rounded-lg p-2 hover:bg-surface">
              <Avatar name={user.displayName} url={user.avatarUrl} />
              <span>
                <span className="block font-semibold">{user.displayName}</span>
                <span className="text-sm text-muted">@{user.username}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {videos.map((video) => (
          <Link key={video.id} to="/v/$id" params={{ id: video.id }} className="ratio-clip overflow-hidden rounded-lg bg-elevated">
            {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
          </Link>
        ))}
      </div>
    </Shell>
  );
}
