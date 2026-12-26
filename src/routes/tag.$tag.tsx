import { createFileRoute, Link } from "@tanstack/react-router";
import { Shell } from "@/components/vyro/shell";
import { compact } from "@/components/vyro/caption";
import { getHashtag } from "@/lib/vyro/api";

export const Route = createFileRoute("/tag/$tag")({
  loader: ({ params }) => getHashtag({ data: { tag: params.tag, cursor: 0 } }),
  component: TagPage,
});

function TagPage() {
  const data = Route.useLoaderData();
  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold">#{data.tag}</h1>
      <p className="mt-1 text-muted">{data.items.length ? "Clips using this tag." : "No clips with this tag yet."}</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {data.items.map((video) => (
          <Link key={video.id} to="/v/$id" params={{ id: video.id }} className="ratio-clip relative overflow-hidden rounded-lg bg-elevated">
            {video.posterUrl ? <img src={video.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
            <span className="absolute bottom-2 left-2 text-xs">{compact(video.likeCount)} likes</span>
          </Link>
        ))}
      </div>
    </Shell>
  );
}
