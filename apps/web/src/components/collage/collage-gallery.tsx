"use client";

import { ArrowLeft, ArrowUpRight, Images, Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CollageTemplatePreview } from "./collage-template-preview";
import { createCollage, listCollages, type CollageProject } from "@/lib/api/collages";
import { listTripMedia, type TripMedia } from "@/lib/api/media";
import { collageTemplates, collageTemplateById } from "@/lib/collage/templates";

export function CollageGallery({ tripId }: { tripId: string }) {
  const router = useRouter();
  const [projects, setProjects] = useState<CollageProject[]>([]);
  const [photos, setPhotos] = useState<TripMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([listCollages(tripId), listTripMedia(tripId)]).then(([drafts, media]) => {
      if (!active) return;
      setProjects(drafts.projects);
      setPhotos(media.media.filter((item) => item.mimeType.startsWith("image/")));
    }).catch(() => { if (active) toast.error("Couldn't load collage projects"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tripId]);

  async function start(templateId: string) {
    const template = collageTemplateById.get(templateId);
    if (!template) return;
    setCreating(templateId);
    try {
      const { project } = await createCollage(tripId, {
        templateId, title: template.name,
        document: {
          version: 1, caption: "",
          slots: template.frames.map((frame) => ({
            slotId: frame.id, mediaId: null, zoom: 1, offsetX: 0, offsetY: 0,
          })),
        },
      });
      router.push(`/trips/${tripId}/collages/${project.id}`);
    } catch {
      toast.error("Couldn't create collage");
    } finally {
      setCreating(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 pb-16">
      <header className="space-y-4">
        <Button variant="ghost" className="-ml-3" onClick={() => router.push(`/trips/${tripId}`)}><ArrowLeft /> Back to trip</Button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-primary"><Sparkles className="size-4" /> Photo studio</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Make your trip a post</h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">Pick a layout, add moments from this trip, and make a portrait image ready to share.</p></div>
          <span className="rounded-full border px-3 py-1.5 text-xs text-muted-foreground">{loading ? "Loading photos…" : `${photos.length} photos to choose from`}</span>
        </div>
      </header>
      {projects.length > 0 && <section className="space-y-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Continue creating</p><h2 className="mt-1 text-xl font-semibold">Your drafts</h2></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {projects.map((project) => {
            const template = collageTemplateById.get(project.templateId);
            if (!template) return null;
            const filled = project.document.slots.filter((slot) => slot.mediaId).length;
            return <button key={project.id} type="button" onClick={() => router.push(`/trips/${tripId}/collages/${project.id}`)} className="group overflow-hidden rounded-2xl border bg-card text-left transition hover:border-primary hover:shadow-lg">
              <CollageTemplatePreview template={template} photos={photos} document={project.document} />
              <div className="flex items-center justify-between gap-2 p-3"><span className="min-w-0"><strong className="block truncate text-sm">{project.title}</strong><span className="text-xs text-muted-foreground">{filled}/{template.frames.length} photos</span></span><ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" /></div>
            </button>;
          })}
        </div>
      </section>}
      <section className="space-y-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Start something new</p><h2 className="mt-1 text-xl font-semibold">Choose a template</h2>
          <p className="mt-1 text-sm text-muted-foreground">These layouts make one image each. Carousel templates are coming later.</p></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-5">
          {collageTemplates.map((template) => <article key={template.id} className="group overflow-hidden rounded-2xl border bg-card transition hover:border-primary hover:shadow-lg">
            <div className="relative"><CollageTemplatePreview template={template} photos={photos} /><span className="absolute bottom-3 left-3 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white"><Images className="mr-1 inline size-3" /> {template.frames.length} photos</span></div>
            <div className="space-y-2 p-3 sm:p-4"><h3 className="font-semibold">{template.name}</h3><p className="hidden min-h-10 text-sm text-muted-foreground sm:block">{template.description}</p>
              <Button className="w-full" onClick={() => start(template.id)} disabled={creating !== null || photos.length === 0 || loading}>
                {creating === template.id ? <Loader2 className="animate-spin" /> : <ArrowUpRight />} Use template
              </Button></div>
          </article>)}
        </div>
        {!loading && photos.length === 0 && <p className="rounded-xl border p-4 text-sm text-muted-foreground">Add photos to this trip to start a post.</p>}
      </section>
    </div>
  );
}
