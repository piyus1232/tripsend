"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { NotificationBell } from "@/components/shell/notification-bell";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth/auth-context";
import { NotificationsProvider } from "@/lib/notifications/notification-context";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  
  const { status } = useAuth();
  const router = useRouter();
  

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <Skeleton className="h-8 w-32" />
      </div>
    );
  }

  return (
    <NotificationsProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
            <SidebarTrigger />
            <NotificationBell />
          </header>
          <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6">{children}</main>
        </SidebarInset>
      </SidebarProvider>
    </NotificationsProvider>
  );
}
