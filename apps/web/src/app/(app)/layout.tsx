"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImageIcon, Luggage, Plus, Receipt, Users } from "lucide-react";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { NotificationBell } from "@/components/shell/notification-bell";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth/auth-context";
import { NotificationsProvider } from "@/lib/notifications/notification-context";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const tripId = pathname.match(/^\/trips\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  const mobileTabs = tripId ? [
    { href: "/trips", label: "Trips", icon: Luggage },
    { href: `/trips/${tripId}`, label: "Overview", icon: ImageIcon },
    { href: `/trips/${tripId}/expenses`, label: "Expenses", icon: Receipt },
    { href: `/trips/${tripId}/members`, label: "Members", icon: Users },
  ] : [
    { href: "/trips", label: "My trips", icon: Luggage },
    { href: "/trips/new", label: "Create trip", icon: Plus },
  ];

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
      <SidebarProvider style={{ "--sidebar-width": "15rem" } as React.CSSProperties}>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <SidebarTrigger />
              {tripId && (
                <Link
                  href="/trips"
                  className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ArrowLeft className="size-4" />
                  <span>Back to trips</span>
                </Link>
              )}
            </div>
            <NotificationBell />
          </header>
          <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">{children}</main>
          <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-stretch justify-around border-t border-border bg-card md:hidden">
            {mobileTabs.map((tab) => {
              const Icon = tab.icon;
              const active = pathname === tab.href;
              return <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined} className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs transition-colors duration-150 ${active ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                <Icon className="size-5" />
                <span className="truncate">{tab.label}</span>
              </Link>;
            })}
          </nav>
        </SidebarInset>
      </SidebarProvider>
    </NotificationsProvider>
  );
}
