"use client";

import { ArrowLeft, ChevronLeft, ChevronRight, Check, Download, ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CollageCanvas } from "./collage-canvas";
import {
  authorizeCollagePhotos, deleteCollage, fetchCollagePhoto, getCollage, updateCollage,
  type CollageDocument, type CollageProject,
} from "@/lib/api/collages";
import { listTripMedia, type TripMedia } from "@/lib/api/media";
import { exportCollage } from "@/lib/collage/render";
import { cutoutPerson } from "@/lib/collage/person-cutout";
import { collageTemplateById, getTemplateSlides } from "@/lib/collage/templates";
import { documentSlides, ensureSharedSlots, isComplete } from "@/lib/collage/document";
import { zipPngSlides } from "@/lib/collage/zip";

export function CollageEditor({ tripId, projectId }: { tripId: string; projectId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<CollageProject | null>(null);
  const [collage, setCollage] = useState<CollageDocument | null>(null);
  const [photos, setPhotos] = useState<TripMedia[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const lastSwipeAt = useRef(0);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const collageRef = useRef<CollageDocument | null>(null);
  const editRevision = useRef(0);
  const [busy, setBusy] = useState<"save" | "export" | "delete" | null>(null);
  const [loading, setLoading] = useState(true);
  const template = project ? collageTemplateById.get(project.templateId) : undefined;
  const supportsCutout = Boolean(template && (template.id === "scrapbook-journey-v1" || template.slides?.some((slide) => slide.art || ["garden", "coast"].includes(slide.story?.family ?? ""))));
  const slides = useMemo(() => template ? getTemplateSlides(template) : [], [template]);
  const page = useMemo(() => collage ? documentSlides(collage)[activeSlide] : undefined, [collage, activeSlide]);
  const activeTemplate = slides[activeSlide];
  const shared = useMemo(() => template?.sharedFrames && collage?.version === 2 ? {
    frames: template.sharedFrames, slots: collage.sharedSlots ?? [], slideIndex: activeSlide,
  } : undefined, [template, collage, activeSlide]);
  const slotsById = useMemo(() => new Map([...(page?.slots ?? []), ...(shared?.slots ?? [])].map((slot) => [slot.slotId, slot])), [page, shared]);
  const selected = selectedSlot ? slotsById.get(selectedSlot) : undefined;
  const availableIds = useMemo(() => new Set(photos.map((photo) => photo.id)), [photos]);
  const missing = collage ? [...documentSlides(collage).flatMap((slide) => slide.slots), ...(collage.version === 2 ? collage.sharedSlots ?? [] : [])].some((slot) => slot.mediaId && !availableIds.has(slot.mediaId)) : false;
  const complete = Boolean(template && collage && isComplete(template, collage, availableIds));
  const visibleShared = shared?.frames.filter((frame) => frame.x < activeSlide + 1 && frame.x + frame.width > activeSlide) ?? [];
  const filledCount = [...(page?.slots ?? []), ...(shared?.slots.filter((slot) => visibleShared.some((frame) => frame.id === slot.slotId)) ?? [])].filter((slot) => slot.mediaId && availableIds.has(slot.mediaId)).length;

  useEffect(() => { collageRef.current = collage; }, [collage]);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    window.history.pushState({ collageEditGuard: projectId }, "", window.location.href);
    let leaving = false;
    const handleBack = () => {
      if (leaving) return;
      if (!dirtyRef.current || window.confirm("Leave without saving your changes?")) {
        leaving = true;
        window.history.back();
      } else window.history.pushState({ collageEditGuard: projectId }, "", window.location.href);
    };
    window.addEventListener("popstate", handleBack);
    return () => window.removeEventListener("popstate", handleBack);
  }, [projectId]);

  useEffect(() => {
    let active = true;
    Promise.all([getCollage(tripId, projectId), listTripMedia(tripId)]).then(([result, media]) => {
      if (!active) return;
      setProject(result.project);
      const draftTemplate = collageTemplateById.get(result.project.templateId);
      const document = draftTemplate ? ensureSharedSlots(draftTemplate, result.project.document) : result.project.document;
      setCollage(document);
      collageRef.current = document;
      if (document !== result.project.document) setDirty(true);
      setPhotos(media.media.filter((item) => item.mimeType.startsWith("image/")));
      const first = documentSlides(document)[0];
      setSelectedSlot(first?.slots[0]?.slotId ?? null);
    }).catch(() => { if (active) toast.error("Couldn't open this collage"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tripId, projectId]);

  function changeSlot(patch: Partial<NonNullable<typeof selected>>): boolean {
    if (!selectedSlot || busy || !collageRef.current) return false;
    const previous = collageRef.current;
    let next: CollageDocument;
    if (previous.version === 1) next = { ...previous, slots: previous.slots.map((slot) => slot.slotId === selectedSlot ? { ...slot, ...patch } : slot) };
    else if (previous.sharedSlots?.some((slot) => slot.slotId === selectedSlot)) next = { ...previous, sharedSlots: previous.sharedSlots.map((slot) => slot.slotId === selectedSlot ? { ...slot, ...patch } : slot) };
    else {
      const sourceShared = template?.sharedFrames?.filter((frame) => frame.sourceSlotId === selectedSlot) ?? [];
      next = { ...previous, sharedSlots: previous.sharedSlots?.map((slot) => sourceShared.some((frame) => frame.id === slot.slotId) && "mediaId" in patch ? { ...slot, mediaId: patch.mediaId ?? null } : slot),
        slides: previous.slides.map((slide, index) => index === activeSlide ? {
        ...slide, slots: slide.slots.map((slot) => slot.slotId === selectedSlot ? { ...slot, ...patch } : slot),
      } : slide) };
    }
    const allSlots = next.version === 1 ? next.slots : [...next.slides.flatMap((slide) => slide.slots), ...(next.sharedSlots ?? [])];
    if (new Set(allSlots.map((slot) => slot.mediaId).filter(Boolean)).size > 20) {
      toast.error("Use at most 20 different photos in a collage");
      return false;
    }
    collageRef.current = next;
    editRevision.current += 1;
    setCollage(next);
    setDirty(true);
    return true;
  }

  function changeCaption(value: string) {
    editRevision.current += 1;
    setCollage((previous) => {
      if (!previous) return previous;
      if (previous.version === 1) return { ...previous, caption: value };
      return { ...previous, slides: previous.slides.map((slide, index) => index === activeSlide ? { ...slide, caption: value } : slide) };
    });
    setDirty(true);
  }

  function changeCutout(enabled: boolean) {
    editRevision.current += 1;
    setCollage((previous) => previous?.version === 2 ? {
      ...previous, slides: previous.slides.map((slide, index) => index === activeSlide ? { ...slide, cutout: enabled } : slide),
    } : previous);
    setDirty(true);
  }

  function changeCutoutPlacement(key: "cutoutX" | "cutoutY" | "cutoutScale", value: number) {
    editRevision.current += 1;
    setCollage((previous) => previous?.version === 2 ? {
      ...previous, slides: previous.slides.map((slide, index) => index === activeSlide ? { ...slide, [key]: value } : slide),
    } : previous);
    setDirty(true);
  }

  function selectSlide(index: number) {
    if (index < 0 || index >= slides.length || !collage) return;
    setActiveSlide(index);
    setSelectedSlot(documentSlides(collage)[index]?.slots[0]?.slotId ?? null);
  }

  async function save(): Promise<boolean> {
    if (!project || !collage) return false;
    const savingRevision = editRevision.current;
    setBusy("save");
    try {
      const result = await updateCollage(tripId, projectId, {
        templateId: project.templateId, title: project.title, document: collage,
      });
      setProject(result.project);
      if (savingRevision === editRevision.current) setDirty(false);
      toast.success("Collage saved");
      return true;
    } catch {
      toast.error("Couldn't save collage");
      return false;
    } finally { setBusy(null); }
  }

  async function exportImage() {
    if (!project || !collage || !template || !complete) return;
    if (dirty && !(await save())) return;
    setBusy("export");
    try {
      const ids = [...new Set([...documentSlides(collage).flatMap((slide) => slide.slots), ...(collage.version === 2 ? collage.sharedSlots ?? [] : [])].map((slot) => slot.mediaId).filter((id): id is string => Boolean(id)))];
      const tokens = await authorizeCollagePhotos(tripId, ids, true);
      const blobs = new Map<string, Blob>();
      const loadImage = async (mediaId: string) => {
        let blob = blobs.get(mediaId);
        if (!blob) {
          const token = tokens.get(mediaId);
          if (!token) throw new Error("Photo access unavailable");
          blob = await fetchCollagePhoto(tripId, token);
          blobs.set(mediaId, blob);
        }
        return createImageBitmap(blob);
      };
      const loadCutout = async (mediaId: string) => {
        const image = await loadImage(mediaId);
        try { return await cutoutPerson(image); } finally { image.close(); }
      };
      const outputs = [];
      for (let index = 0; index < slides.length; index++) {
        outputs.push(await exportCollage(slides[index]!, documentSlides(collage)[index]!, loadImage, template.sharedFrames && collage.version === 2 ? {
          frames: template.sharedFrames, slots: collage.sharedSlots ?? [], slideIndex: index,
        } : undefined, loadCutout));
      }
      const result = outputs.length === 1 ? outputs[0]! : await zipPngSlides(outputs);
      const url = URL.createObjectURL(result);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "tripsend-collage"}.${outputs.length === 1 ? "png" : "zip"}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success(outputs.length === 1 ? "Image exported" : "Carousel slides exported in order");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't export carousel");
    } finally { setBusy(null); }
  }

  async function removeProject() {
    if (!window.confirm("Delete this collage draft?")) return;
    setBusy("delete");
    try {
      await deleteCollage(tripId, projectId);
      router.push(`/trips/${tripId}/collages`);
    } catch {
      toast.error("Couldn't delete collage");
      setBusy(null);
    }
  }

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="animate-spin" /></div>;
  if (!project || !collage || !template || !page || !activeTemplate) return <p className="p-8 text-sm text-muted-foreground">This collage is unavailable.</p>;

  const photoChoices = photos.map((photo) => <button key={photo.id} type="button" disabled={!selectedSlot || busy !== null}
    onClick={() => { if (changeSlot({ mediaId: photo.id, zoom: 1, offsetX: 0, offsetY: 0 })) setPhotoPickerOpen(false); }}
    className={`relative aspect-square overflow-hidden rounded-lg border-2 transition hover:border-primary disabled:opacity-50 ${selected?.mediaId === photo.id ? "border-primary" : "border-transparent"}`}
    aria-label={`Use ${photo.originalFilename}`}>
    {/* Signed media URLs are display-only; export fetches authenticated source bytes. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={photo.thumbnailUrl} alt="" className="h-full w-full object-cover" />
    {selected?.mediaId === photo.id && <span className="absolute bottom-1 right-1 rounded-full bg-primary p-1 text-primary-foreground"><Check className="size-3" /></span>}
  </button>);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-28 lg:pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Back to templates" onClick={() => { if (!dirty || window.confirm("Leave without saving your changes?")) router.push(`/trips/${tripId}/collages`); }}><ArrowLeft /></Button>
          <div><h1 className="text-xl font-semibold">{project.title}</h1><p className="text-xs text-muted-foreground">{dirty ? "Unsaved changes" : "Saved draft"} · {slides.length > 1 ? `slide ${activeSlide + 1}/${slides.length}` : "1 image"} · {filledCount}/{activeTemplate.frames.length + visibleShared.length} photos</p></div>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <Button variant="outline" onClick={save} disabled={busy !== null || !dirty}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save</Button>
          <Button onClick={exportImage} disabled={busy !== null || !complete || missing}>{busy === "export" ? <Loader2 className="animate-spin" /> : <Download />} Export {slides.length > 1 ? "slides ZIP" : "PNG"}</Button>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="rounded-3xl bg-[#111315] p-3 text-white sm:p-6">
          <div className="mx-auto max-w-[31rem]">
            <div className="mb-4 flex items-center justify-between text-xs text-white/60"><span>PORTRAIT · 4:5</span><span>{slides.length > 1 ? `SLIDE ${activeSlide + 1} / ${slides.length}` : "1 IMAGE"}</span></div>
            <div className="relative mx-auto overflow-hidden rounded-xl" onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => {
              if (slides.length < 2 || touchStartX.current === null) return;
              const delta = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 55) { lastSwipeAt.current = Date.now(); selectSlide(activeSlide + (delta < 0 ? 1 : -1)); }
            }}><CollageCanvas tripId={tripId} template={activeTemplate} collage={page} shared={shared} onSelectSlot={(slotId) => { if (Date.now() - lastSwipeAt.current < 350) return; setSelectedSlot(slotId); if (window.matchMedia("(max-width: 1023px)").matches) setPhotoPickerOpen(true); }} onCutoutError={(message) => { toast.error(message); changeCutout(false); }} />
              {selectedSlot && (() => { const frame = [...activeTemplate.frames, ...visibleShared].find((item) => item.id === selectedSlot); return frame ? <div className="pointer-events-none absolute rounded border-2 border-white shadow-[0_0_0_2px_#111]" style={{ left: `${(frame.x - (visibleShared.includes(frame) ? activeSlide : 0)) * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%`, transform: frame.rotation ? `rotate(${frame.rotation}rad)` : undefined }} /> : null; })()}
            </div>
            {slides.length > 1 && <div className="mt-4 flex items-center justify-center gap-3">
              <button type="button" aria-label="Previous slide" disabled={activeSlide === 0} onClick={() => selectSlide(activeSlide - 1)} className="rounded-full p-2 text-white disabled:opacity-30"><ChevronLeft /></button>
              {slides.map((slide, index) => <button key={slide.id} type="button" aria-label={`Go to slide ${index + 1}`} aria-current={activeSlide === index ? "step" : undefined} onClick={() => selectSlide(index)} className={`size-2.5 rounded-full ${activeSlide === index ? "bg-white" : "bg-white/35"}`} />)}
              <button type="button" aria-label="Next slide" disabled={activeSlide === slides.length - 1} onClick={() => selectSlide(activeSlide + 1)} className="rounded-full p-2 text-white disabled:opacity-30"><ChevronRight /></button>
            </div>}
            <p className="mt-3 text-center text-xs text-white/60">{slides.length > 1 ? "Swipe to change slides. Tap a photo area to edit it." : "Tap a photo area to replace its photo."}</p>
          </div>
        </div>
        <aside className="space-y-5">
          {missing && <p className="rounded-lg border border-destructive p-3 text-sm text-destructive">A photo used here was removed from the trip. Replace it before exporting.</p>}
          <div className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Photo areas</h2><span className="text-xs text-muted-foreground">{filledCount}/{activeTemplate.frames.length + visibleShared.length} filled</span></div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[...activeTemplate.frames, ...visibleShared].map((frame, index) => {
                const slot = slotsById.get(frame.id);
                return <button key={frame.id} type="button" onClick={() => setSelectedSlot(frame.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm ${selectedSlot === frame.id ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>
                  <span className="block font-medium">{index >= activeTemplate.frames.length ? "Continues to next slide" : `Photo ${index + 1}`}</span>
                  <span className="text-xs text-muted-foreground">{slot?.mediaId ? "Filled" : "Empty"}</span>
                </button>;
              })}
            </div>
            {selected && <div className="mt-4 space-y-3 border-t pt-4">
              <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium">Adjust selected photo</p><Button size="sm" variant="outline" onClick={() => setPhotoPickerOpen(true)}><ImagePlus /> Choose</Button></div>
              {(["zoom", "offsetX", "offsetY"] as const).map((key) => (
                <label key={key} className="block text-xs text-muted-foreground">
                  {key === "zoom" ? "Zoom" : key === "offsetX" ? "Horizontal position" : "Vertical position"}
                  <input className="mt-1 w-full" type="range" min={key === "zoom" ? 1 : -1} max={key === "zoom" ? 3 : 1}
                    step={0.05} value={selected[key]} disabled={!selected.mediaId || busy !== null}
                    onChange={(event) => changeSlot({ [key]: Number(event.target.value) })} />
                </label>
              ))}
            </div>}
          </div>
          <div className="hidden rounded-xl border bg-card p-4 lg:block">
            <h2 className="font-semibold">Trip photos</h2>
            <p className="mt-1 text-xs text-muted-foreground">Select a slot above, then choose a photo.</p>
            <div className="mt-3 grid max-h-72 grid-cols-3 gap-2 overflow-y-auto">{photoChoices}</div>
            {photos.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Upload photos to this trip first.</p>}
          </div>
          <label className="block rounded-xl border bg-card p-4 text-sm font-medium">
            {slides.length > 1 ? `Text on slide ${activeSlide + 1}` : "Text on image"}
            <input className="mt-2 w-full rounded-md border bg-background px-3 py-2 text-sm" maxLength={40}
              placeholder="Your trip, your story" value={page.caption} disabled={busy !== null}
              onChange={(event) => changeCaption(event.target.value)} />
          </label>
          {supportsCutout && <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-4 text-sm">
            <input type="checkbox" checked={Boolean(page.cutout)} disabled={!page.slots[0]?.mediaId || busy !== null}
              onChange={(event) => changeCutout(event.target.checked)} className="mt-1" />
            <span><span className="block font-medium">Lift person from photo</span><span className="mt-1 block text-xs text-muted-foreground">Add a white outlined foreground cutout on this slide. Use a photo with a clear person.</span></span>
          </label>}
          {supportsCutout && page.cutout && <div className="space-y-3 rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">Position person</p>
            {([ ["cutoutX", "Horizontal", page.cutoutX ?? 0.52, 0, 1], ["cutoutY", "Vertical", page.cutoutY ?? 0.21, -0.5, 1], ["cutoutScale", "Size", page.cutoutScale ?? 0.78, 0.2, 1.5] ] as const).map(([key, label, value, min, max]) =>
              <label key={key} className="block text-xs text-muted-foreground">{label}
                <input className="mt-1 w-full" type="range" min={min} max={max} step={0.01} value={value} disabled={busy !== null}
                  onChange={(event) => changeCutoutPlacement(key, Number(event.target.value))} />
              </label>)}
          </div>}
          <Button variant="ghost" className="text-destructive" onClick={removeProject} disabled={busy !== null}><Trash2 /> Delete draft</Button>
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t bg-background/95 p-3 backdrop-blur sm:hidden">
        <Button variant="outline" className="flex-1" onClick={() => setPhotoPickerOpen(true)}><ImagePlus /> Photos</Button>
        <Button variant="outline" size="icon" aria-label="Save draft" onClick={save} disabled={busy !== null || !dirty}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}</Button>
        <Button className="flex-1" onClick={exportImage} disabled={busy !== null || !complete || missing}>{busy === "export" ? <Loader2 className="animate-spin" /> : <Download />} {slides.length > 1 ? "Export ZIP" : "Export"}</Button>
      </div>
      <Sheet open={photoPickerOpen} onOpenChange={setPhotoPickerOpen}>
        <SheetContent side="bottom" className="max-h-[78svh] rounded-t-3xl">
          <SheetHeader><SheetTitle>Choose a trip photo</SheetTitle><SheetDescription>{visibleShared.some((frame) => frame.id === selectedSlot) ? "This photo continues across the slide edge." : `Slide ${activeSlide + 1}, photo ${Math.max(1, activeTemplate.frames.findIndex((frame) => frame.id === selectedSlot) + 1)}.`} Tap an image to place it.</SheetDescription></SheetHeader>
          <div className="grid grid-cols-3 gap-2 overflow-y-auto px-4 pb-6 sm:grid-cols-5">{photoChoices}</div>
          {photos.length === 0 && <p className="px-4 pb-6 text-sm text-muted-foreground">Upload photos to this trip first.</p>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
