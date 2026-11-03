import { CalendarDays, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { TripStatusBadge } from "@/components/trips/trip-status-badge";
import type { TripWithMemberCount } from "@/lib/api/trips";
import { formatDate, formatMoney } from "@/lib/format";
import { COVER_GRADIENTS } from "@/lib/trip-cover";
import { cn } from "@/lib/utils";

export function TripCard({ trip }: { trip: TripWithMemberCount }) {
  return (
    <Card className="group relative h-full gap-0 overflow-hidden border border-border py-0 ring-0 transition duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
      {/* Banner: fixed height, never shrinks */}
      <div
        className={cn(
          "relative h-24 shrink-0 overflow-hidden",
          COVER_GRADIENTS[trip.coverGradient]?.className ?? COVER_GRADIENTS.teal.className
        )}
      >
        {trip.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed trip cover URL from the API
          <img
            src={trip.coverUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />
        <div className="pointer-events-none absolute right-3 top-3">
          <TripStatusBadge status={trip.status} />
        </div>
        <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
          <MapPin className="size-3.5" />
          {trip.destination || "Shared trip"}
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h2 className="min-w-0 break-words text-lg font-semibold capitalize leading-snug">
          {/* Stretched link: makes the whole card clickable */}
          <Link
            href={`/trips/${trip.id}`}
            className="text-foreground transition-colors duration-150 after:absolute after:inset-0 after:content-[''] group-hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {trip.name}
          </Link>
        </h2>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4" />
            {trip.memberCount} {trip.memberCount === 1 ? "member" : "members"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4" />
            {trip.startDate ? formatDate(trip.startDate) : formatDate(trip.createdAt)}
            {trip.endDate ? ` – ${formatDate(trip.endDate)}` : ""}
          </span>
        </div>

        {/* Total spent: same layout in both states */}
        <div className="mt-auto flex min-h-10 items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-xs font-medium text-muted-foreground">Total spent</span>
          {trip.spending.length > 0 ? (
            <span className="flex flex-wrap justify-end gap-x-3 text-base font-semibold text-foreground">
              {trip.spending.map(({ currency, amount }) => (
                <span key={currency}>{formatMoney(amount, currency)}</span>
              ))}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">No expenses yet</span>
          )}
        </div>
      </div>
    </Card>
  );
}