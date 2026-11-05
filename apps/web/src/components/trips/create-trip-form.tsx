"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ImagePlus, Loader2, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { completeMediaUpload, requestPresignedUploads } from "@/lib/api/media";
import { createTrip, updateTripDetails } from "@/lib/api/trips";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/currencies";
import { maxSizeFor } from "@/lib/media/constants";
import { COVER_GRADIENTS } from "@/lib/trip-cover";
import { createTripSchema, type CreateTripInput } from "@/lib/validations/trip";

export function CreateTripForm() {
  const router = useRouter();
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [selectedGradient, setSelectedGradient] = useState<CreateTripInput["coverGradient"]>("teal");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    reset,
    setValue,
  } = useForm<CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: { name: "", destination: "", startDate: "", endDate: "", currency: DEFAULT_CURRENCY, coverGradient: "teal" },
  });

  useEffect(() => {
    return () => { if (coverPreview) URL.revokeObjectURL(coverPreview); };
  }, [coverPreview]);

  function handleCoverFile(file: File | undefined) {
    if (!file) {
      setCoverFile(null);
      setCoverPreview(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > maxSizeFor(file.type)) {
      toast.error("Choose a JPG, PNG or WebP image within the upload limit");
      return;
    }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  }

  async function onSubmit(values: CreateTripInput) {
    try {
      const result = await createTrip({
        ...values,
        destination: values.destination || undefined,
        startDate: values.startDate || undefined,
        endDate: values.endDate || undefined,
      });
      if (coverFile) {
        try {
          const clientFileId = crypto.randomUUID();
          const { uploads } = await requestPresignedUploads(result.trip.id, [{
            clientFileId,
            filename: coverFile.name,
            mimeType: coverFile.type,
            size: coverFile.size,
          }]);
          const upload = uploads.find((item) => item.clientFileId === clientFileId);
          if (!upload) throw new Error("No upload URL returned");
          const response = await fetch(upload.presignedUrl, {
            method: "PUT",
            headers: { "Content-Type": coverFile.type },
            body: coverFile,
          });
          if (!response.ok) throw new Error("Cover upload failed");
          const media = await completeMediaUpload(result.trip.id, upload.uploadId);
          await updateTripDetails(result.trip.id, { coverMediaId: media.id });
        } catch {
          toast.error("Trip created, but the cover could not be uploaded. You can add it later.");
        }
      }
      reset();
      toast.success("Trip created");
      router.push(`/trips/${result.trip.id}`);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong. Try again.";
      setError("root", { message });
    }
  }

  return (
    <Card className="h-fit w-full max-w-xl self-center p-2 sm:p-4">
      <CardHeader>
        <CardTitle className="text-xl font-semibold">Create a trip</CardTitle>
        <CardDescription>Give your trip a home for photos, people and shared expenses.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor="trip-name">
              Trip name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="trip-name"
              autoFocus
              placeholder="Goa with the gang"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "trip-name-error" : undefined}
              {...register("name")}
            />
            {errors.name && (
              <p id="trip-name-error" className="text-sm text-destructive">
                {errors.name.message}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="trip-destination">Destination <span className="text-tertiary-foreground">(optional)</span></Label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="trip-destination" placeholder="Goa, India" className="pl-9" {...register("destination")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="trip-start">Start date</Label>
              <Input id="trip-start" type="date" {...register("startDate")} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="trip-end">End date</Label>
              <Input id="trip-end" type="date" {...register("endDate")} />
              {errors.endDate && <p className="text-xs text-destructive">{errors.endDate.message}</p>}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="trip-currency">Default currency</Label>
            <select id="trip-currency" className="h-10 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" {...register("currency")}>
              {SUPPORTED_CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-foreground">Cover</legend>
            <div className="grid grid-cols-4 gap-2">
              {(Object.entries(COVER_GRADIENTS) as Array<[CreateTripInput["coverGradient"], (typeof COVER_GRADIENTS)[keyof typeof COVER_GRADIENTS]]>).map(([key, cover]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={`${cover.label} cover`}
                  aria-pressed={selectedGradient === key && !coverFile}
                  onClick={() => { setValue("coverGradient", key); setSelectedGradient(key); setCoverFile(null); setCoverPreview(null); }}
                  className={`relative h-14 overflow-hidden rounded-lg border-2 transition-colors duration-150 ${cover.className} ${selectedGradient === key && !coverFile ? "border-primary" : "border-transparent hover:border-white/50"}`}
                >
                  {/* Small preview of the same route texture TripHero shows for this gradient, so the swatch isn't just a flat color chip. */}
                  <svg viewBox="0 0 100 56" aria-hidden="true" className="absolute inset-0 size-full text-white/20">
                    <path d="M-10 48c30-20 50 10 70-5s30-25 50-15" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
                    <circle cx="-10" cy="48" r="2" fill="currentColor" />
                    <circle cx="110" cy="28" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </button>
              ))}
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground">
              <ImagePlus className="size-4" />
              {coverFile ? coverFile.name : "Choose a cover photo (optional)"}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => handleCoverFile(event.target.files?.[0])} />
            </label>
            {coverPreview && (
              // eslint-disable-next-line @next/next/no-img-element -- browser-created local preview URL
              <img src={coverPreview} alt="Selected trip cover" className="h-24 w-full rounded-lg object-cover" />
            )}
          </fieldset>

          {errors.root && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{errors.root.message}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting && <Loader2 className="animate-spin" />}
            {isSubmitting ? "Creating trip..." : "Create trip"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
