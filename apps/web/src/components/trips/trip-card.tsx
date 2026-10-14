import { Users } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TripStatusBadge } from "@/components/trips/trip-status-badge";
import type { TripWithMemberCount } from "@/lib/api/trips";
import { formatDate } from "@/lib/format";

export function TripCard({ trip }: { trip: TripWithMemberCount }) {
  return (
    <Link href={`/trips/${trip.id}`} className="group block">
      <Card className="h-full border-border transition-all group-hover:-translate-y-0.5 group-hover:border-primary/40 group-hover:shadow-md">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="line-clamp-2 transition-colors group-hover:text-primary">
              {trip.name}
            </CardTitle>
            <TripStatusBadge status={trip.status} />
          </div>
        </CardHeader>
        <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Created {formatDate(trip.createdAt)}</span>
          <span className="flex items-center gap-1">
            <Users className="size-3.5" />
            {trip.memberCount}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}
