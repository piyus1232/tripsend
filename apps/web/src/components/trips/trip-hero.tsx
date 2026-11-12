"use client";

import { CalendarDays, ImagePlus, MapPin, Plus, Users, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RouteLine } from "@/components/brand/route-line";
import { AvatarStack } from "@/components/members/avatar-stack";
import { TripActionsMenu } from "@/components/trips/trip-actions-menu";
import { useReadyTrip, useTrip } from "@/components/trips/trip-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listTripMedia, type TripMedia } from "@/lib/api/media";
import { updateTripDetails } from "@/lib/api/trips";
import { formatDate } from "@/lib/format";
import { COVER_GRADIENTS } from "@/lib/trip-cover";
import { cn } from "@/lib/utils";

/** Full-bleed trip banner: status, name, meta, members and the invite action. */
export function TripHero() {
  const trip = useReadyTrip();
  const { isTripOwner, renameTrip, patchTrip } = useTrip();
  const pathname = usePathname();
  const [media, setMedia] = useState<TripMedia[]>([]);
  const [coverOpen, setCoverOpen] = useState(false);
  const [savingCover, setSavingCover] = useState(false);
  const coverUrl = media.find((item) => item.id === trip.coverMediaId)?.fullUrl;
  const isExpenses = pathname.endsWith("/expenses");
  const isMembers = pathname.endsWith("/members");

  useEffect(() => {
    if (!trip.coverMediaId && !coverOpen) return;
    let active = true;
    listTripMedia(trip.id).then((result) => {
      if (active) setMedia(result.media);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [trip.id, trip.coverMediaId, coverOpen]);

  async function selectCover(details: { coverGradient?: typeof trip.coverGradient; coverMediaId?: string | null }) {
    setSavingCover(true);
    try {
      const updated = await updateTripDetails(trip.id, details);
      patchTrip(updated);
      setCoverOpen(false);
      toast.success("Trip cover updated");
    } catch {
      toast.error("Couldn't update trip cover");
    } finally {
      setSavingCover(false);
    }
  }

  return (
    <div className={cn("relative isolate min-h-[220px] overflow-hidden", COVER_GRADIENTS[trip.coverGradient]?.className ?? COVER_GRADIENTS.teal.className)}>
      {coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned trip media URL
        <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
      )}
      {/* Route-pattern texture for the no-cover-photo fallback — several open
          flight-path arcs in the same curve language as the logo, rather than
          a single flat wave, so an un-photographed trip still reads as "a
          journey" instead of a generic gradient. */}
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 text-white/20"
      >
        <path d="M-40 190c220-90 420 40 640-30s380-110 640-10" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M-20 90c260 70 480-60 740 10s340 90 540 20" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" className="opacity-60" />
        <path d="M100 230c200-120 460-40 660-130s360-40 480 20" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" className="opacity-40" />
        <circle cx="-40" cy="190" r="4" fill="currentColor" />
        <circle cx="600" cy="100" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="-20" cy="90" r="4" fill="currentColor" className="opacity-60" />
        <circle cx="1240" cy="110" r="4" fill="none" stroke="currentColor" strokeWidth="2" className="opacity-60" />
      </svg>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,118,110,0)_0%,rgba(11,15,20,0.45)_100%)]" />

      <div className="relative z-10 flex min-h-[220px] w-full max-w-[1440px] flex-col justify-end gap-5 px-4 py-8 sm:flex-row sm:items-end sm:justify-between sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-1">
          <div className="flex items-center gap-1.5">
            <RouteLine
              variant="arc"
              state={trip.status === "active" ? "pending" : "complete"}
              className="size-5 text-white/70"
            />
            <span className="inline-flex h-6 w-fit items-center rounded-full bg-white/20 px-2.5 text-xs font-semibold text-white capitalize">
              {trip.status}
            </span>
          </div>
          <h1 className="break-words text-[30px] font-semibold leading-tight tracking-tight text-white">
            {trip.name}
          </h1>
          <div className="flex flex-wrap gap-2 text-xs text-white/90">
            {trip.destination && <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-3 py-1.5"><MapPin className="size-3.5" />{trip.destination}</span>}
            {(trip.startDate || trip.endDate) && <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-3 py-1.5"><CalendarDays className="size-3.5" />{trip.startDate ? formatDate(trip.startDate) : "?"} – {trip.endDate ? formatDate(trip.endDate) : "?"}</span>}
            <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-3 py-1.5"><Users className="size-3.5" />{trip.memberCount} {trip.memberCount === 1 ? "member" : "members"}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
          <span className="hidden sm:inline-flex">
            <AvatarStack members={trip.members} ringClassName="ring-[#0F766E]" />
          </span>
          {isMembers ? (
            <Link href={`/trips/${trip.id}/invite`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90"><UserRoundPlus className="size-4" />Invite</Link>
          ) : (
            <>
              <Button type="button" onClick={() => window.dispatchEvent(new Event(isExpenses ? "trip:add-expense" : "trip:upload-media"))}>
                {isExpenses ? <Plus /> : <ImagePlus />}
                {isExpenses ? "Add expense" : "Upload media"}
              </Button>
              <Link href={`/trips/${trip.id}/invite`} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/30 bg-black/20 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-black/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                <UserRoundPlus className="size-4" />Invite members
              </Link>
            </>
          )}
          <TripActionsMenu
            tripId={trip.id}
            tripName={trip.name}
            isTripOwner={isTripOwner}
            onRenamed={renameTrip}
            onChangeCover={() => setCoverOpen(true)}
            onStatusChanged={(status) => patchTrip({ status })}
            status={trip.status}
          />
        </div>
      </div>
      <Dialog open={coverOpen} onOpenChange={setCoverOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Choose a trip cover</DialogTitle>
            <DialogDescription>Pick a gradient or one of the trip photos.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2">
            {(Object.entries(COVER_GRADIENTS) as Array<[typeof trip.coverGradient, (typeof COVER_GRADIENTS)[keyof typeof COVER_GRADIENTS]]>).map(([key, cover]) => (
              <button key={key} type="button" disabled={savingCover} aria-label={`${cover.label} cover`} onClick={() => void selectCover({ coverGradient: key, coverMediaId: null })} className={cn("h-16 rounded-lg border-2 transition-colors duration-150", cover.className, trip.coverGradient === key && !trip.coverMediaId ? "border-primary" : "border-transparent hover:border-primary")} />
            ))}
          </div>
          {media.some((item) => item.mimeType.startsWith("image/")) && (
            <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto">
              {media.filter((item) => item.mimeType.startsWith("image/")).map((item) => (
                <button key={item.id} type="button" disabled={savingCover} aria-label={`Use ${item.originalFilename} as cover`} onClick={() => void selectCover({ coverMediaId: item.id })} className={cn("aspect-square overflow-hidden rounded-lg border-2", trip.coverMediaId === item.id ? "border-primary" : "border-transparent hover:border-primary")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- presigned trip media URL */}
                  <img src={item.thumbnailUrl} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
