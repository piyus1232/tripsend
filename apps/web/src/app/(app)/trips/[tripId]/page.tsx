import { TripDetail } from "@/components/trips/trip-detail";

export const instant = false;

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  return <TripDetail tripId={tripId} />;
}
