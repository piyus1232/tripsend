"use client";

import { Luggage, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TripSendLogo } from "@/components/brand/trip-send-logo";
import { UserMenu } from "@/components/shell/user-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export function AppSidebar() {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const isNewTrip = pathname === "/trips/new";
  const isMyTrips = pathname.startsWith("/trips") && !isNewTrip;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-4 pb-3 pt-5 group-data-[collapsible=icon]:px-2">
        <Link
          href="/trips"
          aria-label="TripSend home"
          onClick={() => setOpenMobile(false)}
          className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <TripSendLogo className="px-1 group-data-[collapsible=icon]:px-0" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="px-3 pt-5 group-data-[collapsible=icon]:px-2">
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isMyTrips}
                  tooltip="My trips"
                  className="h-11 rounded-xl px-3 text-sm font-medium"
                  render={<Link href="/trips" onClick={() => setOpenMobile(false)} />}
                >
                  <Luggage className="size-4" />
                  <span>My trips</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isNewTrip}
                  tooltip="Create trip"
                  className="h-11 rounded-xl px-3 text-sm font-medium"
                  render={<Link href="/trips/new" onClick={() => setOpenMobile(false)} />}
                >
                  <Plus className="size-4" />
                  <span>Create trip</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <UserMenu />
    </Sidebar>
  );
}
