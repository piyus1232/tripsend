import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  teal: "bg-primary/10 text-primary",
  indigo: "bg-chart-2/10 text-chart-2",
  sky: "bg-chart-3/10 text-chart-3",
  amber: "bg-warning text-warning-foreground",
  pink: "bg-favorite text-favorite-foreground",
} as const;

/** Icon chip + value + label. The stat row on trip overview and expenses. */
export function StatCard({
  icon: Icon,
  leading,
  value,
  label,
  tone = "teal",
  className,
}: {
  icon?: LucideIcon;
  /** Replaces the icon chip — e.g. an AvatarStack. */
  leading?: React.ReactNode;
  value: React.ReactNode;
  label: React.ReactNode;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 basis-40 items-center gap-3 rounded-xl border border-border bg-card p-4",
        className,
      )}
    >
      {leading ??
        (Icon ? (
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-lg",
              TONES[tone],
            )}
          >
            <Icon className="size-[18px]" />
          </span>
        ) : null)}
      <div className="flex min-w-0 flex-col">
        <div className="min-w-0 break-words text-xl font-bold tracking-tight">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}
