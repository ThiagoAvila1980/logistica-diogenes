"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/lib/auth/session-types";
import { canAccessRoute, getDefaultRouteForRoles } from "@/lib/auth/permissions";
import {
  parseGotoParam,
  readStoredRoute,
  writeStoredRoute,
} from "@/lib/navigation/masked-url";

type RouteBootstrapProps = {
  session: SessionUser | null;
};

function routeAllowedForSession(
  session: SessionUser,
  candidate: string | null,
): string {
  const fallback = getDefaultRouteForRoles(session.roles);
  if (!candidate) return fallback;
  const pathOnly = candidate.split("?")[0] || candidate;
  return canAccessRoute(session.roles, pathOnly) ? candidate : fallback;
}

export function RouteBootstrap({ session }: RouteBootstrapProps) {
  const router = useRouter();
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const goto = parseGotoParam(window.location.search);

    if (goto) {
      try {
        window.history.replaceState(null, "", "/");
      } catch {
        /* History API indisponível em alguns WebViews */
      }

      if (!session) {
        router.replace(`/login?next=${encodeURIComponent(goto)}`);
        return;
      }

      const destination = routeAllowedForSession(session, goto);
      writeStoredRoute(destination);
      router.replace(destination);
      return;
    }

    if (!session) {
      router.replace("/login");
      return;
    }

    const storedRoute = readStoredRoute();
    router.replace(routeAllowedForSession(session, storedRoute));
  }, [router, session]);

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">Carregando…</p>
    </div>
  );
}
