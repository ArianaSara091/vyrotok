import { createRouter } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { AppErrorComponent } from "@/lib/error-component";
import { previewPathRewrite } from "@/lib/preview-path-prefix";
import { routeTree } from "./routeTree.gen";

function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-fg">
      <div>
        <p className="font-display text-3xl font-bold">This page drifted off.</p>
        <p className="mt-2 text-muted">That link does not point at a VYRO screen.</p>
        <Link to="/" className="mt-6 inline-flex h-11 items-center rounded-full bg-accent px-5 font-semibold text-accent-ink">
          Back to the feed
        </Link>
      </div>
    </main>
  );
}

export function getRouter() {
  return createRouter({
    routeTree,
    rewrite: previewPathRewrite(),
    defaultErrorComponent: AppErrorComponent,
    defaultNotFoundComponent: NotFound,
  });
}
