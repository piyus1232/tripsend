import { Users, Wallet } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { TripStatusBadge } from "@/components/trips/trip-status-badge";
import type { TripWithMemberCount } from "@/lib/api/trips";
import { formatDate } from "@/lib/format";

export function TripCard({ trip }: { trip: TripWithMemberCount }) {
  return (
    <Card className="group h-full border-border transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
      <Link href={`/trips/${trip.id}`} className="block">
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
      </Link>
      <CardFooter>
        <Link
          href={`/trips/${trip.id}/expenses`}
          className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-primary"
        >
          <Wallet className="size-3.5" />
          Open expenses
        </Link>
      </CardFooter>
    </Card>
  );
}
