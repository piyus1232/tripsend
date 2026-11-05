import { cn } from "@/lib/utils";

/**
 * The logo's route motif (filled start-dot → curved path → end-dot) reused as
 * a UI device: a literal route between two things. `state` controls whether
 * the end-dot reads as pending (open ring, like the logo's own end-dot) or
 * resolved (filled) — e.g. a suggested transfer vs. a settled one.
 */
export function RouteLine({
  variant = "straight",
  state = "pending",
  className,
}: {
  variant?: "straight" | "arc";
  state?: "pending" | "complete";
  className?: string;
}) {
  const endDotProps =
    state === "complete"
      ? { fill: "currentColor" }
      : { fill: "none", stroke: "currentColor", strokeWidth: 2 };

  if (variant === "arc") {
    return (
      <svg
        viewBox="0 0 24 32"
        aria-hidden="true"
        className={cn("size-8", className)}
      >
        <path
          d="M6 26c0-9 12-9 12-18"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="6" cy="26" r="2.25" fill="currentColor" />
        <circle cx="18" cy="8" r="2.25" {...endDotProps} />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 100 16"
      aria-hidden="true"
      className={cn("h-4 w-10", className)}
    >
      <path
        d="M5 12c20-10 70-10 90-8"
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="5" cy="12" r="2.5" fill="currentColor" />
      <circle cx="95" cy="4" r="2.5" {...endDotProps} />
    </svg>
  );
}
