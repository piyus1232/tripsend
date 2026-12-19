import { CollageEditor } from "@/components/collage/collage-editor";

export const instant = false;

export default async function CollageEditorPage({ params }: { params: Promise<{ tripId: string; projectId: string }> }) {
  const { tripId, projectId } = await params;
  return <CollageEditor tripId={tripId} projectId={projectId} />;
}
