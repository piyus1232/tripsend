"use client";

import { Plus } from "lucide-react";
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
                  isActive={isNewTripActive}
                  tooltip="New trip"
                  render={<Link href="/trips/new" />}
                >
                  <Plus className="size-4" />
                  <span>New trip</span>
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
