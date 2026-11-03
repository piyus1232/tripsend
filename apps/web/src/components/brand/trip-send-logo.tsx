import { cn } from "@/lib/utils";

export function TripSendLogo({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        aria-hidden="true"
        className="size-8 shrink-0"
      >
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <path
          d="M10 22c0-6 12-6 12-12"
          className="stroke-primary-foreground"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="10" cy="22" r="2.75" className="fill-primary-foreground" />
        <circle
          cx="22"
          cy="10"
          r="2.75"
          fill="none"
          className="stroke-primary-foreground"
          strokeWidth="2"
        />
      </svg>
      {!iconOnly && (
        <span className="truncate text-lg font-bold tracking-tight group-data-[collapsible=icon]:hidden">
          TripSend
        </span>
      )}
    </div>
  );
}
