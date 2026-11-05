import { z } from "zod";

export const createTripSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Trip name is required")
    .max(100, "Trip name must be 100 characters or fewer"),
  destination: z.string().trim().max(120, "Destination is too long").optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  currency: z.string().length(3),
  coverGradient: z.enum(["teal", "ocean", "sunset", "slate"]),
}).refine((value) => !value.startDate || !value.endDate || value.endDate >= value.startDate, {
  message: "End date must be after start date",
  path: ["endDate"],
});

export type CreateTripInput = z.infer<typeof createTripSchema>;

// Mirrors apps/api/src/routes/trip.routes.ts's name field on PATCH /:tripId.
export const renameTripSchema = z
  .string()
  .trim()
  .min(1, "Trip name is required")
  .max(100, "Trip name must be 100 characters or fewer");
