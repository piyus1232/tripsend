"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Images, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TripMedia } from "@/lib/api/media";
import type { CollageTemplate } from "@/lib/collage/templates";
import { CollageTemplatePreview } from "./collage-template-preview";

export function CollageTemplateCard({ template, photos, creating, busy, onUse }: {
  template: CollageTemplate;
  photos: readonly TripMedia[];
  creating: boolean;
  busy: boolean;
  onUse: () => void;
}) {
  const [slideIndex, setSlideIndex] = useState(0);
  const startX = useRef<number | null>(null);
  const count = template.slides?.length ?? 1;
  function goTo(index: number) { setSlideIndex(Math.max(0, Math.min(index, count - 1))); }

  return <article className="group overflow-hidden rounded-2xl border bg-card transition hover:border-primary hover:shadow-lg">
    <div className="relative" onTouchStart={(event) => { startX.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
      if (count < 2 || startX.current === null) return;
      const delta = (event.changedTouches[0]?.clientX ?? startX.current) - startX.current;
      startX.current = null;
      if (Math.abs(delta) > 50) goTo(slideIndex + (delta < 0 ? 1 : -1));
    }}>
      <CollageTemplatePreview template={template} photos={photos} slideIndex={slideIndex} />
      <span className="absolute bottom-3 left-3 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white"><Images className="mr-1 inline size-3" /> {count > 1 ? `${count} slides` : `${template.frames.length} photos`}</span>
      {count > 1 && <div className="absolute inset-x-0 bottom-3 flex items-center justify-end gap-1 pr-2">
        <button type="button" aria-label={`Previous ${template.name} preview slide`} disabled={slideIndex === 0} onClick={() => goTo(slideIndex - 1)} className="rounded-full bg-black/75 p-1.5 text-white disabled:opacity-40"><ChevronLeft className="size-4" /></button>
        <button type="button" aria-label={`Next ${template.name} preview slide`} disabled={slideIndex === count - 1} onClick={() => goTo(slideIndex + 1)} className="rounded-full bg-black/75 p-1.5 text-white disabled:opacity-40"><ChevronRight className="size-4" /></button>
      </div>}
    </div>
    <div className="space-y-2 p-3 sm:p-4"><h3 className="font-semibold">{template.name}</h3><p className="hidden min-h-10 text-sm text-muted-foreground sm:block">{template.description}</p>
      {count > 1 && <div className="flex justify-center gap-1.5" aria-label={`Preview slide ${slideIndex + 1} of ${count}`}>{template.slides!.map((slide, index) => <button key={slide.id} type="button" aria-label={`Preview slide ${index + 1}`} onClick={() => goTo(index)} className={`size-1.5 rounded-full ${index === slideIndex ? "bg-primary" : "bg-muted-foreground/35"}`} />)}</div>}
      <Button className="w-full" onClick={onUse} disabled={busy || photos.length === 0}>
        {creating ? <Loader2 className="animate-spin" /> : <ArrowUpRight />} Use template
      </Button></div>
  </article>;
}
