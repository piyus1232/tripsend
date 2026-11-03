import { TripFrame } from "@/components/trips/trip-frame";
import { TripProvider } from "@/components/trips/trip-provider";

export const instant = false;

export default async function TripLayout({
  children,
  modal,
  params,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <TripProvider tripId={tripId}>
      <TripFrame>{children}</TripFrame>
      {modal}
    </TripProvider>
  );
}
