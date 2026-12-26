import { Outlet, createFileRoute, useMatchRoute } from "@tanstack/react-router";
import { LiveSetup } from "@/components/vyro/live-setup";

export const Route = createFileRoute("/live")({ component: LiveLayout });

function LiveLayout() {
  const matchRoute = useMatchRoute();
  if (matchRoute({ to: "/live/$id" })) return <Outlet />;
  return <LiveSetup />;
}
