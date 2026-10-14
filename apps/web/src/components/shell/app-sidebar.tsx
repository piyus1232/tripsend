"use client";

import { Luggage, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TripSendLogo } from "@/components/brand/trip-send-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { UserMenu } from "@/components/shell/user-menu";

export function AppSidebar() {
  const pathname = usePathname();
  const isNewTripActive = pathname === "/trips/new";
  const isMyTripsActive = pathname === "/trips" || (pathname.startsWith("/trips/") && !isNewTripActive);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-3">
        <TripSendLogo className="px-1" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isMyTripsActive}
                  tooltip="My trips"
                  render={<Link href="/trips" />}
                >
                  <Luggage className="size-4" />
                  <span>My trips</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={isNewTripActive}
                  tooltip="Create trip"
                  render={<Link href="/trips/new" />}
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
