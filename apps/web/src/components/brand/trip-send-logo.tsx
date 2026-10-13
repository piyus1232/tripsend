import { Send } from "lucide-react";
import { cn } from "@/lib/utils";

export function TripSendLogo({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Send className="size-4" strokeWidth={2} />
      </span>
      {!iconOnly && (
        <span className="truncate text-base font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
          TripSend
        </span>
      )}
    </div>
  );
}
