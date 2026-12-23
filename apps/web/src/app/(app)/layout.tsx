"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/session";
import { LoadingScreen } from "@/components/ui/misc";
import { AppShell } from "@/components/layout/app-shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  React.useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status === "loading") {
    return <LoadingScreen label="Loading your workspace…" />;
  }
  if (status === "unauthenticated") {
    return <LoadingScreen label="Redirecting to sign in…" />;
  }

  return <AppShell>{children}</AppShell>;
}
