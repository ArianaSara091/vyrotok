import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Feed } from "@/components/vyro/feed";
import { Shell } from "@/components/vyro/shell";
import { getFeed } from "@/lib/vyro/api";
import type { FeedPage } from "@/lib/vyro/types";

export const Route = createFileRoute("/")({
  loader: () => getFeed({ data: { tab: "foryou", cursor: 0 } }),
  component: Home,
});

function Home() {
  const initial = Route.useLoaderData();
  const [tab, setTab] = useState<"foryou" | "following">("foryou");
  const [page, setPage] = useState<FeedPage>(initial);

  useEffect(() => {
    if (tab === "foryou") {
      setPage(initial);
      return;
    }
    let cancel = false;
    getFeed({ data: { tab, cursor: 0 } }).then((next) => {
      if (!cancel) setPage(next);
    });
    return () => {
      cancel = true;
    };
  }, [tab, initial]);

  return (
    <Shell bleed>
      <Feed key={`${tab}-${page.items[0]?.id ?? "empty"}`} initial={page} tab={tab} onTab={setTab} />
    </Shell>
  );
}
