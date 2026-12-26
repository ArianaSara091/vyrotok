import { createMiddleware } from "@tanstack/react-start";

/** Session when present, null when signed out. Never trusts a client-sent user id. */
export const optionalAuth = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { getBearerToken } = await import("@/lib/auth/client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    const { getSessionUser } = await import("@/lib/auth/verify.server");
    const token = (context as { bearerToken?: string }).bearerToken;
    const user = await getSessionUser(token);
    return next({ context: { userId: user?.id ?? null } });
  });
