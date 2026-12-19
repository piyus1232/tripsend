import { CollageGallery } from "@/components/collage/collage-gallery";

export const instant = false;

export default async function CollagesPage({ params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  return <CollageGallery tripId={tripId} />;
}
