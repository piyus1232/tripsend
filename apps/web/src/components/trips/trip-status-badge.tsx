import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  active: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

export function TripStatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status];

  return (
    <Badge variant={style ? "outline" : "secondary"} className={cn("capitalize", style)}>
      {status}
    </Badge>
  );
}
