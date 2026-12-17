import type { CollageDocument } from "@/lib/api/collages";
import type { TripMedia } from "@/lib/api/media";
import type { CollageTemplate } from "@/lib/collage/templates";

/** Lightweight gallery preview using the URLs already returned with trip media. */
export function CollageTemplatePreview({ template, photos, document, className = "" }: {
  template: CollageTemplate;
  photos: readonly TripMedia[];
  document?: CollageDocument;
  className?: string;
}) {
  const photoById = new Map(photos.map((photo) => [photo.id, photo]));
  const slotById = new Map(document?.slots.map((slot) => [slot.slotId, slot]) ?? []);
  return (
    <div className={`relative aspect-[4/5] w-full overflow-hidden ${className}`} style={{ background: template.background }}
      aria-label={`${template.name} ${document ? "draft" : "template"} preview`}>
      {template.id === "postcard-grid-v1" && <div className="absolute left-[7%] top-[5%] w-[86%] border-b pb-[2%] text-[clamp(8px,2.4vw,16px)] font-bold tracking-[0.18em]" style={{ color: template.accent }}>THE TRIP EDIT</div>}
      {template.id === "polaroid-pair-v1" && <div className="absolute left-[10%] top-[6%] w-[80%] border-b pb-[2%] text-[clamp(8px,2.2vw,15px)] font-bold tracking-[0.13em]" style={{ color: template.accent }}>POSTCARDS FROM HERE</div>}
      {template.id === "film-roll-v1" && <div className="absolute left-[9%] top-[6%] text-[clamp(8px,2.2vw,15px)] font-bold tracking-[0.13em]" style={{ color: template.accent }}>A DAY IN FRAMES</div>}
      {template.id === "contact-sheet-v1" && <div className="absolute left-[6%] top-[6%] w-[88%] border-b pb-[2%] text-[clamp(8px,2.2vw,15px)] font-bold tracking-[0.13em]" style={{ color: template.accent }}>THE LITTLE MOMENTS</div>}
      {template.frames.map((frame, index) => {
        const slot = slotById.get(frame.id);
        const photo = document ? (slot?.mediaId ? photoById.get(slot.mediaId) : undefined) : photos[index % photos.length];
        return <div key={frame.id} className={`absolute overflow-hidden ${template.id === "polaroid-pair-v1" ? "border-[5px] border-b-[20px] border-white shadow-xl" : frame.id === "popup" ? "border-[6px] border-t-[22px] border-white shadow-xl" : ""}`}
          style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%`, borderRadius: frame.radius ? `${frame.radius * 100}%` : undefined,
            transform: frame.rotation ? `rotate(${frame.rotation}rad)` : undefined, background: `${template.accent}25` }}>
          {photo ? <> {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.thumbnailUrl} alt="" className="h-full w-full object-cover" style={slot?.mediaId ? { transform: `scale(${slot.zoom})`, objectPosition: `${50 - slot.offsetX * 50}% ${50 - slot.offsetY * 50}%` } : undefined} /></>
            : <span className="flex h-full items-center justify-center text-[clamp(7px,2vw,13px)] font-medium opacity-60" style={{ color: template.accent }}>+ photo</span>}
        </div>;
      })}
      <div className="absolute bottom-[5%] left-[7%] w-[86%] truncate font-serif text-[clamp(12px,3.5vw,24px)]" style={{ color: template.caption.color, textAlign: template.caption.align === "center" ? "center" : "left" }}>
        {document?.caption || (document ? "Your trip, your story" : template.name)}
      </div>
    </div>
  );
}
