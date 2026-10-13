"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { createTrip } from "@/lib/api/trips";
import { createTripSchema, type CreateTripInput } from "@/lib/validations/trip";

export function CreateTripForm() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<CreateTripInput>({
    resolver: zodResolver(createTripSchema),
    defaultValues: { name: "" },
  });

  async function onSubmit(values: CreateTripInput) {
    try {
      const result = await createTrip(values.name);
      router.push(
        `/trips/${result.trip.id}/invite?name=${encodeURIComponent(result.trip.name)}`,
      );
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong. Try again.";
      setError("root", { message });
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Create a trip</CardTitle>
        <CardDescription>Name it now, invite friends next.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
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

          {errors.root && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{errors.root.message}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting && <Loader2 className="animate-spin" />}
            Create trip
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
