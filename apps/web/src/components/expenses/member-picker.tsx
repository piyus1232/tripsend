"use client";

import { Check } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { TripMemberWithUser } from "@/lib/api/trips";
import { avatarColorFor } from "@/lib/avatar-color";
import { initialsFor } from "@/lib/initials";
import { cn } from "@/lib/utils";

/**
 * Toggleable list of trip members. There's no checkbox primitive in ui/, so
 * this follows MediaTile's selection idiom: the whole row is the control.
 */
export function MemberPicker({
  members,
  selectedIds,
  onToggle,
  lockedIds = [],
  lockedHint = "Always included",
}: {
  members: TripMemberWithUser[];
  selectedIds: Set<string>;
  onToggle: (userId: string) => void;
  /** Rendered as permanently selected and non-interactive (e.g. the creator). */
  lockedIds?: string[];
  lockedHint?: string;
}) {
  const locked = new Set(lockedIds);

  return (
    <div className="flex max-h-64 flex-col overflow-y-auto rounded-xl border border-border">
      {members.map((member) => {
        const isLocked = locked.has(member.userId);
        const isSelected = isLocked || selectedIds.has(member.userId);

        return (
          <button
            key={member.userId}
            type="button"
            disabled={isLocked}
            aria-pressed={isSelected}
            onClick={() => onToggle(member.userId)}
            className={cn(
              "flex items-center gap-3 border-b border-border px-3 py-2.5 text-left transition-colors last:border-b-0",
              isLocked ? "cursor-default" : "cursor-pointer hover:bg-muted",
              isSelected && "bg-accent/40",
            )}
          >
            <Avatar className="size-8">
              <AvatarImage src={member.avatarUrl ?? undefined} alt="" />
              <AvatarFallback
                className={cn("text-xs font-semibold", avatarColorFor(member.userId))}
              >
                {initialsFor(member.name, member.email)}
              </AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{member.name ?? member.email}</span>
              <span className="truncate text-xs text-muted-foreground">
                {isLocked ? lockedHint : member.email}
              </span>
            </span>
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border",
              )}
            >
              {isSelected && <Check className="size-3" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
