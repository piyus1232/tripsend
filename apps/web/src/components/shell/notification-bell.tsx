"use client";

import { Bell, CircleCheck, ImagePlus, LogOut, Receipt, Trash2, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney, formatRelativeTime } from "@/lib/format";
import type { Notification, NotificationType } from "@/lib/api/notifications";
import { useNotifications } from "@/lib/notifications/notification-context";
import { cn } from "@/lib/utils";

const ICON_BY_TYPE: Record<NotificationType, typeof Bell> = {
  trip_member_joined: UserPlus,
  trip_member_left: LogOut,
  trip_member_removed: UserMinus,
  trip_deleted: Trash2,
  trip_media_uploaded: ImagePlus,
  expense_added: Receipt,
  expense_settled: CircleCheck,
};

// Deleted/removed-from trips are never a safe link target — don't offer a
// navigation that's guaranteed to 404/403 for at least the affected user.
const LINKABLE_TYPES = new Set<NotificationType>([
  "trip_member_joined",
  "trip_member_left",
  "trip_media_uploaded",
  "expense_added",
  "expense_settled",
]);

// Expense-related notifications are only useful once you're looking at the
// expense dashboard, not the generic trip page — the rest stay on the trip.
const EXPENSE_TYPES = new Set<NotificationType>(["expense_added", "expense_settled"]);

function linkHrefFor(notification: Notification): string {
  return EXPENSE_TYPES.has(notification.type)
    ? `/trips/${notification.tripId}/expenses`
    : `/trips/${notification.tripId}`;
}

function describe(notification: Notification): string {
  const { type, payload } = notification;
  const tripName = payload.tripName ?? "a trip";
  const actor = payload.actorDisplayName ?? "Someone";

  switch (type) {
    case "trip_member_joined":
      return `${actor} joined the trip "${tripName}".`;
    case "trip_member_left":
      return `${actor} left the trip "${tripName}".`;
    case "trip_member_removed":
      return `${actor} removed ${payload.targetDisplayName ?? "a member"} from the trip "${tripName}".`;
    case "trip_deleted":
      return `${actor} deleted the trip "${tripName}".`;
    case "trip_media_uploaded": {
      const count = payload.mediaCount ?? 0;
      const noun =
        payload.mediaKind === "video"
          ? count === 1
            ? "video"
            : "videos"
          : payload.mediaKind === "mixed"
            ? "photos and videos"
            : count === 1
              ? "photo"
              : "photos";
      return `${actor} uploaded ${count} ${noun} to "${tripName}".`;
    }
    case "expense_added": {
      const amount = formatMoney(payload.amount ?? 0, payload.currency ?? "INR");
      return `${actor} added "${payload.description ?? "an expense"}" (${amount}) to "${tripName}".`;
    }
    case "expense_settled": {
      const amount = formatMoney(payload.amount ?? 0, payload.currency ?? "INR");
      const from = payload.fromDisplayName ?? "Someone";
      const to = payload.toDisplayName ?? "someone";
      return `${from} paid ${to} ${amount} in "${tripName}".`;
    }
    default:
      return "New trip activity.";
  }
}

function NotificationRow({ notification }: { notification: Notification }) {
  const { markRead } = useNotifications();
  const Icon = ICON_BY_TYPE[notification.type] ?? Bell;
  const isLinkable = LINKABLE_TYPES.has(notification.type) && notification.tripId;
  const unread = !notification.readAt;

  const content = (
    <div
      className={cn(
        "flex items-start gap-3 px-3 py-2.5 text-sm",
        unread && "bg-primary/5",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground",
          unread && "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="flex-1 overflow-hidden">
        <p className="text-foreground">{describe(notification)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatRelativeTime(notification.createdAt)}
        </p>
      </div>
      {unread && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
    </div>
  );

  if (isLinkable) {
    return (
      <Link
        href={linkHrefFor(notification)}
        onClick={() => void markRead(notification.id)}
        className="block transition-colors hover:bg-muted"
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void markRead(notification.id)}
      className="block w-full text-left transition-colors hover:bg-muted"
    >
      {content}
    </button>
  );
}

export function NotificationBell() {
  const { items, unreadCount, markAllRead } = useNotifications();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button type="button" variant="ghost" size="icon" aria-label="Notifications" title="Notifications" className="relative">
            <Bell />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] font-medium text-primary-foreground">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-sm font-medium text-foreground">Notifications</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Mark all read
            </button>
          )}
        </div>
        <DropdownMenuSeparator className="m-0" />
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              No notifications yet
            </p>
          ) : (
            items.map((item) => <NotificationRow key={item.id} notification={item} />)
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
