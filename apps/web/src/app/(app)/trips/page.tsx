import { Plus } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { TripsList } from "@/components/trips/trips-list";

export const instant = false;

export default function TripsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">My trips</h1>
          <p className="text-sm text-muted-foreground">Trips you&apos;ve created or joined.</p>
        </div>
        <Link href="/trips/new" className={buttonVariants()}>
          <Plus />
          Create trip
        </Link>
      </div>
      <TripsList />
    </div>
  );
}
