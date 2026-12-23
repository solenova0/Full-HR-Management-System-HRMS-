"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  api,
  refreshSessionPayload,
  setAccessToken,
  type AuthUserContext,
  type EmployeeLite,
  type RefreshResult,
  type SessionPayload,
} from "@/lib/api/client";
// Note: session state is derived from the auth context plus the linked employee profile.

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface SessionContextValue {
  status: AuthStatus;
  session: SessionPayload | null;
  can: (permission: string) => boolean;
  canAny: (...permissions: string[]) => boolean;
  establish: (data: {
    accessToken: string;
    context: AuthUserContext;
    employee?: EmployeeLite | null;
  }) => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<SessionPayload | null>;
}

const SessionContext = React.createContext<SessionContextValue | null>(null);

function toSession(payload: RefreshResult | SessionPayload): SessionPayload {
  if ("context" in payload && payload.context) {
    return { ...payload.context, employee: payload.employee ?? null };
  }
  return payload as SessionPayload;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const [session, setSession] = React.useState<SessionPayload | null>(null);

  const refreshProfile = React.useCallback(async (): Promise<SessionPayload | null> => {
    try {
      const me = await api.one<SessionPayload>("/auth/me");
      setSession(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await refreshSessionPayload();
        if (cancelled) return;
        if (!result) {
          setAccessToken(null);
          setStatus("unauthenticated");
          return;
        }
        setSession(toSession(result));
        setStatus("authenticated");
      } catch {
        if (cancelled) return;
        setStatus("unauthenticated");
      }
    })();

    const onExpired = () => {
      if (cancelled) return;
      setAccessToken(null);
      setSession(null);
      setStatus("unauthenticated");
    };
    window.addEventListener("hrms:session-expired", onExpired);
    return () => {
      cancelled = true;
      window.removeEventListener("hrms:session-expired", onExpired);
    };
  }, []);

  const establish = React.useCallback(
    (data: { accessToken: string; context: AuthUserContext; employee?: EmployeeLite | null }) => {
      setAccessToken(data.accessToken);
      setSession({ ...data.context, employee: data.employee ?? null });
      setStatus("authenticated");
    },
    [],
  );

  const signOut = React.useCallback(async () => {
    try {
      await api.post("/auth/logout", {});
    } catch {
      // Clear local state even if the server call fails.
    }
    setAccessToken(null);
    setSession(null);
    setStatus("unauthenticated");
    router.replace("/login");
  }, [router]);

  const value = React.useMemo<SessionContextValue>(
    () => ({
      status,
      session,
      establish,
      signOut,
      refreshProfile,
      can: (permission: string) => Boolean(session?.permissions.includes(permission)),
      canAny: (...permissions: string[]) => permissions.some((permission) => Boolean(session?.permissions.includes(permission))),
    }),
    [status, session, establish, signOut, refreshProfile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = React.useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}

export function usePermission(permission: string): boolean {
  const { can } = useSession();
  return can(permission);
}
