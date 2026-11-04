"use client";

import { ChevronDown, Lock, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ExpenseGroupWithMemberCount } from "@/lib/api/expense-group";

/**
 * Which ledger you are looking at. Deliberately prominent and always visible:
 * the main risk with private groups is adding an expense to the wrong scope.
 */
export function GroupSwitcher({
  groups,
  activeGroupId,
  onSelect,
  onCreate,
}: {
  groups: ExpenseGroupWithMemberCount[];
  activeGroupId: string;
  onSelect: (groupId: string) => void;
  onCreate: () => void;
}) {
  const active = groups.find((group) => group.id === activeGroupId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" className="gap-2">
            {active?.isDefault ? (
              <Users className="size-4 text-muted-foreground" />
            ) : (
              <Lock className="size-4 text-muted-foreground" />
            )}
            <span className="font-semibold">{active?.name ?? "Select a group"}</span>
            {active && (
              <span className="text-xs font-normal text-muted-foreground">
                {active.memberCount} {active.memberCount === 1 ? "member" : "members"}
              </span>
            )}
            <ChevronDown className="size-4 text-muted-foreground" />
          </Button>
        }
      />
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuRadioGroup value={activeGroupId} onValueChange={onSelect}>
          {groups.map((group) => (
            <DropdownMenuRadioItem key={group.id} value={group.id}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{group.name}</span>
                <span className="text-xs text-muted-foreground">
                  {group.isDefault ? "Everyone on the trip" : `${group.memberCount} members · private`}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onCreate}>
          <Plus />
          New private group
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
