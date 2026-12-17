"use client";

import { ArrowLeft, Check, Download, ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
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
import { collageTemplateById } from "@/lib/collage/templates";

export function CollageEditor({ tripId, projectId }: { tripId: string; projectId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<CollageProject | null>(null);
  const [collage, setCollage] = useState<CollageDocument | null>(null);
  const [photos, setPhotos] = useState<TripMedia[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [photoPickerOpen, setPhotoPickerOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editRevision = useRef(0);
  const [busy, setBusy] = useState<"save" | "export" | "delete" | null>(null);
  const [loading, setLoading] = useState(true);
  const template = project ? collageTemplateById.get(project.templateId) : undefined;
  const slotsById = useMemo(() => new Map(collage?.slots.map((slot) => [slot.slotId, slot]) ?? []), [collage]);
  const selected = selectedSlot ? slotsById.get(selectedSlot) : undefined;
  const availableIds = useMemo(() => new Set(photos.map((photo) => photo.id)), [photos]);
  const missing = collage?.slots.some((slot) => slot.mediaId && !availableIds.has(slot.mediaId)) ?? false;
  const complete = collage?.slots.every((slot) => slot.mediaId && availableIds.has(slot.mediaId)) ?? false;
  const filledCount = collage?.slots.filter((slot) => slot.mediaId && availableIds.has(slot.mediaId)).length ?? 0;

  useEffect(() => {
    let active = true;
    Promise.all([getCollage(tripId, projectId), listTripMedia(tripId)]).then(([result, media]) => {
      if (!active) return;
      setProject(result.project);
      setCollage(result.project.document);
      setPhotos(media.media.filter((item) => item.mimeType.startsWith("image/")));
      setSelectedSlot(result.project.document.slots[0]?.slotId ?? null);
    }).catch(() => { if (active) toast.error("Couldn't open this collage"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tripId, projectId]);

  function changeSlot(patch: Partial<NonNullable<typeof selected>>) {
    if (!selectedSlot || busy) return;
    editRevision.current += 1;
    setCollage((previous) => previous && ({
      ...previous,
      slots: previous.slots.map((slot) => slot.slotId === selectedSlot ? { ...slot, ...patch } : slot),
    }));
    setDirty(true);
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
      const ids = [...new Set(collage.slots.map((slot) => slot.mediaId).filter((id): id is string => Boolean(id)))];
      const tokens = await authorizeCollagePhotos(tripId, ids, true);
      const blobs = new Map<string, Blob>();
      const result = await exportCollage(template, collage, async (mediaId) => {
        let blob = blobs.get(mediaId);
        if (!blob) {
          const token = tokens.get(mediaId);
          if (!token) throw new Error("Photo access unavailable");
          blob = await fetchCollagePhoto(tripId, token);
          blobs.set(mediaId, blob);
        }
        return createImageBitmap(blob);
      });
      const url = URL.createObjectURL(result);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "tripsend-collage"}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast.success("Image exported");
    } catch {
      toast.error("Couldn't export. Check that every photo is still available.");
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
  if (!project || !collage || !template) return <p className="p-8 text-sm text-muted-foreground">This collage is unavailable.</p>;

  const photoChoices = photos.map((photo) => <button key={photo.id} type="button" disabled={!selectedSlot || busy !== null}
    onClick={() => { changeSlot({ mediaId: photo.id, zoom: 1, offsetX: 0, offsetY: 0 }); setPhotoPickerOpen(false); }}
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
          <div><h1 className="text-xl font-semibold">{project.title}</h1><p className="text-xs text-muted-foreground">{dirty ? "Unsaved changes" : "Saved draft"} · {filledCount}/{template.frames.length} photos</p></div>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <Button variant="outline" onClick={save} disabled={busy !== null || !dirty}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save</Button>
          <Button onClick={exportImage} disabled={busy !== null || !complete || missing}>{busy === "export" ? <Loader2 className="animate-spin" /> : <Download />} Export PNG</Button>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="rounded-3xl bg-[#111315] p-3 text-white sm:p-6">
          <div className="mx-auto max-w-[31rem]">
            <div className="mb-4 flex items-center justify-between text-xs text-white/60"><span>PORTRAIT · 4:5</span><span>1 IMAGE</span></div>
            <div className="relative mx-auto overflow-hidden rounded-xl"><CollageCanvas tripId={tripId} template={template} collage={collage} onSelectSlot={(slotId) => { setSelectedSlot(slotId); if (window.matchMedia("(max-width: 1023px)").matches) setPhotoPickerOpen(true); }} />
              {selectedSlot && (() => { const frame = template.frames.find((item) => item.id === selectedSlot); return frame ? <div className="pointer-events-none absolute rounded border-2 border-white shadow-[0_0_0_2px_#111]" style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%`, transform: frame.rotation ? `rotate(${frame.rotation}rad)` : undefined }} /> : null; })()}
            </div>
            <p className="mt-4 text-center text-xs text-white/60">Tap a photo area to replace its photo.</p>
          </div>
        </div>
        <aside className="space-y-5">
          {missing && <p className="rounded-lg border border-destructive p-3 text-sm text-destructive">A photo used here was removed from the trip. Replace it before exporting.</p>}
          <div className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Photo areas</h2><span className="text-xs text-muted-foreground">{filledCount}/{template.frames.length} filled</span></div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {template.frames.map((frame, index) => {
                const slot = slotsById.get(frame.id);
                return <button key={frame.id} type="button" onClick={() => setSelectedSlot(frame.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm ${selectedSlot === frame.id ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>
                  <span className="block font-medium">Photo {index + 1}</span>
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
            Text on image
            <input className="mt-2 w-full rounded-md border bg-background px-3 py-2 text-sm" maxLength={40}
              placeholder="Your trip, your story" value={collage.caption} disabled={busy !== null}
              onChange={(event) => { editRevision.current += 1; setCollage({ ...collage, caption: event.target.value }); setDirty(true); }} />
          </label>
          <Button variant="ghost" className="text-destructive" onClick={removeProject} disabled={busy !== null}><Trash2 /> Delete draft</Button>
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t bg-background/95 p-3 backdrop-blur sm:hidden">
        <Button variant="outline" className="flex-1" onClick={() => setPhotoPickerOpen(true)}><ImagePlus /> Photos</Button>
        <Button variant="outline" size="icon" aria-label="Save draft" onClick={save} disabled={busy !== null || !dirty}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}</Button>
        <Button className="flex-1" onClick={exportImage} disabled={busy !== null || !complete || missing}>{busy === "export" ? <Loader2 className="animate-spin" /> : <Download />} Export</Button>
      </div>
      <Sheet open={photoPickerOpen} onOpenChange={setPhotoPickerOpen}>
        <SheetContent side="bottom" className="max-h-[78svh] rounded-t-3xl">
          <SheetHeader><SheetTitle>Choose a trip photo</SheetTitle><SheetDescription>Adding to photo {Math.max(1, template.frames.findIndex((frame) => frame.id === selectedSlot) + 1)}. Tap an image to place it.</SheetDescription></SheetHeader>
          <div className="grid grid-cols-3 gap-2 overflow-y-auto px-4 pb-6 sm:grid-cols-5">{photoChoices}</div>
          {photos.length === 0 && <p className="px-4 pb-6 text-sm text-muted-foreground">Upload photos to this trip first.</p>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
