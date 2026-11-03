import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  active: "border-primary/20 bg-primary/10 text-primary",
  archived: "border-border bg-muted text-muted-foreground",
  completed: "border-border bg-muted text-foreground",
};

export function TripStatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status];

  return (
    <Badge variant="outline" className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize", style)}>
      {status}
    </Badge>
  );
}
