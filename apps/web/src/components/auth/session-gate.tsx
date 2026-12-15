"use client";

import type { Me, Role } from "@homework/shared";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { ApiClientError, getSession, homeFor } from "@/lib/api";
import { APP_NAME } from "@/lib/legal";
import { leaveFor } from "@/lib/portal";
import { sessionRetryDelay } from "@/lib/session-retry";

const MeContext = createContext<Me | null>(null);

/** The signed-in person, inside a `SessionGate`. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() used outside a SessionGate");
  return me;
}

type Gate =
  | { kind: "checking"; waiting: null | "api" | "portal" }
  | { kind: "no_access"; portalUrl: string }
  | { kind: "in"; me: Me };

/**
 * Renders its children only for a person signed in to homeportal with homework access as `requiredRole` (ADR 0018).
 * Signed out, it goes to the portal's sign-in, which comes back to this page; without access, it says so; the other
 * role goes to their own area; a child no parent has linked to a profile yet is told to ask one. Routing convenience
 * only: the API asks the portal on every request.
 *
 * Only the portal's own refusals leave the page. When the API or the portal doesn't answer, as for a few seconds
 * while a deploy restarts one, the page waits and asks again instead of losing its place.
 */
export function SessionGate({
  requiredRole,
  children,
}: {
  requiredRole: Role;
  children: ReactNode;
}) {
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ kind: "checking", waiting: null });

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = async (attempt: number) => {
      try {
        const session = await getSession();
        if (cancelled) return;
        if (session.status === "refused") {
          if (session.refusal.error === "no_access")
            return setGate({ kind: "no_access", portalUrl: session.refusal.portalUrl });
          return leaveFor(session.refusal);
        }
        if (session.me.user.role !== requiredRole) return router.replace(homeFor(session.me));
        setGate({ kind: "in", me: session.me });
      } catch (err) {
        if (cancelled) return;
        const portal = err instanceof ApiClientError && err.status === 503;
        setGate({ kind: "checking", waiting: portal ? "portal" : "api" });
        retry = setTimeout(() => void check(attempt + 1), sessionRetryDelay(attempt));
      }
    };
    void check(0);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [requiredRole, router]);

  if (gate.kind === "no_access") return <NoAccess portalUrl={gate.portalUrl} />;
  if (gate.kind === "in") {
    if (gate.me.user.role === "child" && !gate.me.child) return <NotLinked me={gate.me} />;
    return <MeContext.Provider value={gate.me}>{children}</MeContext.Provider>;
  }
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 px-4">
      {gate.waiting ? (
        <p role="status" className="text-[0.8125rem] text-muted-foreground">
          {gate.waiting === "portal"
            ? "Sign-in isn't answering right now. Trying again…"
            : `Can't reach ${APP_NAME} right now. Trying again…`}
        </p>
      ) : (
        <Loader2
          role="status"
          aria-label="Loading"
          className="h-5 w-5 animate-spin text-muted-foreground"
        />
      )}
    </div>
  );
}

function BackToPortal({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="flex h-9 w-full items-center justify-center rounded-md border bg-background text-[0.8125rem] font-medium hover:bg-secondary"
    >
      Back to the portal
    </a>
  );
}

/** Signed in to the portal, but homework isn't one of their apps. */
function NoAccess({ portalUrl }: { portalUrl: string }) {
  return (
    <AuthCard
      title={`No access to ${APP_NAME}`}
      subtitle={`You're signed in, but ${APP_NAME} isn't one of your apps. A portal admin can give you access.`}
    >
      <BackToPortal href={portalUrl} />
    </AuthCard>
  );
}

/** A child the portal lets in, whom no parent has linked to a student profile yet. */
function NotLinked({ me }: { me: Me }) {
  return (
    <AuthCard
      title={`Hi ${me.user.name}`}
      subtitle="A parent needs to link you to your student profile first, in Settings → Children. Then open this page again."
    >
      <BackToPortal href={me.portalUrl} />
    </AuthCard>
  );
}
