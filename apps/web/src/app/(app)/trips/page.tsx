import { Plus } from "lucide-react";
import Link from "next/link";
import { PageShell } from "@/components/layouts/page-shell";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { TripsList } from "@/components/trips/trips-list";

export const instant = false;

export default function TripsPage() {
  return (
    <PageShell className="max-w-none">
      <PageHeader
        title="My trips"
        description="Trips you've created or joined."
        actions={
          <Link href="/trips/new" className={buttonVariants()}>
            <Plus />
            Create trip
          </Link>
        }
      />
      <TripsList />
    </PageShell>
  );
}
